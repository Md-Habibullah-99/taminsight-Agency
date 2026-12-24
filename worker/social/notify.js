/**
 * Notifications: saved in-app, and optionally sent to NOTIFY_WEBHOOK_URL (signed), which is the
 * hook for e-mail, Telegram, Slack and so on.
 */
import { json } from '../http.js';
import { hmac } from '../admin.js';
import { can } from './auth.js';
import { NOW, body } from './util.js';

/** Members of a workspace plus the agency owner: [{ id, name, handle, email, role }]. */
export async function members(env, workspaceId) {
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.name, u.handle, u.email, CASE WHEN u.is_owner = 1 THEN 'OWNER' ELSE m.role END AS role
     FROM social_users u LEFT JOIN social_members m ON m.user_id = u.id AND m.workspace_id = ?
     WHERE u.is_active = 1 AND (u.is_owner = 1 OR m.role IS NOT NULL) ORDER BY u.is_owner DESC, u.name`,
  ).bind(workspaceId).all();
  return results;
}

/**
 * Tells people about something. `to`: a permission name (everyone who has it), or a list of
 * user ids. Whoever caused it isn't notified.
 */
export async function notify(env, { workspaceId, postId = null, type, message, to, actorId = null }) {
  const people = (await members(env, workspaceId)).filter((m) => m.id !== actorId && (Array.isArray(to) ? to.includes(m.id) : can(m.role, to)));
  if (!people.length) return;
  const text = message.slice(0, 500);
  await env.DB.batch(people.map((p) => env.DB.prepare(
    'INSERT INTO social_notifications (user_id, type, post_id, message) VALUES (?, ?, ?, ?)',
  ).bind(p.id, type, postId, text)));
  if (!env.NOTIFY_WEBHOOK_URL) return;
  const payload = JSON.stringify({ type, message: text, postId, workspaceId, recipients: people.map(({ name, handle, email }) => ({ name, handle, email })), sentAt: new Date().toISOString() });
  try {
    await fetch(env.NOTIFY_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(env.NOTIFY_WEBHOOK_SECRET && { 'x-taminsight-signature': await hmac(env.NOTIFY_WEBHOOK_SECRET, payload) }) },
      body: payload,
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.warn('Notification webhook failed:', err.message); // the in-app copy is already saved
  }
}

async function list(c) {
  const [{ results }, unread] = await Promise.all([
    c.env.DB.prepare(
      `SELECT n.*, p.title, p.workspace_id FROM social_notifications n LEFT JOIN social_posts p ON p.id = n.post_id
       WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 60`,
    ).bind(c.user.id).all(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM social_notifications WHERE user_id = ? AND is_read = 0').bind(c.user.id).first(),
  ]);
  return json({
    unread: unread.n,
    items: results.map((n) => ({ id: n.id, type: n.type, postId: n.post_id, workspaceId: n.workspace_id, message: n.message, isRead: !!n.is_read, createdAt: n.created_at })),
  });
}

/** Body: { id } for one notification, or {} for all. */
async function read(c) {
  const { id } = await body(c);
  await c.env.DB.prepare(`UPDATE social_notifications SET is_read = 1 WHERE user_id = ? ${id ? 'AND id = ?' : ''}`).bind(...[c.user.id, ...(id ? [Number(id)] : [])]).run();
  return new Response(null, { status: 204 });
}

/** Keeps the table small: read notifications go after 60 days. */
export const pruneNotifications = (env) =>
  env.DB.prepare(`DELETE FROM social_notifications WHERE is_read = 1 AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ', ${NOW}, '-60 days')`).run();

export const notificationRoutes = [
  ['GET', /^\/notifications$/, list],
  ['POST', /^\/notifications\/read$/, read],
];
