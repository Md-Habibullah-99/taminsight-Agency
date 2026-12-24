/** Threaded comments, @mentions, internal notes, and client review links. */
import { HttpError, json } from '../http.js';
import { sha256 } from '../admin.js';
import { can } from './auth.js';
import { randomToken } from './crypto.js';
import { loadMedia, toMedia } from './media.js';
import { members, notify } from './notify.js';
import { loadPost, loadTargets, moveStatus, postFor, titleOf } from './posts.js';
import { NOW, baseUrl, body, iso, s } from './util.js';

const MAX_BODY = 3000;
const GUEST_COMMENTS_PER_HOUR = 20;

const toComment = (k) => ({
  id: k.id, parentId: k.parent_comment_id, targetId: k.target_id, mediaSeconds: k.media_seconds, authorId: k.author_id, authorName: k.author_name,
  body: k.body, isInternal: !!k.is_internal, isResolved: !!k.is_resolved, createdAt: k.created_at,
});

async function load(env, postId, internal) {
  const { results } = await env.DB.prepare(`SELECT * FROM social_post_comments WHERE post_id = ? ${internal ? '' : 'AND is_internal = 0'} ORDER BY id LIMIT 500`).bind(postId).all();
  return results.map(toComment);
}

async function list(c) {
  const { post, role } = await postFor(c, c.params[0], 'view');
  return json({ items: await load(c.env, post.id, can(role, 'internal')) });
}

/** Saves a comment and notifies whoever is mentioned, or the team when nobody is. */
async function insert(env, post, author, input, { internal }) {
  const text = s(input.body, MAX_BODY);
  if (!text) throw new HttpError(422, 'Write a comment first.');
  let isInternal = internal && !!input.isInternal;
  let parentId = null;
  if (input.parentId) {
    const parent = await env.DB.prepare('SELECT * FROM social_post_comments WHERE id = ? AND post_id = ?').bind(Number(input.parentId), post.id).first();
    if (!parent || (parent.is_internal && !internal)) throw new HttpError(422, 'That comment does not exist.');
    parentId = parent.parent_comment_id ?? parent.id; // threads are one level deep
    isInternal = !!parent.is_internal; // a reply is as private as its thread
  }
  let targetId = null;
  if (input.targetId) {
    const t = await env.DB.prepare('SELECT id FROM social_post_targets WHERE id = ? AND post_id = ?').bind(Number(input.targetId), post.id).first();
    if (!t) throw new HttpError(422, 'That channel is not part of this post.');
    targetId = t.id;
  }
  const seconds = input.mediaSeconds == null ? null : Number(input.mediaSeconds);
  if (seconds !== null && !(seconds >= 0 && seconds < 86400)) throw new HttpError(422, 'mediaSeconds must be a number of seconds.');
  const row = await env.DB.prepare(
    `INSERT INTO social_post_comments (post_id, parent_comment_id, target_id, media_seconds, author_id, author_name, body, is_internal) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
  ).bind(post.id, parentId, targetId, seconds, author.id ?? null, author.name, text, isInternal ? 1 : 0).first();

  const handles = new Set([...text.matchAll(/(?:^|[^\w@])@([a-z0-9][a-z0-9_-]*)/gi)].map((m) => m[1].toLowerCase()));
  const people = (await members(env, post.workspace_id)).filter((m) => !isInternal || can(m.role, 'internal'));
  const mentioned = people.filter((m) => handles.has(m.handle.toLowerCase())).map((m) => m.id);
  const base = { workspaceId: post.workspace_id, postId: post.id, actorId: author.id ?? null };
  const quote = `${text.slice(0, 140)}${text.length > 140 ? '…' : ''}`;
  if (mentioned.length) await notify(env, { ...base, type: 'MENTION', to: mentioned, message: `${author.name} mentioned you on "${titleOf(post)}": ${quote}` });
  const others = people.filter((m) => can(m.role, 'edit') && !mentioned.includes(m.id)).map((m) => m.id);
  await notify(env, { ...base, type: 'COMMENT', to: others, message: `${author.name} commented on "${titleOf(post)}": ${quote}` });
  return toComment(row);
}

/** Body: { body, parentId, isInternal, targetId, mediaSeconds } */
async function create(c) {
  const { post, role } = await postFor(c, c.params[0], 'comment');
  return json(await insert(c.env, post, c.user, await body(c), { internal: can(role, 'internal') }), 201);
}

async function commentFor(c) {
  const k = await c.env.DB.prepare('SELECT * FROM social_post_comments WHERE id = ?').bind(c.params[0]).first();
  if (!k) throw new HttpError(404, 'Not found.');
  const { role } = await postFor(c, k.post_id, 'comment');
  if (k.is_internal && !can(role, 'internal')) throw new HttpError(404, 'Not found.');
  return { k, role, mine: k.author_id === c.user.id };
}

/** Body: { isResolved } (team, or the author) and/or { body } (author only) */
async function update(c) {
  const { k, role, mine } = await commentFor(c);
  const input = await body(c);
  if (input.isResolved !== undefined && !mine && !can(role, 'edit')) throw new HttpError(403, 'Only the team or the author can resolve this.');
  if (input.body !== undefined && !mine) throw new HttpError(403, 'Only the author can edit a comment.');
  const text = input.body === undefined ? k.body : s(input.body, MAX_BODY);
  if (!text) throw new HttpError(422, 'Write a comment first.');
  const row = await c.env.DB.prepare('UPDATE social_post_comments SET body = ?, is_resolved = ? WHERE id = ? RETURNING *')
    .bind(text, (input.isResolved ?? !!k.is_resolved) ? 1 : 0, k.id).first();
  return json(toComment(row));
}

async function remove(c) {
  const { k, role, mine } = await commentFor(c);
  if (!mine && !can(role, 'manage')) throw new HttpError(403, 'Only the author or an admin can delete a comment.');
  await c.env.DB.prepare('DELETE FROM social_post_comments WHERE id = ?').bind(k.id).run();
  return new Response(null, { status: 204 });
}

// ---------------------------------------------------------------- client review links

const toLink = (l) => ({ id: l.id, label: l.label, canApprove: !!l.can_approve, expiresAt: l.expires_at, expired: l.expires_at < iso(), createdAt: l.created_at });

async function listLinks(c) {
  const { post } = await postFor(c, c.params[0], 'edit');
  const { results } = await c.env.DB.prepare('SELECT * FROM social_review_links WHERE post_id = ? ORDER BY id DESC').bind(post.id).all();
  return json({ items: results.map(toLink) });
}

/** Body: { label, days, canApprove }. The address is returned once; only its hash is stored. */
async function createLink(c) {
  const { post } = await postFor(c, c.params[0], 'edit');
  const input = await body(c);
  const days = Math.min(Math.max(parseInt(input.days, 10) || 7, 1), 60);
  const token = randomToken();
  const row = await c.env.DB.prepare('INSERT INTO social_review_links (post_id, token_hash, label, can_approve, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *')
    .bind(post.id, await sha256(token), s(input.label, 100), input.canApprove === false ? 0 : 1, c.user.id, iso(Date.now() + days * 86400_000)).first();
  return json({ ...toLink(row), url: `${baseUrl(c.env, c.request)}/api/social/review/${token}` }, 201);
}

async function revokeLink(c) {
  const l = await c.env.DB.prepare('SELECT * FROM social_review_links WHERE id = ?').bind(c.params[0]).first();
  if (!l) throw new HttpError(404, 'Not found.');
  await postFor(c, l.post_id, 'edit');
  await c.env.DB.prepare('DELETE FROM social_review_links WHERE id = ?').bind(l.id).run();
  return new Response(null, { status: 204 });
}

async function linkFor(c) {
  const l = await c.env.DB.prepare(`SELECT * FROM social_review_links WHERE token_hash = ? AND expires_at > ${NOW}`).bind(await sha256(c.params[0])).first();
  if (!l) throw new HttpError(404, 'This link has expired or was removed. Ask for a new one.');
  return { link: l, post: await loadPost(c.env, l.post_id) };
}
const guest = (input, link) => {
  const name = s(input.name, 60) || link.label;
  if (!name) throw new HttpError(422, 'Enter your name.');
  return { id: null, name: `${name} (client)` };
};

/** What a client sees: the content and the client-visible comments. No history, no internal notes. */
async function review(c) {
  const { link, post } = await linkFor(c);
  const targets = await loadTargets(c.env, post.id);
  const files = await loadMedia(c.env, [...new Set([...post.media, ...targets.flatMap((t) => t.media ?? [])])]);
  return json({
    title: titleOf(post), status: post.status, version: post.version, scheduledAt: post.scheduled_at, approvedBy: post.approved_by_name || null,
    canApprove: !!link.can_approve, name: link.label, expiresAt: link.expires_at,
    versions: (targets.length ? targets : [{ platform: null, account_name: '', custom_caption: null, media: null }]).map((t) => ({
      platform: t.platform, accountName: t.account_name, caption: t.custom_caption ?? post.caption, media: t.media ?? post.media,
    })),
    files: files.map(toMedia),
    comments: (await load(c.env, post.id, false)).map(({ id, parentId, authorName, body: text, isResolved, createdAt }) => ({ id, parentId, authorName, body: text, isResolved, createdAt })),
  });
}

/** Body: { decision: 'approve' | 'changes', version, name, note } */
async function decide(c) {
  const { link, post } = await linkFor(c);
  const input = await body(c);
  if (!link.can_approve) throw new HttpError(403, 'This link is for viewing and commenting only.');
  if (post.status !== 'IN_REVIEW') throw new HttpError(409, 'This post is not waiting for a review anymore.');
  if (!['approve', 'changes'].includes(input.decision)) throw new HttpError(422, 'Unknown decision.');
  const note = s(input.note, MAX_BODY);
  if (input.decision === 'changes' && !note) throw new HttpError(422, 'Tell us what to change.');
  await moveStatus(c.env, post, input.decision === 'approve' ? 'APPROVED' : 'CHANGES_REQUESTED', { actor: guest(input, link), version: input.version, note });
  return json({ ok: true });
}

/** Body: { body, name, parentId } */
async function guestComment(c) {
  const { link, post } = await linkFor(c);
  const recent = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM social_post_comments WHERE post_id = ? AND author_id IS NULL AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')`,
  ).bind(post.id).first();
  if (recent.n >= GUEST_COMMENTS_PER_HOUR) throw new HttpError(429, 'Too many comments. Please try again later.');
  const input = await body(c);
  await insert(c.env, post, guest(input, link), { body: input.body, parentId: input.parentId }, { internal: false });
  return json({ ok: true }, 201);
}

export const commentRoutes = [
  ['GET', /^\/posts\/(\d+)\/comments$/, list],
  ['POST', /^\/posts\/(\d+)\/comments$/, create],
  ['PATCH', /^\/comments\/(\d+)$/, update],
  ['DELETE', /^\/comments\/(\d+)$/, remove],
  ['GET', /^\/posts\/(\d+)\/review-links$/, listLinks],
  ['POST', /^\/posts\/(\d+)\/review-links$/, createLink],
  ['DELETE', /^\/review-links\/(\d+)$/, revokeLink],
];
export const publicReviewRoutes = [
  ['GET', /^\/review\/([\w-]{43})\/data$/, review],
  ['POST', /^\/review\/([\w-]{43})\/decision$/, decide],
  ['POST', /^\/review\/([\w-]{43})\/comments$/, guestComment],
];
