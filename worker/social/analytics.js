/** Performance numbers: fetched from the platforms every few hours, one snapshot per fetch. */
import { json } from '../http.js';
import { adapters } from './adapters/index.js';
import { accessToken, markReauth } from './scheduler.js';
import { need } from './auth.js';
import { NOW, iso, isoTime } from './util.js';

const DAYS = 30; // how long after publishing a post is followed
const EVERY_HOURS = 6;
const PER_RUN = 8; // small, to stay inside the free plan's limit of 50 requests per run

export async function syncAnalytics(env) {
  const { results } = await env.DB.prepare(
    `SELECT t.id AS target_id, t.platform_post_id, a.* FROM social_post_targets t JOIN social_accounts a ON a.id = t.social_account_id
     WHERE t.publish_status = 'PUBLISHED' AND t.platform_post_id IS NOT NULL AND t.platform_post_id <> '' AND a.publish_mode = 'api' AND a.status = 'active'
       AND t.published_at > ? AND (t.synced_at IS NULL OR t.synced_at < ?) ORDER BY t.synced_at IS NOT NULL, t.synced_at LIMIT ${PER_RUN}`,
  ).bind(iso(Date.now() - DAYS * 86400_000), iso(Date.now() - EVERY_HOURS * 3600_000)).all();
  const limited = new Set(); // platforms that said "slow down": skipped until the next run
  for (const row of results) {
    if (limited.has(row.platform) || !adapters[row.platform].configured(env)) continue;
    try {
      const m = await adapters[row.platform].fetchAnalytics({ env, account: row, token: await accessToken(env, row), postId: row.platform_post_id });
      if (m) {
        await env.DB.prepare('INSERT INTO social_post_analytics (post_target_id, likes, comments, shares, impressions, clicks) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(row.target_id, ...['likes', 'comments', 'shares', 'impressions', 'clicks'].map((k) => m[k] ?? null)).run();
      }
    } catch (err) {
      console.warn(`Analytics for target ${row.target_id} failed:`, err.message);
      if (err.kind === 'transient') { limited.add(row.platform); continue; }
      if (err.kind === 'auth') await markReauth(env, row);
    }
    await env.DB.prepare(`UPDATE social_post_targets SET synced_at = ${NOW} WHERE id = ?`).bind(row.target_id).run();
  }
}

/** Latest numbers for everything published between `from` and `to`. */
async function report(c) {
  await need(c, c.params[0], 'view');
  const q = c.url.searchParams;
  const from = q.get('from') ? isoTime(q.get('from'), 'from') : iso(Date.now() - 30 * 86400_000);
  const to = q.get('to') ? isoTime(q.get('to'), 'to') : iso();
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.post_id, t.platform_url, t.published_at, p.title, p.caption, a.platform, a.account_name, a.publish_mode,
       s.likes, s.comments, s.shares, s.impressions, s.clicks, s.fetched_at
     FROM social_post_targets t JOIN social_posts p ON p.id = t.post_id JOIN social_accounts a ON a.id = t.social_account_id
     LEFT JOIN social_post_analytics s ON s.id = (SELECT MAX(id) FROM social_post_analytics WHERE post_target_id = t.id)
     WHERE p.workspace_id = ? AND t.publish_status = 'PUBLISHED' AND t.published_at >= ? AND t.published_at <= ? ORDER BY t.published_at DESC LIMIT 500`,
  ).bind(c.params[0], from, to).all();
  const keys = ['likes', 'comments', 'shares', 'impressions', 'clicks'];
  const totals = Object.fromEntries(keys.map((k) => [k, results.reduce((n, r) => n + (r[k] || 0), 0)]));
  return json({
    totals: { published: results.length, ...totals },
    items: results.map((r) => ({
      targetId: r.id, postId: r.post_id, title: r.title || r.caption.slice(0, 60), platform: r.platform, accountName: r.account_name, url: r.platform_url,
      publishMode: r.publish_mode, publishedAt: r.published_at, fetchedAt: r.fetched_at, ...Object.fromEntries(keys.map((k) => [k, r[k]])),
    })),
  });
}

/** Every snapshot of one published target, oldest first. */
async function history(c) {
  const t = await c.env.DB.prepare('SELECT p.workspace_id FROM social_post_targets t JOIN social_posts p ON p.id = t.post_id WHERE t.id = ?').bind(c.params[0]).first();
  await need(c, t?.workspace_id ?? 0, 'view');
  const { results } = await c.env.DB.prepare(
    'SELECT likes, comments, shares, impressions, clicks, fetched_at AS fetchedAt FROM social_post_analytics WHERE post_target_id = ? ORDER BY id LIMIT 500',
  ).bind(c.params[0]).all();
  return json({ items: results });
}

export const analyticsRoutes = [
  ['GET', /^\/workspaces\/(\d+)\/analytics$/, report],
  ['GET', /^\/targets\/(\d+)\/analytics$/, history],
];
