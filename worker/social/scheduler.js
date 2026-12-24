/**
 * Publishing. The database is the source of truth: every minute the cron finds due posts and
 * sends one queue message per channel. Rescheduling is therefore a single database update, with
 * no delayed job to cancel (Cloudflare Queues can't delay a message beyond 24 hours anyway).
 *
 * A target is claimed with an atomic UPDATE before anything is sent to a platform, so a message
 * delivered twice can't publish twice.
 */
import { HttpError, json } from '../http.js';
import { adapters } from './adapters/index.js';
import { PublishError } from './adapters/base.js';
import { syncAnalytics } from './analytics.js';
import { need } from './auth.js';
import { decryptToken, encryptToken, tokenContext } from './crypto.js';
import { loadMedia, toMedia, withUrls } from './media.js';
import { notify, pruneNotifications } from './notify.js';
import { NOW, body, iso, parse, s } from './util.js';

const MAX_ATTEMPTS = 3;
const STUCK_MINUTES = 15;
const BATCH = 20; // targets started per run; the rest follow a minute later

// ---------------------------------------------------------------- tokens

/** A valid access token for the account, refreshed first when it's about to expire. */
export async function accessToken(env, account) {
  const soon = iso(Date.now() + 5 * 60_000);
  if (!account.token_expires_at || account.token_expires_at > soon) return decryptToken(env, account.access_token_enc, tokenContext(account, 'access'));

  // One refresh at a time: X refresh tokens work once, so two parallel refreshes would lose the account.
  const lock = await env.DB.prepare(
    `UPDATE social_accounts SET refresh_lock_until = ? WHERE id = ? AND (refresh_lock_until IS NULL OR refresh_lock_until < ${NOW}) RETURNING *`,
  ).bind(iso(Date.now() + 90_000), account.id).first();
  if (!lock) throw new PublishError('transient', 'The access token is being refreshed.');
  try {
    if (lock.token_expires_at > soon) return await decryptToken(env, lock.access_token_enc, tokenContext(lock, 'access')); // refreshed meanwhile
    const next = await adapters[lock.platform].refreshToken({ env, refreshToken: await decryptToken(env, lock.refresh_token_enc, tokenContext(lock, 'refresh')) });
    if (!next) {
      if (lock.token_expires_at > iso()) return await decryptToken(env, lock.access_token_enc, tokenContext(lock, 'access'));
      throw new PublishError('auth', 'The connection expired. Reconnect this channel.');
    }
    await env.DB.prepare(
      `UPDATE social_accounts SET access_token_enc = ?, refresh_token_enc = COALESCE(?, refresh_token_enc), token_expires_at = ?, updated_at = ${NOW} WHERE id = ?`,
    ).bind(
      await encryptToken(env, next.accessToken, tokenContext(lock, 'access')), await encryptToken(env, next.refreshToken, tokenContext(lock, 'refresh')), next.expiresAt, lock.id,
    ).run();
    return next.accessToken;
  } finally {
    await env.DB.prepare('UPDATE social_accounts SET refresh_lock_until = NULL WHERE id = ?').bind(account.id).run();
  }
}

export async function markReauth(env, account) {
  const { meta } = await env.DB.prepare(`UPDATE social_accounts SET status = 'reauth', updated_at = ${NOW} WHERE id = ? AND status = 'active'`).bind(account.id).run();
  if (meta.changes) {
    await notify(env, { workspaceId: account.workspace_id, type: 'ACCOUNT_REAUTH', to: 'manage', message: `${account.account_name} (${adapters[account.platform].label}) needs to be reconnected.` });
  }
}

// ---------------------------------------------------------------- outcomes

/** Sets the post's final status once none of its channels is still in progress. */
async function settlePost(env, postId) {
  await env.DB.prepare(
    `UPDATE social_posts SET updated_at = ${NOW}, published_at = COALESCE(published_at, ${NOW}),
       status = CASE WHEN EXISTS (SELECT 1 FROM social_post_targets WHERE post_id = ?1 AND publish_status = 'FAILED') THEN 'FAILED' ELSE 'PUBLISHED' END
     WHERE id = ?1 AND status = 'PUBLISHING'
       AND NOT EXISTS (SELECT 1 FROM social_post_targets WHERE post_id = ?1 AND publish_status IN ('PENDING', 'QUEUED', 'PUBLISHING', 'AWAITING_MANUAL'))`,
  ).bind(postId).run();
}

const FULL_TARGET = `SELECT t.id AS target_id, t.post_id, t.social_account_id, t.custom_caption, t.media AS target_media, t.attempts, t.publish_status,
  p.title, p.caption, p.media, p.workspace_id, p.status AS post_status, p.scheduled_at FROM social_post_targets t JOIN social_posts p ON p.id = t.post_id`;
const content = (t) => ({ caption: t.custom_caption ?? t.caption, mediaIds: parse(t.target_media ?? t.media, []) });
const nameOf = (t) => t.title || t.caption.slice(0, 60) || `Post ${t.post_id}`;

/** Records a published target, freezing the caption and media that actually went out. */
async function markPublished(env, t, { id = null, url = '' }, from) {
  const { caption, mediaIds } = content(t);
  const { meta } = await env.DB.prepare(
    `UPDATE social_post_targets SET publish_status = 'PUBLISHED', platform_post_id = ?, platform_url = ?, error_message = '', next_attempt_at = NULL,
     custom_caption = ?, media = ?, published_at = ${NOW} WHERE id = ? AND publish_status IN (SELECT value FROM json_each(?))`,
  ).bind(id, url, caption, JSON.stringify(mediaIds), t.target_id, JSON.stringify(from)).run();
  await settlePost(env, t.post_id);
  return meta.changes > 0;
}

async function markFailed(env, t, account, message, from) {
  const { meta } = await env.DB.prepare(
    `UPDATE social_post_targets SET publish_status = 'FAILED', error_message = ?, next_attempt_at = NULL WHERE id = ? AND publish_status IN (SELECT value FROM json_each(?))`,
  ).bind(message.slice(0, 1000), t.target_id, JSON.stringify(from)).run();
  await settlePost(env, t.post_id);
  if (meta.changes) {
    await notify(env, {
      workspaceId: t.workspace_id, postId: t.post_id, type: 'PUBLISH_FAILED', to: 'edit',
      message: `"${nameOf(t)}" failed on ${account?.account_name || 'a channel'}: ${message}`,
    });
  }
  return meta.changes > 0;
}

// ---------------------------------------------------------------- publishing one target

export async function publishTarget(env, targetId) {
  const claim = await env.DB.prepare(
    `UPDATE social_post_targets SET publish_status = 'PUBLISHING', attempts = attempts + 1, claimed_at = ${NOW} WHERE id = ? AND publish_status = 'QUEUED' RETURNING id`,
  ).bind(targetId).first();
  if (!claim) return; // already handled by an earlier delivery
  const t = await env.DB.prepare(`${FULL_TARGET} WHERE t.id = ?`).bind(targetId).first();
  const account = await env.DB.prepare('SELECT * FROM social_accounts WHERE id = ?').bind(t.social_account_id).first();
  let live = null;
  try {
    if (account.status !== 'active') throw new PublishError('permanent', 'This channel is disconnected. Reconnect it, then retry.');

    if (account.publish_mode !== 'api') {
      await env.DB.prepare(`UPDATE social_post_targets SET publish_status = 'AWAITING_MANUAL', attempts = 0 WHERE id = ?`).bind(targetId).run();
      if (account.publish_mode === 'manual') {
        await notify(env, { workspaceId: t.workspace_id, postId: t.post_id, type: 'MANUAL_DUE', to: 'edit', message: `Time to post "${nameOf(t)}" on ${account.account_name} (${adapters[account.platform].label}).` });
      }
      return;
    }

    const adapter = adapters[account.platform];
    if (!adapter.configured(env)) throw new PublishError('permanent', `${adapter.label} publishing is switched off on the server.`);
    const { caption, mediaIds } = content(t);
    const media = withUrls(env, await loadMedia(env, mediaIds));
    const errors = adapter.validateMedia({ caption, media });
    if (media.length < mediaIds.length) errors.push('An attached file no longer exists.');
    if (errors.length) throw new PublishError('permanent', errors.join(' '));
    const token = await accessToken(env, account);
    live = await adapter.publishPost({ env, account, token, caption, media, attempt: t.attempts });
  } catch (err) {
    const known = err instanceof PublishError;
    if (!known) console.error(`Publishing target ${targetId} failed:`, err);
    if (err.kind === 'auth') await markReauth(env, account);
    if (err.kind === 'transient' && t.attempts < MAX_ATTEMPTS) {
      const base = Number(env.SOCIAL_RETRY_BASE_SECONDS) || 60;
      const wait = Math.min(Math.max(base * 2 ** (t.attempts - 1), err.retryAfter), 6 * 3600);
      await env.DB.prepare(`UPDATE social_post_targets SET publish_status = 'PENDING', next_attempt_at = ?, error_message = ? WHERE id = ? AND publish_status = 'PUBLISHING'`)
        .bind(iso(Date.now() + wait * 1000), err.message.slice(0, 1000), targetId).run();
      return;
    }
    // An unexpected error could have happened after the platform accepted the post, so it isn't retried.
    await markFailed(env, t, account, known ? err.message : `Unexpected error: ${err.message}. Check the channel before retrying.`, ['PUBLISHING']);
    return;
  }
  await markPublished(env, t, live, ['PUBLISHING']);
}

// ---------------------------------------------------------------- cron and queue

/** Starts everything that is due. Safe to run at any time, and more than once at a time. */
export async function runDue(env) {
  await env.DB.prepare(`UPDATE social_posts SET status = 'PUBLISHING', updated_at = ${NOW} WHERE status = 'SCHEDULED' AND scheduled_at <= ${NOW}`).run();
  const { results } = await env.DB.prepare(
    `UPDATE social_post_targets SET publish_status = 'QUEUED', claimed_at = ${NOW} WHERE id IN (
       SELECT t.id FROM social_post_targets t JOIN social_posts p ON p.id = t.post_id
       WHERE t.publish_status = 'PENDING' AND p.status = 'PUBLISHING' AND (t.next_attempt_at IS NULL OR t.next_attempt_at <= ${NOW})
       ORDER BY p.scheduled_at LIMIT ${BATCH}) RETURNING id`,
  ).all();
  if (!results.length) return;
  if (env.SOCIAL_QUEUE) await env.SOCIAL_QUEUE.sendBatch(results.map(({ id }) => ({ body: { targetId: id } })));
  else for (const { id } of results) await publishTarget(env, id); // no queue bound: publish here
}

/** Repairs what a crash or lost message left behind. */
async function recover(env) {
  const cutoff = iso(Date.now() - STUCK_MINUTES * 60_000);
  // Never reached a platform: safe to queue again.
  await env.DB.prepare(`UPDATE social_post_targets SET publish_status = 'PENDING' WHERE publish_status = 'QUEUED' AND claimed_at < ?`).bind(cutoff).run();
  // Stopped halfway: it may be live, so a person has to look.
  const { results } = await env.DB.prepare(`${FULL_TARGET} WHERE t.publish_status = 'PUBLISHING' AND t.claimed_at < ? LIMIT 5`).bind(cutoff).all();
  for (const t of results) {
    const account = await env.DB.prepare('SELECT * FROM social_accounts WHERE id = ?').bind(t.social_account_id).first();
    await markFailed(env, t, account, 'Publishing stopped halfway, so the post may or may not be live. Check the channel before retrying.', ['PUBLISHING']);
  }
  // Posts whose last channel finished but whose own status wasn't updated.
  const { results: open } = await env.DB.prepare(
    `SELECT id FROM social_posts p WHERE status = 'PUBLISHING' AND NOT EXISTS (SELECT 1 FROM social_post_targets t WHERE t.post_id = p.id
     AND t.publish_status IN ('PENDING', 'QUEUED', 'PUBLISHING', 'AWAITING_MANUAL')) LIMIT 10`,
  ).all();
  for (const { id } of open) await settlePost(env, id);
}

export async function runSocialCron(cron, env) {
  if (!env.DB) return;
  if (cron === '* * * * *') {
    await runDue(env);
    await recover(env);
    return;
  }
  await syncAnalytics(env);
  await env.DB.prepare(`DELETE FROM social_oauth_states WHERE expires_at < ${NOW}`).run();
  await pruneNotifications(env);
}

export async function consumeSocialQueue(batch, env) {
  for (const message of batch.messages) {
    // publishTarget records every outcome itself. If the database is down, the queue delivers again.
    try {
      await publishTarget(env, Number(message.body?.targetId));
      message.ack();
    } catch (err) {
      console.error('Social queue message failed:', err);
      message.retry({ delaySeconds: 60 });
    }
  }
}

// ---------------------------------------------------------------- routes: retry, one-click, browser helper

async function targetFor(c, permission = 'edit') {
  const t = await c.env.DB.prepare(`${FULL_TARGET} WHERE t.id = ?`).bind(c.params[0]).first();
  if (!t) throw new HttpError(404, 'Not found.');
  await need(c, t.workspace_id, permission);
  const account = await c.env.DB.prepare('SELECT * FROM social_accounts WHERE id = ?').bind(t.social_account_id).first();
  return { t, account };
}

async function retry(c) {
  const { t } = await targetFor(c);
  if (t.publish_status !== 'FAILED' || !['FAILED', 'PUBLISHING'].includes(t.post_status)) throw new HttpError(409, 'Only a failed channel can be retried.');
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE social_post_targets SET publish_status = 'PENDING', attempts = 0, next_attempt_at = NULL, error_message = '' WHERE id = ? AND publish_status = 'FAILED'`).bind(t.target_id),
    c.env.DB.prepare(`UPDATE social_posts SET status = 'PUBLISHING', updated_at = ${NOW} WHERE id = ? AND status = 'FAILED'`).bind(t.post_id),
  ]);
  c.ctx.waitUntil(runDue(c.env));
  return json({ ok: true });
}

/** Everything a person needs to post by hand. */
async function manualInfo(c) {
  const { t, account } = await targetFor(c);
  const { caption, mediaIds } = content(t);
  return json({
    caption, openUrl: adapters[account.platform].manualUrl(caption), platform: account.platform, accountName: account.account_name,
    media: (await loadMedia(c.env, mediaIds)).map(toMedia),
  });
}

const cleanUrl = (value) => {
  const url = s(value, 500);
  if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) throw new HttpError(422, 'The link must start with https://');
  return url;
};

/** Body: { url } when posted by hand, or { failed: true, error } to give up. A failed target can also be marked as posted. */
async function manualDone(c) {
  const { t, account } = await targetFor(c);
  const input = await body(c);
  const ok = input.failed
    ? await markFailed(c.env, t, account, s(input.error, 500) || `Not posted (${c.user.name}).`, ['AWAITING_MANUAL'])
    : await markPublished(c.env, t, { url: cleanUrl(input.url) }, ['AWAITING_MANUAL', 'FAILED']);
  if (!ok) throw new HttpError(409, 'This channel isn\'t waiting to be posted.');
  if (!input.failed && t.post_status === 'FAILED') {
    await c.env.DB.prepare(
      `UPDATE social_posts SET status = 'PUBLISHED', updated_at = ${NOW} WHERE id = ?1 AND status = 'FAILED' AND NOT EXISTS (SELECT 1 FROM social_post_targets WHERE post_id = ?1 AND publish_status <> 'PUBLISHED')`,
    ).bind(t.post_id).run();
  }
  return json({ ok: true });
}

/** Browser helper: hands out the next due job for `platform`, claiming it. Body: { platform } */
async function browserClaim(c) {
  const { platform } = await body(c);
  const { results } = await c.env.DB.prepare(
    `${FULL_TARGET} JOIN social_accounts a ON a.id = t.social_account_id
     WHERE t.publish_status = 'AWAITING_MANUAL' AND a.publish_mode = 'browser' AND a.platform = ?1 AND a.status = 'active'
       AND (?2 = 1 OR EXISTS (SELECT 1 FROM social_members m WHERE m.workspace_id = p.workspace_id AND m.user_id = ?3 AND m.role IN ('OWNER', 'ADMIN', 'EDITOR')))
     ORDER BY p.scheduled_at LIMIT 1`,
  ).bind(String(platform), c.user.is_owner ? 1 : 0, c.user.id).all();
  const t = results[0];
  if (!t) return json({ job: null });
  const claim = await c.env.DB.prepare(
    `UPDATE social_post_targets SET publish_status = 'PUBLISHING', attempts = attempts + 1, claimed_at = ${NOW} WHERE id = ? AND publish_status = 'AWAITING_MANUAL' RETURNING id`,
  ).bind(t.target_id).first();
  if (!claim) return json({ job: null });
  const account = await c.env.DB.prepare('SELECT account_name FROM social_accounts WHERE id = ?').bind(t.social_account_id).first();
  const { caption, mediaIds } = content(t);
  return json({ job: { targetId: t.target_id, accountName: account.account_name, title: nameOf(t), caption, media: (await loadMedia(c.env, mediaIds)).map(toMedia) } });
}

/** Body: { url } on success, { error } on failure, { release: true } to hand the job back untouched. */
async function browserResult(c) {
  const { t, account } = await targetFor(c);
  if (account.publish_mode !== 'browser') throw new HttpError(409, 'This channel doesn\'t use the browser helper.');
  const input = await body(c);
  let ok;
  if (input.release) {
    ok = (await c.env.DB.prepare(`UPDATE social_post_targets SET publish_status = 'AWAITING_MANUAL' WHERE id = ? AND publish_status = 'PUBLISHING'`).bind(t.target_id).run()).meta.changes > 0;
  } else if (input.error) ok = await markFailed(c.env, t, account, s(input.error, 900), ['PUBLISHING']);
  else ok = await markPublished(c.env, t, { url: cleanUrl(input.url) }, ['PUBLISHING']);
  if (!ok) throw new HttpError(409, 'This job is no longer active.');
  return json({ ok: true });
}

export const publishRoutes = [
  ['POST', /^\/targets\/(\d+)\/retry$/, retry],
  ['GET', /^\/targets\/(\d+)\/manual$/, manualInfo],
  ['POST', /^\/targets\/(\d+)\/manual$/, manualDone],
  ['POST', /^\/browser\/claim$/, browserClaim],
  ['POST', /^\/targets\/(\d+)\/browser-result$/, browserResult],
];
