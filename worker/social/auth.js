/**
 * Who is calling, and what they may do.
 *  - ADMIN_PASSWORD session or ADMIN_TOKEN: the owner (user 1), OWNER of every workspace.
 *  - Team members: a personal sign-in key, exchanged for a cookie or sent as a Bearer token.
 */
import { HttpError } from '../http.js';
import { hasSession, hmac, isLocalDev, readCookie, safeEqual, sameOrigin, sessionSecret, sha256 } from '../admin.js';
import { randomToken } from './crypto.js';

export const ROLES = ['OWNER', 'ADMIN', 'EDITOR', 'REVIEWER', 'VIEWER'];
const TEAM = ['OWNER', 'ADMIN', 'EDITOR'];
const PERMISSIONS = {
  view: ROLES,
  comment: ['OWNER', 'ADMIN', 'EDITOR', 'REVIEWER'],
  edit: TEAM,
  internal: TEAM, // sees internal notes
  approve: ['OWNER', 'ADMIN', 'REVIEWER'],
  manage: ['OWNER', 'ADMIN'],
};
export const can = (role, permission) => PERMISSIONS[permission].includes(role);

const SESSION_HOURS = 24 * 7;
const LOCK = { max: 5, windowMinutes: 15 };
const KEY_PREFIX = 'tsk_';

export const cookieName = (request, env, name) => (isLocalDev(request, env) ? `${name}-dev` : `__Host-${name}`);
export const makeCookie = (request, env, name, value, maxAge, sameSite = 'Strict') =>
  `${cookieName(request, env, name)}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; ${isLocalDev(request, env) ? '' : 'Secure; '}SameSite=${sameSite}`;

export const newKey = () => `${KEY_PREFIX}${randomToken(24)}`;

const userByKey = async (env, key) => (key.startsWith(KEY_PREFIX)
  ? env.DB.prepare('SELECT * FROM social_users WHERE key_hash = ? AND is_active = 1').bind(await sha256(key)).first()
  : null);

// Tied to key_hash: resetting someone's key signs them out everywhere.
const signSession = (env, user, exp) => hmac(`${sessionSecret(env)}|${user.key_hash}`, `social:${user.id}:${exp}`);

/** The signed-in user, or null. Cookie-based writes must come from our own pages. */
export async function currentUser(request, env) {
  const header = request.headers.get('authorization') || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (env.ADMIN_TOKEN && safeEqual(token, env.ADMIN_TOKEN)) return owner(env);
    return userByKey(env, token);
  }
  let user = null;
  if (await hasSession(request, env)) user = await owner(env);
  else {
    const [id, exp, sig] = (readCookie(request, cookieName(request, env, 'tssocial')) || '').split('.');
    if (id && sig && Number(exp) > Date.now()) {
      const row = await env.DB.prepare('SELECT * FROM social_users WHERE id = ? AND is_active = 1').bind(Number(id)).first();
      if (row?.key_hash && safeEqual(sig, await signSession(env, row, exp))) user = row;
    }
  }
  if (user && request.method !== 'GET' && !sameOrigin(request, env)) throw new HttpError(403, 'Cross-site request blocked.');
  return user;
}
const owner = (env) => env.DB.prepare('SELECT * FROM social_users WHERE id = 1').first();

/** Returns { cookie } or { error, status }. */
export async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return { status: 503, error: 'Sign-in is not configured (set ADMIN_PASSWORD).' };
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256(`${env.IP_SALT || 'taminsight'}:social:${ip}`);
  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM login_attempts WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`,
  ).bind(ipHash, `-${LOCK.windowMinutes} minutes`).first();
  if (recent.n >= LOCK.max) return { status: 429, error: `Too many wrong keys. Try again in ${LOCK.windowMinutes} minutes.` };

  const form = await request.formData().catch(() => null);
  const user = await userByKey(env, String(form?.get('key') || '').trim());
  if (!user) {
    await env.DB.prepare('INSERT INTO login_attempts (ip_hash) VALUES (?)').bind(ipHash).run();
    return { status: 401, error: 'That sign-in key is not valid.' };
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').bind(ipHash).run();
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  return { cookie: makeCookie(request, env, 'tssocial', `${user.id}.${exp}.${await signSession(env, user, exp)}`, SESSION_HOURS * 3600) };
}

/** The user's role in a workspace, or null when they aren't in it (or it doesn't exist). */
export async function roleIn(env, user, workspaceId) {
  if (user.is_owner) {
    return (await env.DB.prepare('SELECT 1 AS ok FROM social_workspaces WHERE id = ?').bind(workspaceId).first()) ? 'OWNER' : null;
  }
  const row = await env.DB.prepare('SELECT role FROM social_members WHERE workspace_id = ? AND user_id = ?').bind(workspaceId, user.id).first();
  return row?.role ?? null;
}

/** Checks workspace access. Outsiders get 404, so they can't tell what exists. */
export async function need(c, workspaceId, permission) {
  const role = await roleIn(c.env, c.user, workspaceId);
  if (!role) throw new HttpError(404, 'Not found.');
  if (!can(role, permission)) throw new HttpError(403, `Your role (${role}) can't do this.`);
  return role;
}
