/**
 * Where uploaded files are kept:
 *   SOCIAL_MEDIA     an R2 bucket (10 GB free, but Cloudflare asks for a payment card), or
 *   SOCIAL_MEDIA_KV  a Workers KV namespace (1 GB free, no card). Files are stored in 4 MB parts.
 * R2 is used when both are bound.
 */
import { HttpError } from '../http.js';

const PART = 4 * 1024 * 1024;
const MB = 1024 * 1024;
const partKey = (key, i) => `${key}:${i}`;
const keysOf = (key, size) => Array.from({ length: Math.ceil(size / PART) }, (_, i) => partKey(key, i));

/** Upload limit: Cloudflare caps requests at 100 MB; KV's free 1 GB fills up quickly with big videos. */
export const maxUploadMB = (env) => (env.SOCIAL_MEDIA ? 95 : 50);

function r2(bucket) {
  const range = (offset, length) => ({ range: { offset, length } });
  return {
    async put(key, body) {
      await bucket.put(key, body); // streamed; big files never sit in memory
      return (await bucket.head(key)).size;
    },
    read: async (key, offset, length) => (await bucket.get(key, range(offset, length)))?.arrayBuffer() ?? null,
    stream: async (key, offset, length) => (await bucket.get(key, range(offset, length)))?.body ?? null,
    remove: (key) => bucket.delete(key),
  };
}

function kv(ns) {
  /** The parts that cover a byte range: [{ i, from, to }], from and to within the part. */
  const parts = (offset, length) => {
    const out = [];
    for (let at = offset; at < offset + length;) {
      const i = Math.floor(at / PART);
      const to = Math.min((i + 1) * PART, offset + length);
      out.push({ i, from: at - i * PART, to: to - i * PART });
      at = to;
    }
    return out;
  };
  const remove = async (key, size) => { for (const k of keysOf(key, size)) await ns.delete(k); };
  return {
    async put(key, body) {
      const reader = body.getReader({ mode: 'byob' });
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.readAtLeast(PART, new Uint8Array(PART));
          if (value?.byteLength) {
            await ns.put(partKey(key, Math.floor(size / PART)), value);
            size += value.byteLength;
          }
          if (done || !value || value.byteLength < PART) return size;
        }
      } catch (err) {
        console.error('Saving a file to KV failed:', err);
        await remove(key, size).catch(() => {});
        throw new HttpError(507, 'The file could not be saved. The free storage (1 GB) or its daily limit may be used up: delete old files, or try again tomorrow.');
      }
    },
    async read(key, offset, length) {
      const out = new Uint8Array(length);
      let at = 0;
      for (const { i, from, to } of parts(offset, length)) {
        const part = await ns.get(partKey(key, i), 'arrayBuffer');
        if (!part) return null;
        out.set(new Uint8Array(part, from, to - from), at);
        at += to - from;
      }
      return out.buffer;
    },
    async stream(key, offset, length) {
      const list = parts(offset, length);
      const load = ({ i }) => ns.get(partKey(key, i), 'arrayBuffer');
      let next = await load(list[0]); // checked first, so a missing file is a 404 and not a broken download
      if (!next) return null;
      let n = 0;
      return new ReadableStream({
        async pull(controller) {
          const part = next ?? await load(list[n]);
          next = null;
          if (!part) { controller.error(new Error('A part of the file is missing.')); return; }
          controller.enqueue(new Uint8Array(part, list[n].from, list[n].to - list[n].from));
          n += 1;
          if (n === list.length) controller.close();
        },
      });
    },
    remove,
  };
}

/** The configured storage, or null. */
export function storage(env) {
  if (env.SOCIAL_MEDIA) return r2(env.SOCIAL_MEDIA);
  return env.SOCIAL_MEDIA_KV ? kv(env.SOCIAL_MEDIA_KV) : null;
}
