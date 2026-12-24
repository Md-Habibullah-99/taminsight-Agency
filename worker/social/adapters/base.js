/**
 * PlatformAdapter — what every platform module exports:
 *
 *   id, label
 *   rules                                     caption and media limits (see validateContent)
 *   manualUrl(caption)                        where to post by hand (one-click mode)
 *   configured(env)                           are its OAuth keys set?
 *   authorizeUrl({ env, state, challenge, redirectUri })
 *   connect({ env, code, verifier, redirectUri })      -> [{ externalId, name, profileUrl, accessToken, refreshToken, expiresAt }]
 *   validateMedia({ caption, media })                  -> [error text]
 *   publishPost({ env, account, token, caption, media }) -> { id, url }      media: [{ mime, size, width, height, duration, url, object_key }]
 *   refreshToken({ env, refreshToken })                -> { accessToken, refreshToken, expiresAt } or null when it can't refresh
 *   fetchAnalytics({ env, account, token, postId })    -> { likes, comments, shares, impressions, clicks } (null = not reported) or null
 *
 * To add a platform: write the module, add it to ./index.js and to the CHECK in the migration.
 */
import { storage } from '../storage.js';

/**
 * kind 'transient'  try again later (rate limit, 5xx, network trouble before anything was posted)
 *      'permanent'  don't retry (rejected media, missing permission)
 *      'auth'       permanent, and the account must be reconnected
 *      'unknown'    the post may already be live: never retried automatically
 */
export class PublishError extends Error {
  constructor(kind, message, retryAfter = 0) {
    super(message);
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

const TIMEOUT_MS = 60_000;

/**
 * fetch() for platform APIs. `creates: true` marks the call that makes the post public: if the
 * connection drops there, we can't know whether it worked.
 */
export async function platformFetch(name, url, init = {}, { creates = false, classify } = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    if (creates) throw new PublishError('unknown', `${name} didn't answer in time, so the post may or may not be live. Check ${name} before retrying.`);
    throw new PublishError('transient', `Couldn't reach ${name}: ${err.message}`);
  }
  if (res.ok) return res;
  const text = await res.text().catch(() => '');
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  const detail = body?.error?.error_user_msg || body?.error?.message || body?.detail || body?.message || body?.error_description
    || (typeof body?.error === 'string' && body.error) || text.slice(0, 200) || res.statusText;
  const message = `${name} (${res.status}): ${detail}`;
  const custom = classify?.(res, body);
  if (custom) throw new PublishError(custom, message);
  if (res.status === 429) {
    const reset = Number(res.headers.get('x-rate-limit-reset')); // X sends an epoch time
    const wait = Number(res.headers.get('retry-after')) || (reset ? Math.ceil(reset - Date.now() / 1000) : 0);
    throw new PublishError('transient', message, Math.max(0, wait));
  }
  if (res.status >= 500) throw new PublishError('transient', message);
  throw new PublishError(res.status === 401 ? 'auth' : 'permanent', message);
}

export const form = (data) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(data).toString(),
});
export const jsonBody = (data, headers = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(data),
});
export const expiresIn = (seconds) => (seconds ? new Date(Date.now() + seconds * 1000).toISOString() : null);
export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
export const isVideo = (m) => m.mime.startsWith('video/');

/** Reads a stored file, or a byte range of it. */
export async function readMedia(env, media, range) {
  const bytes = await storage(env)?.read(media.object_key, range?.offset ?? 0, range?.length ?? media.size);
  if (!bytes) throw new PublishError('permanent', `The file "${media.file_name}" is missing from storage.`);
  return bytes;
}

const MB = 1024 * 1024;
const ratio = (r) => (r >= 1 ? `${r.toFixed(2)}:1` : `1:${(1 / r).toFixed(2)}`);

/** Generic rule check. Returns human-readable problems; empty = fine. */
export function validateContent(rules, { caption, media }) {
  const errors = [];
  const length = (rules.countCaption || ((s) => [...s].length))(caption);
  if (length > rules.captionMax) errors.push(`Caption is ${length} characters; the limit is ${rules.captionMax}.`);
  if (rules.maxHashtags) {
    const tags = caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length || 0;
    if (tags > rules.maxHashtags) errors.push(`${tags} hashtags; the limit is ${rules.maxHashtags}.`);
  }
  const videos = media.filter(isVideo);
  if (!media.length && rules.mediaRequired) errors.push('Needs at least one image or video.');
  if (!media.length && !caption.trim()) errors.push('Needs a caption or media.');
  if (media.length > rules.maxMedia) errors.push(`${media.length} files attached; the limit is ${rules.maxMedia}.`);
  if (videos.length && media.length > 1 && !rules.mixedMedia) errors.push('A video has to be the only file in the post.');

  for (const m of media) {
    const kind = isVideo(m) ? rules.video : rules.image;
    const name = `"${m.file_name || 'file'}"`;
    if (!kind.types.includes(m.mime)) {
      errors.push(`${name}: ${m.mime} isn't accepted (use ${kind.types.map((t) => t.split('/')[1].toUpperCase()).join(', ')}).`);
      continue;
    }
    if (m.size > kind.maxMB * MB) errors.push(`${name}: ${(m.size / MB).toFixed(1)} MB; the limit is ${kind.maxMB} MB.`);
    const r = m.width / m.height;
    if (kind.minRatio && (r < kind.minRatio - 0.005 || r > kind.maxRatio + 0.005)) {
      errors.push(`${name}: shape ${ratio(r)} isn't allowed (${ratio(kind.minRatio)} to ${ratio(kind.maxRatio)}).`);
    }
    if (kind.maxPixels && m.width * m.height > kind.maxPixels) errors.push(`${name}: ${m.width}×${m.height} has too many pixels.`);
    if (isVideo(m) && m.duration != null) {
      if (kind.maxSeconds && m.duration > kind.maxSeconds) errors.push(`${name}: ${Math.round(m.duration)} s long; the limit is ${kind.maxSeconds} s.`);
      if (kind.minSeconds && m.duration < kind.minSeconds) errors.push(`${name}: ${m.duration.toFixed(1)} s long; the minimum is ${kind.minSeconds} s.`);
    }
  }
  return errors;
}
