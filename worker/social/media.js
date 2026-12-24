/**
 * Media library (files live in R2 or KV, see storage.js). The type, dimensions and duration are read from the stored file itself,
 * not taken from the browser. Files get a random public URL because Meta downloads them from us.
 */
import { HttpError, json } from '../http.js';
import { need } from './auth.js';
import { maxUploadMB, storage } from './storage.js';
import { baseUrl, s } from './util.js';

const HEAD = 512 * 1024;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);

function jpeg(b) {
  const v = view(b);
  let rotated = false;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    const size = v.getUint16(i + 2);
    if (marker === 0xe1 && ascii(b, i + 4, 4) === 'Exif' && i + 2 + size <= b.length) rotated = exifRotated(b.subarray(i + 10, i + 2 + size));
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const [h, w] = [v.getUint16(i + 5), v.getUint16(i + 7)];
      return rotated ? { width: h, height: w } : { width: w, height: h };
    }
    i += 2 + size;
  }
  return null;
}

/** Phone photos are often stored sideways; EXIF orientation 5-8 swaps width and height. */
function exifRotated(tiff) {
  if (tiff.length < 14) return false;
  const v = view(tiff);
  const le = ascii(tiff, 0, 2) === 'II';
  const ifd = v.getUint32(4, le);
  if (ifd + 2 > tiff.length) return false;
  const count = v.getUint16(ifd, le);
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > tiff.length) return false;
    if (v.getUint16(at, le) === 0x0112) return v.getUint16(at + 8, le) >= 5;
  }
  return false;
}

function webp(b) {
  const v = view(b);
  const kind = ascii(b, 12, 4);
  if (kind === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  if (kind === 'VP8 ') return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
  if (kind === 'VP8L') { const n = v.getUint32(21, true); return { width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1 }; }
  return null;
}

/** Walks the boxes of an MP4/MOV `moov` atom for its duration and the video track's size. */
export function parseMoov(b) {
  const v = view(b);
  const out = { width: 0, height: 0, duration: 0 };
  const walk = (from, to) => {
    for (let i = from; i + 8 <= to;) {
      const size = v.getUint32(i);
      const type = ascii(b, i + 4, 4);
      const end = size === 0 ? to : i + size;
      if (size !== 0 && (size < 8 || end > to)) return;
      const d = i + 8;
      if (type === 'trak') walk(d, end);
      else if (type === 'mvhd') {
        const long = b[d] === 1;
        const scale = v.getUint32(d + (long ? 20 : 12));
        const length = long ? Number(v.getBigUint64(d + 24)) : v.getUint32(d + 16);
        if (scale) out.duration = length / scale;
      } else if (type === 'tkhd') {
        const m = d + (b[d] === 1 ? 52 : 40); // transformation matrix, then width and height
        const [w, h] = [v.getUint32(m + 36) >>> 16, v.getUint32(m + 40) >>> 16];
        const turned = v.getInt32(m) === 0 && v.getInt32(m + 4) !== 0; // rotated 90 or 270 degrees
        if (w && h && !out.width) Object.assign(out, turned ? { width: h, height: w } : { width: w, height: h });
      }
      i = end;
    }
  };
  walk(0, b.length);
  return out.width && out.duration ? out : null;
}

/** `read(offset, length)` returns bytes of the file. Returns null for anything unsupported. */
export async function inspect(read, size) {
  const b = await read(0, Math.min(HEAD, size));
  if (b.length < 32) return null;
  const v = view(b);
  let mime;
  let info;
  if (b[0] === 0xff && b[1] === 0xd8) [mime, info] = ['image/jpeg', jpeg(b)];
  else if (v.getUint32(0) === 0x89504e47) [mime, info] = ['image/png', { width: v.getUint32(16), height: v.getUint32(20) }];
  else if (ascii(b, 0, 4) === 'GIF8') [mime, info] = ['image/gif', { width: v.getUint16(6, true), height: v.getUint16(8, true) }];
  else if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') [mime, info] = ['image/webp', webp(b)];
  else if (ascii(b, 4, 4) === 'ftyp') {
    mime = ascii(b, 8, 4) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
    for (let at = 0, n = 0; at + 16 <= size && n < 20; n++) {
      const h = await read(at, 16);
      const hv = view(h);
      let length = hv.getUint32(0);
      let head = 8;
      if (length === 1) { length = Number(hv.getBigUint64(8)); head = 16; }
      if (length === 0) length = size - at;
      if (length < head) return null;
      if (ascii(h, 4, 4) === 'moov') {
        if (length > 8 * 1024 * 1024) return null;
        info = parseMoov(await read(at + head, length - head));
        break;
      }
      at += length;
    }
  }
  return info?.width && info?.height ? { mime, width: info.width, height: info.height, duration: info.duration ?? null } : null;
}

export const mediaUrl = (base, m) => `${base}/api/social/media/${m.object_key}`;
export const toMedia = (m) => ({
  id: m.id, url: mediaUrl('', m), fileName: m.file_name, mime: m.mime, size: m.size, width: m.width, height: m.height, duration: m.duration, createdAt: m.created_at,
});

/** Loads media rows in the order of `ids`. */
export async function loadMedia(env, ids) {
  if (!ids.length) return [];
  const { results } = await env.DB.prepare('SELECT * FROM social_media WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all();
  return ids.map((id) => results.find((m) => m.id === id)).filter(Boolean);
}
export const withUrls = (env, media) => media.map((m) => ({ ...m, url: mediaUrl(baseUrl(env), m) }));

async function upload(c) {
  const ws = c.params[0];
  await need(c, ws, 'edit');
  const { request, env } = c;
  const store = storage(env);
  if (!store) throw new HttpError(503, 'Media storage is not configured (KV binding "SOCIAL_MEDIA_KV").');
  const size = Number(request.headers.get('content-length'));
  if (!size || !request.body) throw new HttpError(411, 'Send the file as the request body.');
  if (size > maxUploadMB(env) * 1024 * 1024) throw new HttpError(413, `Files can be at most ${maxUploadMB(env)} MB.`);
  const temp = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, '');
  const storedSize = await store.put(temp, request.body);
  const read = async (offset, length) => new Uint8Array(await store.read(temp, offset, length));
  const info = await inspect(read, storedSize).catch(() => null);
  if (!info) {
    await store.remove(temp, storedSize);
    throw new HttpError(422, 'Unsupported or damaged file. Use JPG, PNG, GIF, WebP, MP4 or MOV.');
  }
  let name = '';
  try { name = decodeURIComponent(request.headers.get('x-file-name') || ''); } catch { /* keep empty */ }
  const row = await env.DB.prepare(
    `INSERT INTO social_media (workspace_id, uploaded_by, object_key, file_name, mime, size, width, height, duration)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
  ).bind(ws, c.user.id, temp, s(name, 200) || `file.${EXT[info.mime]}`, info.mime, storedSize, info.width, info.height, info.duration).first();
  return json(toMedia(row), 201);
}

async function list(c) {
  await need(c, c.params[0], 'edit');
  const { results } = await c.env.DB.prepare('SELECT * FROM social_media WHERE workspace_id = ? ORDER BY id DESC LIMIT 200').bind(c.params[0]).all();
  return json({ items: results.map(toMedia) });
}

async function remove(c) {
  const m = await c.env.DB.prepare('SELECT * FROM social_media WHERE id = ?').bind(c.params[0]).first();
  if (!m) throw new HttpError(404, 'Not found.');
  await need(c, m.workspace_id, 'edit');
  const used = await c.env.DB.prepare(
    `SELECT 1 AS yes FROM social_posts p WHERE p.workspace_id = ?1 AND (
       EXISTS (SELECT 1 FROM json_each(p.media) WHERE value = ?2) OR
       EXISTS (SELECT 1 FROM social_post_targets t, json_each(COALESCE(t.media, '[]')) j WHERE t.post_id = p.id AND j.value = ?2)) LIMIT 1`,
  ).bind(m.workspace_id, m.id).first();
  if (used) throw new HttpError(409, 'This file is used in a post.');
  await c.env.DB.prepare('DELETE FROM social_media WHERE id = ?').bind(m.id).run();
  await storage(c.env)?.remove(m.object_key, m.size);
  return new Response(null, { status: 204 });
}

/** Public file URL (random key). Supports Range requests so videos can be played and seeked. */
async function serve(c) {
  const { request, env } = c;
  const m = await env.DB.prepare('SELECT * FROM social_media WHERE object_key = ?').bind(c.params[0]).first();
  const store = storage(env);
  if (!m || !store) throw new HttpError(404, 'Not found.');
  const headers = new Headers({
    'content-type': m.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400',
    'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'",
  });
  if (c.url.searchParams.has('download')) headers.set('content-disposition', `attachment; filename="taminsight-${m.id}.${EXT[m.mime]}"`);
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  let status = 200;
  let range;
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : Math.max(0, m.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), m.size - 1) : m.size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${m.size}` } });
    range = { offset: start, length: end - start + 1 };
    status = 206;
    headers.set('content-range', `bytes ${start}-${end}/${m.size}`);
  }
  headers.set('content-length', String(range ? range.length : m.size));
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  const file = await store.stream(m.object_key, range?.offset ?? 0, range?.length ?? m.size);
  if (!file) throw new HttpError(404, 'Not found.');
  return new Response(file, { status, headers });
}

export const mediaRoutes = [
  ['POST', /^\/workspaces\/(\d+)\/media$/, upload],
  ['GET', /^\/workspaces\/(\d+)\/media$/, list],
  ['DELETE', /^\/media\/(\d+)$/, remove],
];
export const publicMediaRoutes = [
  ['GET', /^\/media\/([0-9a-f]{64})$/, serve],
  ['HEAD', /^\/media\/([0-9a-f]{64})$/, serve],
];
