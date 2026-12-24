/** Social channels: OAuth connection, manual and browser channels, weekly posting slots. */
import { HttpError, json } from '../http.js';
import { readCookie, sha256 } from '../admin.js';
import { adapters } from './adapters/index.js';
import { cookieName, makeCookie, need, roleIn, can } from './auth.js';
import { encryptToken, pkceChallenge, randomToken, tokenContext } from './crypto.js';
import { upcomingSlots } from './slots.js';
import { NOW, baseUrl, body, iso, s } from './util.js';

const STATE_MINUTES = 10;
const MODES = ['api', 'manual', 'browser'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const toAccount = (a) => ({
  id: a.id, platform: a.platform, accountName: a.account_name, profileUrl: a.profile_url, publishMode: a.publish_mode, status: a.status,
  hasToken: !!a.access_token_enc, tokenExpiresAt: a.token_expires_at, canRefresh: !!a.refresh_token_enc, createdAt: a.created_at,
});

async function accountFor(c, permission) {
  const a = await c.env.DB.prepare('SELECT * FROM social_accounts WHERE id = ?').bind(c.params[0]).first();
  if (!a) throw new HttpError(404, 'Not found.');
  await need(c, a.workspace_id, permission);
  return a;
}

async function list(c) {
  await need(c, c.params[0], 'view');
  const [accounts, slots] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM social_accounts WHERE workspace_id = ? AND status <> 'disconnected' ORDER BY platform, account_name`).bind(c.params[0]).all(),
    c.env.DB.prepare('SELECT s.* FROM social_posting_slots s JOIN social_accounts a ON a.id = s.social_account_id WHERE a.workspace_id = ? ORDER BY day_of_week, time_utc').bind(c.params[0]).all(),
  ]);
  return json({
    items: accounts.results.map((a) => ({
      ...toAccount(a), slots: slots.results.filter((x) => x.social_account_id === a.id).map((x) => ({ dayOfWeek: x.day_of_week, timeUtc: x.time_utc })),
    })),
  });
}

/** A connected account keeps its id (and its posts and slots) when it's connected again. */
async function saveAccount(env, workspaceId, platform, a, mode) {
  const key = { workspace_id: workspaceId, platform, external_id: a.externalId };
  return env.DB.prepare(
    `INSERT INTO social_accounts (workspace_id, platform, external_id, account_name, profile_url, publish_mode, access_token_enc, refresh_token_enc, token_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (workspace_id, platform, external_id) DO UPDATE SET account_name = excluded.account_name, profile_url = excluded.profile_url,
       publish_mode = excluded.publish_mode, access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc,
       token_expires_at = excluded.token_expires_at, status = 'active', updated_at = ${NOW} RETURNING *`,
  ).bind(
    workspaceId, platform, a.externalId, s(a.name, 200), a.profileUrl || '', mode,
    await encryptToken(env, a.accessToken, tokenContext(key, 'access')), await encryptToken(env, a.refreshToken, tokenContext(key, 'refresh')), a.expiresAt ?? null,
  ).first();
}

/** Adds a channel without OAuth. Body: { platform, accountName, profileUrl, publishMode: 'manual' | 'browser' } */
async function add(c) {
  const ws = c.params[0];
  await need(c, ws, 'manage');
  const input = await body(c);
  const adapter = Object.hasOwn(adapters, input.platform) ? adapters[input.platform] : null;
  if (!adapter) throw new HttpError(422, 'Unknown platform.');
  const name = s(input.accountName, 200);
  if (!name) throw new HttpError(422, 'Enter the account name.');
  const profileUrl = s(input.profileUrl, 300);
  if (profileUrl && !/^https:\/\/[^\s"'<>]+$/.test(profileUrl)) throw new HttpError(422, 'The profile link must start with https://');
  if (input.platform === 'mock') {
    if (!adapter.configured(c.env)) throw new HttpError(422, 'The mock channel is off. Set SOCIAL_MOCK="true" to use it.');
    return json(toAccount(await saveAccount(c.env, ws, 'mock', { externalId: `mock-${name.toLowerCase()}`, name, profileUrl, ...adapter.newTokens() }, 'api')), 201);
  }
  if (!['manual', 'browser'].includes(input.publishMode)) throw new HttpError(422, 'publishMode must be manual or browser.');
  if (input.publishMode === 'browser' && input.platform !== 'x') throw new HttpError(422, 'The browser helper only supports X. The other platforms have a free API.');
  return json(toAccount(await saveAccount(c.env, ws, input.platform, { externalId: `manual:${name.toLowerCase()}`, name, profileUrl }, input.publishMode)), 201);
}

/** Body: { accountName, publishMode } */
async function update(c) {
  const a = await accountFor(c, 'manage');
  const input = await body(c);
  const mode = input.publishMode ?? a.publish_mode;
  if (!MODES.includes(mode)) throw new HttpError(422, 'Unknown publishing mode.');
  if (mode === 'api' && !a.access_token_enc) throw new HttpError(422, 'Connect this account first to publish automatically.');
  if (mode === 'browser' && a.platform !== 'x') throw new HttpError(422, 'The browser helper only supports X.');
  const row = await c.env.DB.prepare(`UPDATE social_accounts SET account_name = ?, publish_mode = ?, updated_at = ${NOW} WHERE id = ? RETURNING *`)
    .bind(s(input.accountName ?? a.account_name, 200) || a.account_name, mode, a.id).first();
  return json(toAccount(row));
}

/** Deletes the tokens. The row stays when posts used it, so their history is kept. */
async function disconnect(c) {
  const a = await accountFor(c, 'manage');
  const used = await c.env.DB.prepare('SELECT 1 AS yes FROM social_post_targets WHERE social_account_id = ? LIMIT 1').bind(a.id).first();
  if (used) {
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE social_accounts SET status = 'disconnected', access_token_enc = NULL, refresh_token_enc = NULL, token_expires_at = NULL, updated_at = ${NOW} WHERE id = ?`).bind(a.id),
      c.env.DB.prepare('DELETE FROM social_posting_slots WHERE social_account_id = ?').bind(a.id),
    ]);
  } else await c.env.DB.prepare('DELETE FROM social_accounts WHERE id = ?').bind(a.id).run();
  return new Response(null, { status: 204 });
}

// ---------------------------------------------------------------- OAuth 2.0

const redirectUri = (env, request, platform) => `${baseUrl(env, request)}/api/social/oauth/${platform}/callback`;

/** Returns the platform's sign-in address. The random state is single-use and tied to this browser. */
async function connect(c) {
  const [ws, platform] = c.params;
  await need(c, ws, 'manage');
  const adapter = Object.hasOwn(adapters, platform) ? adapters[platform] : null;
  if (!adapter?.authorizeUrl) throw new HttpError(404, 'Not found.');
  if (!adapter.configured(c.env)) throw new HttpError(422, `${adapter.label} isn't set up on the server yet. See SOCIAL_MODULE_README.md.`);
  await encryptToken(c.env, 'check', 'check'); // fail now, not after signing in, when the key is missing
  const state = randomToken();
  const verifier = randomToken(48);
  await c.env.DB.prepare('INSERT INTO social_oauth_states (state_hash, workspace_id, user_id, platform, code_verifier, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(await sha256(state), ws, c.user.id, platform, verifier, iso(Date.now() + STATE_MINUTES * 60_000)).run();
  const url = adapter.authorizeUrl({ env: c.env, state, challenge: await pkceChallenge(verifier), redirectUri: redirectUri(c.env, c.request, platform) });
  // SameSite=Lax, because the platform sends the browser back here from another site.
  return json({ url }, 200, { 'set-cookie': makeCookie(c.request, c.env, 'tsoauth', state, STATE_MINUTES * 60, 'Lax') });
}

/**
 * The platform's redirect. The panel's SameSite=Strict session cookie isn't sent on it, so the
 * caller is identified by the state, which must match this browser's cookie.
 * Returns { ok, message } for the page to show.
 */
export async function oauthCallback(request, env, platform) {
  const q = new URL(request.url).searchParams;
  const state = q.get('state') || '';
  const adapter = Object.hasOwn(adapters, platform) ? adapters[platform] : null;
  if (!adapter?.connect) return { ok: false, message: 'Unknown platform.' };
  if (!state || readCookie(request, cookieName(request, env, 'tsoauth')) !== state) return { ok: false, message: 'This sign-in was started in another browser or has expired. Try again.' };
  const row = await env.DB.prepare(`DELETE FROM social_oauth_states WHERE state_hash = ? AND platform = ? AND expires_at > ${NOW} RETURNING *`).bind(await sha256(state), platform).first();
  if (!row) return { ok: false, message: 'This sign-in has expired. Try again.' };
  if (q.get('error') || !q.get('code')) return { ok: false, message: `${adapter.label} did not give access: ${s(q.get('error_description') || q.get('error') || 'no code', 300)}` };
  const user = await env.DB.prepare('SELECT * FROM social_users WHERE id = ? AND is_active = 1').bind(row.user_id).first();
  const role = user && await roleIn(env, user, row.workspace_id);
  if (!role || !can(role, 'manage')) return { ok: false, message: 'You no longer have access to this workspace.' };
  try {
    const accounts = await adapter.connect({ env, code: q.get('code'), verifier: row.code_verifier, redirectUri: redirectUri(env, request, platform) });
    for (const a of accounts) await saveAccount(env, row.workspace_id, platform, a, 'api');
    return { ok: true, message: `Connected: ${accounts.map((a) => a.name).join(', ')}` };
  } catch (err) {
    console.error('OAuth connection failed:', err.message);
    return { ok: false, message: err.message };
  }
}

// ---------------------------------------------------------------- posting slots

/** Replaces a channel's weekly slots. Body: { slots: [{ dayOfWeek: 0-6 (0 = Sunday), timeUtc: "09:00" }] } */
async function saveSlots(c) {
  const a = await accountFor(c, 'manage');
  const { slots } = await body(c);
  if (!Array.isArray(slots) || slots.length > 100) throw new HttpError(422, 'Send up to 100 slots.');
  for (const x of slots) {
    if (!Number.isInteger(x?.dayOfWeek) || x.dayOfWeek < 0 || x.dayOfWeek > 6 || !TIME_RE.test(x.timeUtc)) throw new HttpError(422, 'Each slot needs dayOfWeek 0-6 and timeUtc HH:MM.');
  }
  const unique = [...new Map(slots.map((x) => [`${x.dayOfWeek} ${x.timeUtc}`, x])).values()];
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM social_posting_slots WHERE social_account_id = ?').bind(a.id),
    ...unique.map((x) => c.env.DB.prepare('INSERT INTO social_posting_slots (social_account_id, day_of_week, time_utc) VALUES (?, ?, ?)').bind(a.id, x.dayOfWeek, x.timeUtc)),
  ]);
  return json({ slots: unique });
}

/** The first weekly slot of these channels that no other post on them already uses. */
export async function nextFreeSlot(env, accountIds, exceptPostId = 0) {
  const ids = JSON.stringify(accountIds);
  const [{ results: slots }, { results: taken }] = await Promise.all([
    env.DB.prepare('SELECT DISTINCT day_of_week, time_utc FROM social_posting_slots WHERE social_account_id IN (SELECT value FROM json_each(?))').bind(ids).all(),
    env.DB.prepare(
      `SELECT DISTINCT p.scheduled_at FROM social_posts p JOIN social_post_targets t ON t.post_id = p.id
       WHERE p.status = 'SCHEDULED' AND p.scheduled_at > ${NOW} AND p.id <> ? AND t.social_account_id IN (SELECT value FROM json_each(?))`,
    ).bind(exceptPostId, ids).all(),
  ]);
  const used = new Set(taken.map((r) => r.scheduled_at));
  const free = upcomingSlots(slots, Date.now()).find((at) => !used.has(iso(at)));
  return free ? iso(free) : null;
}

export const accountRoutes = [
  ['GET', /^\/workspaces\/(\d+)\/accounts$/, list],
  ['POST', /^\/workspaces\/(\d+)\/accounts$/, add],
  ['POST', /^\/workspaces\/(\d+)\/connect\/([a-z]+)$/, connect],
  ['PATCH', /^\/accounts\/(\d+)$/, update],
  ['DELETE', /^\/accounts\/(\d+)$/, disconnect],
  ['PUT', /^\/accounts\/(\d+)\/slots$/, saveSlots],
];
