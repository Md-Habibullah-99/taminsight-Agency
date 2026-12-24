/** Shared by the social modules. */
import { HttpError } from '../http.js';

export const s = (v, max) => String(v ?? '').trim().slice(0, max);
export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
export const iso = (ms = Date.now()) => new Date(ms).toISOString();
export const parse = (text, fallback) => { try { return text ? JSON.parse(text) : fallback; } catch { return fallback; } };

/** Public address of the site: needed for OAuth redirects and for media links sent to platforms. */
export const baseUrl = (env, request) => (env.SOCIAL_PUBLIC_URL || (request ? new URL(request.url).origin : '')).replace(/\/+$/, '');

export async function body(c) {
  const data = await c.request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Invalid JSON body.');
  return data;
}

/** An ISO-8601 time with an offset or Z, returned in UTC. */
export function isoTime(value, field = 'scheduledAt') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new HttpError(422, `${field} must be an ISO-8601 time such as 2026-01-31T09:00:00Z.`);
  }
  return iso(Date.parse(value));
}
