/** Workspaces, team members and saved snippets (caption templates, hashtag groups). */
import { HttpError, json } from '../http.js';
import { adminPath, hasSession, sha256 } from '../admin.js';
import { adapters } from './adapters/index.js';
import { ROLES, need, newKey } from './auth.js';
import { members } from './notify.js';
import { maxUploadMB } from './storage.js';
import { body, s } from './util.js';

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{1,29}$/;

function ownerOnly(c) {
  if (!c.user.is_owner) throw new HttpError(403, 'Only the owner can do this.');
}

/** Everything the page needs to start. */
async function me(c) {
  const { env, user } = c;
  const { results } = user.is_owner
    ? await env.DB.prepare(`SELECT w.*, 'OWNER' AS role FROM social_workspaces w ORDER BY w.name`).all()
    : await env.DB.prepare('SELECT w.*, m.role FROM social_workspaces w JOIN social_members m ON m.workspace_id = w.id WHERE m.user_id = ? ORDER BY w.name').bind(user.id).all();
  return json({
    user: { id: user.id, name: user.name, handle: user.handle, isOwner: !!user.is_owner },
    maxUploadMB: maxUploadMB(env),
    adminUrl: user.is_owner && (await hasSession(c.request, env)) ? adminPath(env) : null,
    workspaces: results.map((w) => ({ id: w.id, name: w.name, client: w.client, role: w.role })),
    platforms: Object.values(adapters).filter((a) => a.id !== 'mock' || a.configured(env)).map((a) => ({
      id: a.id, label: a.label, configured: a.configured(env), oauth: !!a.authorizeUrl, captionMax: a.rules.captionMax,
    })),
  });
}

async function createWorkspace(c) {
  ownerOnly(c);
  const input = await body(c);
  const name = s(input.name, 120);
  if (!name) throw new HttpError(422, 'Enter a workspace name.');
  const w = await c.env.DB.prepare('INSERT INTO social_workspaces (name, client) VALUES (?, ?) RETURNING *').bind(name, s(input.client, 200)).first();
  return json({ id: w.id, name: w.name, client: w.client, role: 'OWNER' }, 201);
}

async function updateWorkspace(c) {
  await need(c, c.params[0], 'manage');
  const input = await body(c);
  const name = s(input.name, 120);
  if (!name) throw new HttpError(422, 'Enter a workspace name.');
  const w = await c.env.DB.prepare('UPDATE social_workspaces SET name = ?, client = ? WHERE id = ? RETURNING *').bind(name, s(input.client, 200), c.params[0]).first();
  return json({ id: w.id, name: w.name, client: w.client });
}

/** Deletes a workspace that has no posts and no files, so nothing is lost by accident. */
async function removeWorkspace(c) {
  ownerOnly(c);
  await need(c, c.params[0], 'manage');
  const used = await c.env.DB.prepare('SELECT EXISTS (SELECT 1 FROM social_posts WHERE workspace_id = ?1) OR EXISTS (SELECT 1 FROM social_media WHERE workspace_id = ?1) AS yes').bind(c.params[0]).first();
  if (used.yes) throw new HttpError(409, 'Delete this workspace\'s posts and media first.');
  await c.env.DB.prepare('DELETE FROM social_workspaces WHERE id = ?').bind(c.params[0]).run();
  return new Response(null, { status: 204 });
}

// ---------------------------------------------------------------- members

async function listMembers(c) {
  const role = await need(c, c.params[0], 'view');
  const manage = ['OWNER', 'ADMIN'].includes(role);
  return json({ items: (await members(c.env, c.params[0])).map((m) => ({ id: m.id, name: m.name, handle: m.handle, role: m.role, isOwner: m.id === 1, ...(manage && { email: m.email }) })) });
}

function cleanRole(c, role, callerRole) {
  if (!ROLES.includes(role)) throw new HttpError(422, `role must be one of: ${ROLES.join(', ')}.`);
  if (role === 'OWNER' && callerRole !== 'OWNER') throw new HttpError(403, 'Only an owner can make someone an owner.');
  return role;
}

/**
 * Body: { handle, role, name, email }. An unknown handle creates the person and returns their
 * sign-in key, shown once.
 */
async function addMember(c) {
  const ws = c.params[0];
  const callerRole = await need(c, ws, 'manage');
  const input = await body(c);
  const role = cleanRole(c, input.role, callerRole);
  const handle = s(input.handle, 40).replace(/^@/, '').toLowerCase();
  if (!HANDLE_RE.test(handle)) throw new HttpError(422, 'The @name needs 2-30 letters, numbers, - or _.');
  let user = await c.env.DB.prepare('SELECT * FROM social_users WHERE handle = ?').bind(handle).first();
  let key;
  if (!user) {
    const name = s(input.name, 100);
    if (!name) throw new HttpError(422, 'Enter the person\'s name.');
    key = newKey();
    user = await c.env.DB.prepare('INSERT INTO social_users (name, handle, email, key_hash) VALUES (?, ?, ?, ?) RETURNING *').bind(name, handle, s(input.email, 254), await sha256(key)).first();
  } else if (user.is_owner) throw new HttpError(409, 'The owner is already in every workspace.');
  const { meta } = await c.env.DB.prepare('INSERT INTO social_members (workspace_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(ws, user.id, role).run();
  if (!meta.changes) throw new HttpError(409, `@${handle} is already in this workspace.`);
  return json({ id: user.id, name: user.name, handle: user.handle, role, ...(key && { key }) }, 201);
}

async function memberFor(c) {
  const [ws, userId] = c.params;
  const callerRole = await need(c, ws, 'manage');
  const m = await c.env.DB.prepare('SELECT * FROM social_members WHERE workspace_id = ? AND user_id = ?').bind(ws, userId).first();
  if (!m) throw new HttpError(404, 'Not found.');
  if (m.role === 'OWNER' && callerRole !== 'OWNER') throw new HttpError(403, 'Only an owner can change an owner.');
  return { ws, userId, callerRole };
}

async function updateMember(c) {
  const { ws, userId, callerRole } = await memberFor(c);
  const role = cleanRole(c, (await body(c)).role, callerRole);
  await c.env.DB.prepare('UPDATE social_members SET role = ? WHERE workspace_id = ? AND user_id = ?').bind(role, ws, userId).run();
  return json({ id: userId, role });
}

async function removeMember(c) {
  const { ws, userId } = await memberFor(c);
  await c.env.DB.prepare('DELETE FROM social_members WHERE workspace_id = ? AND user_id = ?').bind(ws, userId).run();
  return new Response(null, { status: 204 });
}

/** New sign-in key; the old key and its sessions stop working. People can be in several workspaces, so owner only. */
async function resetKey(c) {
  ownerOnly(c);
  const key = newKey();
  const { meta } = await c.env.DB.prepare('UPDATE social_users SET key_hash = ? WHERE id = ?').bind(await sha256(key), c.params[0]).run();
  if (!meta.changes) throw new HttpError(404, 'Not found.');
  return json({ key });
}

// ---------------------------------------------------------------- snippets

const KINDS = ['caption', 'hashtags'];
async function listSnippets(c) {
  await need(c, c.params[0], 'edit');
  const { results } = await c.env.DB.prepare('SELECT id, kind, name, content FROM social_snippets WHERE workspace_id = ? ORDER BY kind, name COLLATE NOCASE').bind(c.params[0]).all();
  return json({ items: results });
}
function cleanSnippet(input) {
  if (!KINDS.includes(input.kind)) throw new HttpError(422, 'kind must be caption or hashtags.');
  const name = s(input.name, 120);
  let content = s(input.content, 5000);
  if (input.kind === 'hashtags') content = [...new Set(content.split(/[\s,]+/).filter(Boolean).map((t) => `#${t.replace(/^#+/, '')}`))].filter((t) => t.length > 1).join(' ');
  if (!name || !content) throw new HttpError(422, 'Enter a name and the text.');
  return [input.kind, name, content];
}
async function createSnippet(c) {
  await need(c, c.params[0], 'edit');
  const row = await c.env.DB.prepare('INSERT INTO social_snippets (workspace_id, kind, name, content) VALUES (?, ?, ?, ?) RETURNING id, kind, name, content')
    .bind(c.params[0], ...cleanSnippet(await body(c))).first();
  return json(row, 201);
}
async function snippetFor(c) {
  const row = await c.env.DB.prepare('SELECT * FROM social_snippets WHERE id = ?').bind(c.params[0]).first();
  if (!row) throw new HttpError(404, 'Not found.');
  await need(c, row.workspace_id, 'edit');
  return row;
}
async function updateSnippet(c) {
  const old = await snippetFor(c);
  const row = await c.env.DB.prepare('UPDATE social_snippets SET kind = ?, name = ?, content = ? WHERE id = ? RETURNING id, kind, name, content')
    .bind(...cleanSnippet({ ...old, ...(await body(c)) }), old.id).first();
  return json(row);
}
async function removeSnippet(c) {
  const row = await snippetFor(c);
  await c.env.DB.prepare('DELETE FROM social_snippets WHERE id = ?').bind(row.id).run();
  return new Response(null, { status: 204 });
}

export const teamRoutes = [
  ['GET', /^\/me$/, me],
  ['POST', /^\/workspaces$/, createWorkspace],
  ['PATCH', /^\/workspaces\/(\d+)$/, updateWorkspace],
  ['DELETE', /^\/workspaces\/(\d+)$/, removeWorkspace],
  ['GET', /^\/workspaces\/(\d+)\/members$/, listMembers],
  ['POST', /^\/workspaces\/(\d+)\/members$/, addMember],
  ['PATCH', /^\/workspaces\/(\d+)\/members\/(\d+)$/, updateMember],
  ['DELETE', /^\/workspaces\/(\d+)\/members\/(\d+)$/, removeMember],
  ['POST', /^\/users\/(\d+)\/reset-key$/, resetKey],
  ['GET', /^\/workspaces\/(\d+)\/snippets$/, listSnippets],
  ['POST', /^\/workspaces\/(\d+)\/snippets$/, createSnippet],
  ['PATCH', /^\/snippets\/(\d+)$/, updateSnippet],
  ['DELETE', /^\/snippets\/(\d+)$/, removeSnippet],
];
