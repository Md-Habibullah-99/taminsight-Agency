/**
 * Posts: content, per-channel variants, the approval workflow, scheduling and version history.
 */
import { HttpError, json } from '../http.js';
import { adapters } from './adapters/index.js';
import { need } from './auth.js';
import { loadMedia, toMedia } from './media.js';
import { notify } from './notify.js';
import { runDue } from './scheduler.js';
import { nextFreeSlot } from './accounts.js';
import { NOW, body, iso, isoTime, parse, s } from './util.js';

export const STATUSES = ['IDEA', 'DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED'];

/**
 * Moves people can make, and the permission each one needs. SCHEDULED is reached through
 * /schedule (it needs a time and valid content); PUBLISHING, PUBLISHED and FAILED are set only
 * by the publisher.
 */
const MOVES = {
  IDEA: { DRAFT: 'edit' },
  DRAFT: { IDEA: 'edit', IN_REVIEW: 'edit' },
  IN_REVIEW: { DRAFT: 'edit', APPROVED: 'approve', CHANGES_REQUESTED: 'approve' },
  CHANGES_REQUESTED: { DRAFT: 'edit', IN_REVIEW: 'edit' },
  APPROVED: { DRAFT: 'edit', IN_REVIEW: 'edit' },
  SCHEDULED: { APPROVED: 'edit' }, // unschedule
};
const LOCKED = ['PUBLISHING', 'PUBLISHED'];
const CONFLICT = 'Someone else changed this post. Reload it and try again.';

// ---------------------------------------------------------------- loading

export async function loadPost(env, id) {
  const post = await env.DB.prepare('SELECT * FROM social_posts WHERE id = ?').bind(id).first();
  if (!post) throw new HttpError(404, 'Not found.');
  return { ...post, media: parse(post.media, []), tags: parse(post.tags, []) };
}

export async function loadTargets(env, postId) {
  const { results } = await env.DB.prepare(
    `SELECT t.*, a.platform, a.account_name, a.publish_mode, a.status AS account_status FROM social_post_targets t
     JOIN social_accounts a ON a.id = t.social_account_id WHERE t.post_id = ? ORDER BY t.id`,
  ).bind(postId).all();
  return results.map((t) => ({ ...t, media: t.media == null ? null : parse(t.media, []) }));
}

const forTarget = (post, t) => ({ caption: t.custom_caption ?? post.caption, media: t.media ?? post.media });

/** What stops each channel from publishing: [{ targetId, accountId, platform, errors }]. */
async function problems(env, post, targets) {
  const all = [...new Set([...post.media, ...targets.flatMap((t) => t.media ?? [])])];
  const files = new Map((await loadMedia(env, all)).map((m) => [m.id, m]));
  return targets.filter((t) => t.publish_status !== 'PUBLISHED').map((t) => {
    const content = forTarget(post, t);
    const media = content.media.map((id) => files.get(id)).filter(Boolean);
    const errors = adapters[t.platform].validateMedia({ caption: content.caption, media });
    if (media.length < content.media.length) errors.push('An attached file no longer exists.');
    if (t.account_status !== 'active') errors.push('This channel is disconnected. Reconnect it on the Channels page.');
    if (t.publish_mode === 'api' && media.length && ['facebook', 'instagram'].includes(t.platform) && !env.SOCIAL_PUBLIC_URL) {
      errors.push('Set SOCIAL_PUBLIC_URL so Meta can download the media.');
    }
    return { targetId: t.id, accountId: t.social_account_id, platform: t.platform, accountName: t.account_name, errors };
  }).filter((p) => p.errors.length);
}

const toTarget = (t) => ({
  id: t.id, accountId: t.social_account_id, platform: t.platform, accountName: t.account_name, publishMode: t.publish_mode,
  customCaption: t.custom_caption, media: t.media, publishStatus: t.publish_status, attempts: t.attempts, nextAttemptAt: t.next_attempt_at,
  platformPostId: t.platform_post_id, platformUrl: t.platform_url, errorMessage: t.error_message, publishedAt: t.published_at,
});
const toPost = (p) => ({
  id: p.id, workspaceId: p.workspace_id, authorId: p.author_id, title: p.title, caption: p.caption, media: p.media, tags: p.tags, category: p.category,
  status: p.status, scheduledAt: p.scheduled_at, approvedBy: p.approved_by_name || null, approvedAt: p.approved_at, publishedAt: p.published_at,
  version: p.version, createdAt: p.created_at, updatedAt: p.updated_at,
});

async function fullPost(env, id, role) {
  const post = await loadPost(env, id);
  const targets = await loadTargets(env, id);
  const ids = [...new Set([...post.media, ...targets.flatMap((t) => t.media ?? [])])];
  const [media, issues] = await Promise.all([loadMedia(env, ids), problems(env, post, targets)]);
  return { ...toPost(post), role, targets: targets.map(toTarget), files: media.map(toMedia), problems: issues };
}
const reply = async (c, id, role, status = 200) => json(await fullPost(c.env, id, role), status);

/** Loads a post and checks the caller's permission in its workspace. */
export async function postFor(c, id, permission) {
  const post = await loadPost(c.env, id);
  const role = await need(c, post.workspace_id, permission);
  return { post, role };
}

// ---------------------------------------------------------------- content

async function cleanContent(env, workspaceId, input) {
  const out = {};
  if (input.title !== undefined) out.title = s(input.title, 200);
  if (input.caption !== undefined) {
    out.caption = String(input.caption ?? '').replace(/\r\n/g, '\n');
    if (out.caption.length > 65000) throw new HttpError(422, 'The caption is too long.');
  }
  if (input.category !== undefined) out.category = s(input.category, 60);
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags)) throw new HttpError(422, 'tags must be a list.');
    out.tags = [...new Set(input.tags.map((t) => s(t, 40)).filter(Boolean))].slice(0, 15);
  }
  const mediaIds = (list) => {
    if (!Array.isArray(list) || list.length > 20 || !list.every((n) => Number.isInteger(n))) throw new HttpError(422, 'media must be a list of up to 20 file ids.');
    return [...new Set(list)];
  };
  if (input.media !== undefined) out.media = mediaIds(input.media);
  if (input.targets !== undefined) {
    if (!Array.isArray(input.targets) || input.targets.length > 20) throw new HttpError(422, 'targets must be a list of up to 20 channels.');
    out.targets = input.targets.map((t) => ({
      accountId: Number(t?.accountId),
      customCaption: t?.customCaption == null ? null : String(t.customCaption).replace(/\r\n/g, '\n').slice(0, 65000),
      media: t?.media == null ? null : mediaIds(t.media),
    }));
    const ids = out.targets.map((t) => t.accountId);
    if (new Set(ids).size !== ids.length) throw new HttpError(422, 'A channel is listed twice.');
    const { results } = await env.DB.prepare(
      'SELECT id FROM social_accounts WHERE workspace_id = ? AND id IN (SELECT value FROM json_each(?))',
    ).bind(workspaceId, JSON.stringify(ids)).all();
    if (results.length !== ids.length) throw new HttpError(422, 'A channel does not belong to this workspace.');
  }
  const files = [...new Set([...(out.media ?? []), ...(out.targets ?? []).flatMap((t) => t.media ?? [])])];
  if (files.length) {
    const { results } = await env.DB.prepare(
      'SELECT id FROM social_media WHERE workspace_id = ? AND id IN (SELECT value FROM json_each(?))',
    ).bind(workspaceId, JSON.stringify(files)).all();
    if (results.length !== files.length) throw new HttpError(422, 'A media file does not belong to this workspace.');
  }
  return out;
}

const snapshotOf = (post, targets) => ({
  title: post.title, caption: post.caption, media: post.media, tags: post.tags, category: post.category, scheduledAt: post.scheduled_at ?? null,
  targets: targets.map((t) => ({ accountId: t.social_account_id, accountName: t.account_name, customCaption: t.custom_caption, media: t.media })),
});

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const variants = (snap) => snap.targets.map((t) => [t.accountId, t.customCaption, t.media]).sort((a, b) => a[0] - b[0]);

function summarize(before, after) {
  const out = [];
  if (before.title !== after.title) out.push('title');
  if (before.caption !== after.caption) out.push('caption');
  if (!same(before.media, after.media)) out.push('media');
  if (!same(before.tags, after.tags) || before.category !== after.category) out.push('tags');
  if (!same(before.targets.map((t) => t.accountId).sort(), after.targets.map((t) => t.accountId).sort())) out.push('channels');
  else if (!same(variants(before), variants(after))) out.push('channel version');
  if (before.scheduledAt !== after.scheduledAt) out.push('schedule time');
  return out;
}

const addRevision = (env, postId, user, snapshot, summary) => env.DB.prepare(
  'INSERT INTO social_post_revisions (post_id, editor_id, editor_name, snapshot_json, change_summary) VALUES (?, ?, ?, ?, ?)',
).bind(postId, user.id ?? null, user.name, JSON.stringify(snapshot), summary);

const saveTarget = (env, postId, t) => env.DB.prepare(
  `INSERT INTO social_post_targets (post_id, social_account_id, custom_caption, media) VALUES (?, ?, ?, ?)
   ON CONFLICT (post_id, social_account_id) DO UPDATE SET custom_caption = excluded.custom_caption, media = excluded.media
   WHERE social_post_targets.publish_status <> 'PUBLISHED'`,
).bind(postId, t.accountId, t.customCaption, t.media == null ? null : JSON.stringify(t.media));

/**
 * Applies an edit. Content changes to a post that was approved, scheduled or failed send it back
 * to review, because what was approved is no longer what would be published. Changing only the
 * time, title or tags keeps the status.
 */
async function applyEdit(c, post, input, { version, label } = {}) {
  const { env, user } = c;
  if (LOCKED.includes(post.status)) throw new HttpError(409, 'This post is being published or already published, so it can\'t be edited. Duplicate it instead.');
  if (version !== undefined && Number(version) !== post.version) throw new HttpError(409, CONFLICT);
  const change = await cleanContent(env, post.workspace_id, input);
  if (input.scheduledAt !== undefined) {
    change.scheduled_at = input.scheduledAt === null ? null : isoTime(input.scheduledAt);
    if (post.status === 'SCHEDULED') {
      if (!change.scheduled_at) throw new HttpError(422, 'Unschedule the post first to clear its time.');
      if (change.scheduled_at !== post.scheduled_at && change.scheduled_at < iso()) throw new HttpError(422, 'Pick a time in the future.');
    }
  }
  const targets = await loadTargets(env, post.id);
  const before = snapshotOf(post, targets);
  const next = { ...post, ...change };
  let nextTargets = before.targets;
  if (change.targets) {
    const live = targets.filter((t) => t.publish_status === 'PUBLISHED').map((t) => t.social_account_id);
    nextTargets = [
      ...before.targets.filter((t) => live.includes(t.accountId)), // already posted: stays as it was
      ...change.targets.filter((t) => !live.includes(t.accountId)),
    ];
  }
  const after = { ...snapshotOf(next, []), targets: nextTargets };
  const changed = summarize(before, after);
  if (!changed.length) return post.id;

  const contentChanged = changed.some((x) => ['caption', 'media', 'channels', 'channel version'].includes(x));
  const status = contentChanged && ['APPROVED', 'SCHEDULED', 'FAILED'].includes(post.status) ? 'IN_REVIEW' : post.status;
  // Guarded by version and status: a parallel edit, approval or the publisher can't be overwritten.
  const { meta } = await env.DB.prepare(
    `UPDATE social_posts SET title = ?, caption = ?, media = ?, tags = ?, category = ?, scheduled_at = ?, status = ?,
     approved_by_id = ?, approved_by_name = ?, approved_at = ?, version = version + 1, updated_at = ${NOW}
     WHERE id = ? AND version = ? AND status = ?`,
  ).bind(
    next.title, next.caption, JSON.stringify(next.media), JSON.stringify(next.tags), next.category, next.scheduled_at ?? null, status,
    ...(contentChanged ? [null, '', null] : [post.approved_by_id, post.approved_by_name, post.approved_at]), post.id, post.version, post.status,
  ).run();
  if (!meta.changes) throw new HttpError(409, CONFLICT);

  const statements = [];
  if (change.targets) {
    statements.push(env.DB.prepare(
      `DELETE FROM social_post_targets WHERE post_id = ? AND publish_status <> 'PUBLISHED' AND social_account_id NOT IN (SELECT value FROM json_each(?))`,
    ).bind(post.id, JSON.stringify(nextTargets.map((t) => t.accountId))));
    statements.push(...nextTargets.map((t) => saveTarget(env, post.id, t)));
  }
  if (contentChanged) {
    statements.push(env.DB.prepare(
      `UPDATE social_post_targets SET publish_status = 'PENDING', attempts = 0, next_attempt_at = NULL, error_message = '' WHERE post_id = ? AND publish_status = 'FAILED'`,
    ).bind(post.id));
  }
  statements.push(addRevision(env, post.id, user, after, `${label || 'Changed'} ${changed.join(', ')}`));
  await env.DB.batch(statements);
  if (status !== post.status) {
    await notify(env, {
      workspaceId: post.workspace_id, postId: post.id, type: 'REVIEW_REQUESTED', to: 'approve', actorId: user.id,
      message: `${user.name} edited "${titleOf(next)}" after approval. It needs another review.`,
    });
  }
  return post.id;
}

export const titleOf = (p) => p.title || p.caption.split('\n')[0].slice(0, 60) || `Post ${p.id}`;

// ---------------------------------------------------------------- CRUD

async function create(c) {
  const ws = c.params[0];
  const role = await need(c, ws, 'edit');
  const input = await body(c);
  const status = input.status ?? 'DRAFT';
  if (!['IDEA', 'DRAFT'].includes(status)) throw new HttpError(422, 'A new post starts as IDEA or DRAFT.');
  const d = await cleanContent(c.env, ws, input);
  const post = { title: '', caption: '', media: [], tags: [], category: '', ...d, scheduled_at: input.scheduledAt ? isoTime(input.scheduledAt) : null };
  const { id } = await c.env.DB.prepare(
    `INSERT INTO social_posts (workspace_id, author_id, title, caption, media, tags, category, status, scheduled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(ws, c.user.id, post.title, post.caption, JSON.stringify(post.media), JSON.stringify(post.tags), post.category, status, post.scheduled_at).first();
  const targets = d.targets ?? [];
  await c.env.DB.batch([
    ...targets.map((t) => saveTarget(c.env, id, t)),
    addRevision(c.env, id, c.user, { ...snapshotOf(post, []), targets }, 'Created the post'),
  ]);
  return reply(c, id, role, 201);
}

/**
 * Query: status (comma-separated), tag, q, accountId, from & to (ISO, by schedule time — the
 * calendar), limit, offset.
 */
async function list(c) {
  const ws = c.params[0];
  const role = await need(c, ws, 'view');
  const q = c.url.searchParams;
  const where = ['p.workspace_id = ?'];
  const args = [ws];
  if (q.get('status')) {
    const wanted = q.get('status').split(',');
    if (!wanted.every((x) => STATUSES.includes(x))) throw new HttpError(400, 'Unknown status.');
    where.push(`p.status IN (${wanted.map(() => '?').join(', ')})`);
    args.push(...wanted);
  }
  if (q.get('from') || q.get('to')) {
    where.push('p.scheduled_at >= ? AND p.scheduled_at < ?');
    args.push(isoTime(q.get('from') || '', 'from'), isoTime(q.get('to') || '', 'to'));
  }
  if (q.get('tag')) { where.push('EXISTS (SELECT 1 FROM json_each(p.tags) WHERE value = ?)'); args.push(q.get('tag')); }
  if (q.get('accountId')) { where.push('EXISTS (SELECT 1 FROM social_post_targets t WHERE t.post_id = p.id AND t.social_account_id = ?)'); args.push(Number(q.get('accountId'))); }
  if (q.get('q')) { where.push('(p.title LIKE ? OR p.caption LIKE ?)'); args.push(`%${s(q.get('q'), 100)}%`, `%${s(q.get('q'), 100)}%`); }
  const limit = Math.min(Math.max(parseInt(q.get('limit'), 10) || 300, 1), 500);
  const offset = Math.max(parseInt(q.get('offset'), 10) || 0, 0);
  const internal = ['OWNER', 'ADMIN', 'EDITOR'].includes(role) ? '' : 'AND k.is_internal = 0';
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, u.name AS author_name,
       (SELECT json_group_array(json_object('id', t.id, 'accountId', a.id, 'platform', a.platform, 'accountName', a.account_name, 'publishMode', a.publish_mode,
          'publishStatus', t.publish_status, 'errorMessage', t.error_message, 'platformUrl', t.platform_url))
        FROM social_post_targets t JOIN social_accounts a ON a.id = t.social_account_id WHERE t.post_id = p.id) AS targets,
       (SELECT m.object_key FROM social_media m WHERE m.id = json_extract(p.media, '$[0]') AND m.mime LIKE 'image/%') AS cover,
       (SELECT COUNT(*) FROM social_post_comments k WHERE k.post_id = p.id AND k.parent_comment_id IS NULL AND k.is_resolved = 0 ${internal}) AS open_comments
     FROM social_posts p LEFT JOIN social_users u ON u.id = p.author_id
     WHERE ${where.join(' AND ')} ORDER BY COALESCE(p.scheduled_at, p.updated_at) DESC, p.id DESC LIMIT ? OFFSET ?`,
  ).bind(...args, limit, offset).all();
  return json({
    role,
    items: results.map((p) => ({
      ...toPost({ ...p, media: parse(p.media, []), tags: parse(p.tags, []) }),
      authorName: p.author_name, targets: parse(p.targets, []), coverUrl: p.cover ? `/api/social/media/${p.cover}` : null, openComments: p.open_comments,
    })),
  });
}

async function get(c) {
  const { post, role } = await postFor(c, c.params[0], 'view');
  return reply(c, post.id, role);
}

async function update(c) {
  const { post, role } = await postFor(c, c.params[0], 'edit');
  const input = await body(c);
  if (input.version === undefined) throw new HttpError(422, 'Send the version you edited.');
  await applyEdit(c, post, input, { version: input.version });
  return reply(c, post.id, role);
}

async function remove(c) {
  const { post } = await postFor(c, c.params[0], 'edit');
  if (post.status === 'PUBLISHING') throw new HttpError(409, 'This post is being published right now.');
  if (post.status === 'PUBLISHED') await need(c, post.workspace_id, 'manage');
  const { meta } = await c.env.DB.prepare(`DELETE FROM social_posts WHERE id = ? AND status <> 'PUBLISHING'`).bind(post.id).run();
  if (!meta.changes) throw new HttpError(409, 'This post is being published right now.');
  return new Response(null, { status: 204 });
}

async function duplicate(c) {
  const { post, role } = await postFor(c, c.params[0], 'edit');
  const targets = await loadTargets(c.env, post.id);
  const { id } = await c.env.DB.prepare(
    `INSERT INTO social_posts (workspace_id, author_id, title, caption, media, tags, category) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(post.workspace_id, c.user.id, s(`${titleOf(post)} (copy)`, 200), post.caption, JSON.stringify(post.media), JSON.stringify(post.tags), post.category).first();
  await c.env.DB.batch([
    ...targets.filter((t) => t.account_status !== 'disconnected').map((t) => saveTarget(c.env, id, { accountId: t.social_account_id, customCaption: t.custom_caption, media: t.media })),
    addRevision(c.env, id, c.user, snapshotOf({ ...post, scheduled_at: null }, targets), `Copied from post ${post.id}`),
  ]);
  return reply(c, id, role, 201);
}

// ---------------------------------------------------------------- workflow

/**
 * Moves a post through the workflow. `actor` is a user, or a guest with a client link.
 * Approvals must name the version that was looked at, so nobody approves an unseen edit.
 */
export async function moveStatus(env, post, to, { actor, version, note = '' }) {
  if ((to === 'APPROVED' || to === 'CHANGES_REQUESTED') && post.status === 'IN_REVIEW' && Number(version) !== post.version) throw new HttpError(409, CONFLICT);
  if (to === 'IN_REVIEW' && !post.caption.trim() && !post.media.length) throw new HttpError(422, 'Add a caption or media first.');
  // Unscheduling keeps the approval; anything else that leaves APPROVED drops it.
  const approval = to === 'APPROVED' && post.status !== 'SCHEDULED' ? [actor.id ?? null, actor.name, iso()]
    : to === 'APPROVED' ? [post.approved_by_id, post.approved_by_name, post.approved_at] : [null, '', null];
  const { meta } = await env.DB.prepare(
    `UPDATE social_posts SET status = ?, approved_by_id = ?, approved_by_name = ?, approved_at = ?, updated_at = ${NOW} WHERE id = ? AND status = ? AND version = ?`,
  ).bind(to, ...approval, post.id, post.status, post.version).run();
  if (!meta.changes) throw new HttpError(409, CONFLICT);

  const targets = await loadTargets(env, post.id);
  await addRevision(env, post.id, actor, snapshotOf(post, targets), `Status: ${post.status} → ${to}`).run();
  if (note) {
    await env.DB.prepare('INSERT INTO social_post_comments (post_id, author_id, author_name, body) VALUES (?, ?, ?, ?)')
      .bind(post.id, actor.id ?? null, actor.name, note).run();
  }
  const base = { workspaceId: post.workspace_id, postId: post.id, actorId: actor.id ?? null };
  const title = titleOf(post);
  if (to === 'IN_REVIEW') await notify(env, { ...base, type: 'REVIEW_REQUESTED', to: 'approve', message: `${actor.name} sent "${title}" for review.` });
  if (to === 'CHANGES_REQUESTED') await notify(env, { ...base, type: 'CHANGES_REQUESTED', to: 'edit', message: `${actor.name} asked for changes to "${title}"${note ? `: ${note}` : '.'}` });
  if (to === 'APPROVED' && post.status === 'IN_REVIEW') await notify(env, { ...base, type: 'APPROVED', to: 'edit', message: `${actor.name} approved "${title}".` });
}

/** Body: { to, version, note } */
async function changeStatus(c) {
  const { post } = await postFor(c, c.params[0], 'view');
  const input = await body(c);
  if (!STATUSES.includes(input.to)) throw new HttpError(422, 'Unknown status.');
  const permission = MOVES[post.status]?.[input.to];
  if (!permission) throw new HttpError(409, `A post can't go from ${post.status} to ${input.to}.`);
  const role = await need(c, post.workspace_id, permission);
  await moveStatus(c.env, post, input.to, { actor: c.user, version: input.version, note: s(input.note, 3000) });
  return reply(c, post.id, role);
}

/** Body: { scheduledAt } or { nextSlot: true } or { now: true }. Approved posts only. */
async function schedule(c) {
  const { env } = c;
  const { post, role } = await postFor(c, c.params[0], 'edit');
  const input = await body(c);
  if (!['APPROVED', 'SCHEDULED'].includes(post.status)) throw new HttpError(409, 'Only an approved post can be scheduled.');
  const targets = await loadTargets(env, post.id);
  if (!targets.some((t) => t.publish_status !== 'PUBLISHED')) throw new HttpError(422, 'Choose at least one channel.');
  const issues = await problems(env, post, targets);
  if (issues.length) {
    throw new HttpError(422, 'Fix these problems before scheduling.', Object.fromEntries(issues.map((p) => [`${p.platform} ${p.accountName}`, p.errors.join(' ')])));
  }
  let at;
  if (input.now) at = iso();
  else if (input.nextSlot) {
    at = await nextFreeSlot(env, targets.map((t) => t.social_account_id), post.id);
    if (!at) throw new HttpError(422, 'No free posting slot. Add weekly slots on the Channels page.');
  } else {
    at = isoTime(input.scheduledAt);
    if (at < iso(Date.now() - 60_000)) throw new HttpError(422, 'Pick a time in the future.');
  }
  const { meta } = await env.DB.prepare(
    `UPDATE social_posts SET status = 'SCHEDULED', scheduled_at = ?, version = version + 1, updated_at = ${NOW} WHERE id = ? AND status = ? AND version = ?`,
  ).bind(at, post.id, post.status, post.version).run();
  if (!meta.changes) throw new HttpError(409, CONFLICT);
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE social_post_targets SET publish_status = 'PENDING', attempts = 0, next_attempt_at = NULL, error_message = '' WHERE post_id = ? AND publish_status <> 'PUBLISHED'`,
    ).bind(post.id),
    addRevision(env, post.id, c.user, snapshotOf({ ...post, scheduled_at: at }, targets), input.now ? 'Published now' : `Scheduled for ${at}`),
  ]);
  if (input.now) c.ctx.waitUntil(runDue(env));
  return reply(c, post.id, role);
}

// ---------------------------------------------------------------- history

async function revisions(c) {
  const { post } = await postFor(c, c.params[0], 'view');
  const { results } = await c.env.DB.prepare('SELECT * FROM social_post_revisions WHERE post_id = ? ORDER BY id DESC LIMIT 200').bind(post.id).all();
  return json({ items: results.map((r) => ({ id: r.id, editorName: r.editor_name, changeSummary: r.change_summary, snapshot: parse(r.snapshot_json, {}), createdAt: r.created_at })) });
}

/** Puts back the content of an earlier version, as a new edit. Never changes the schedule time. */
async function restore(c) {
  const row = await c.env.DB.prepare('SELECT * FROM social_post_revisions WHERE id = ?').bind(c.params[0]).first();
  if (!row) throw new HttpError(404, 'Not found.');
  const { post, role } = await postFor(c, row.post_id, 'edit');
  const snap = parse(row.snapshot_json, {});
  // Leave out files and channels that were deleted since.
  const [files, accounts] = await Promise.all([
    c.env.DB.prepare('SELECT id FROM social_media WHERE workspace_id = ?').bind(post.workspace_id).all(),
    c.env.DB.prepare(`SELECT id FROM social_accounts WHERE workspace_id = ? AND status <> 'disconnected'`).bind(post.workspace_id).all(),
  ]);
  const [hasFile, hasAccount] = [files, accounts].map((r) => { const ids = new Set(r.results.map((x) => x.id)); return (id) => ids.has(id); });
  await applyEdit(c, post, {
    title: snap.title, caption: snap.caption, tags: snap.tags, category: snap.category, media: snap.media.filter(hasFile),
    targets: snap.targets.filter((t) => hasAccount(t.accountId)).map((t) => ({ ...t, media: t.media && t.media.filter(hasFile) })),
  }, { label: `Restored the version from ${row.created_at.slice(0, 16).replace('T', ' ')} UTC:` });
  return reply(c, post.id, role);
}

export const postRoutes = [
  ['GET', /^\/workspaces\/(\d+)\/posts$/, list],
  ['POST', /^\/workspaces\/(\d+)\/posts$/, create],
  ['GET', /^\/posts\/(\d+)$/, get],
  ['PATCH', /^\/posts\/(\d+)$/, update],
  ['DELETE', /^\/posts\/(\d+)$/, remove],
  ['POST', /^\/posts\/(\d+)\/duplicate$/, duplicate],
  ['POST', /^\/posts\/(\d+)\/status$/, changeStatus],
  ['POST', /^\/posts\/(\d+)\/schedule$/, schedule],
  ['GET', /^\/posts\/(\d+)\/revisions$/, revisions],
  ['POST', /^\/revisions\/(\d+)\/restore$/, restore],
];
