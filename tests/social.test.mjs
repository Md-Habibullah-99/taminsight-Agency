/** Full flow against a real local Worker (D1, KV, Queue and Cron emulated by wrangler). Run: npm test
 *  WRANGLER_CONFIG=<file> tests another configuration, e.g. one with an R2 bucket. */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
const dir = mkdtempSync(join(tmpdir(), 'social-test-'));
const PORT = 20000 + Math.floor(Math.random() * 9000);
const config = ['--config', process.env.WRANGLER_CONFIG || 'wrangler.toml'];
const ORIGIN = `http://localhost:${PORT}`;
const API = `${ORIGIN}/api/social`;
let dev;
let log = '';

const vars = { ADMIN_PASSWORD: 'pw', ADMIN_PATH: '/api/desk-test', ADMIN_TOKEN: 'owner-token', IP_SALT: 'x', SOCIAL_TOKEN_KEY: 'k'.repeat(40), SOCIAL_MOCK: 'true', SOCIAL_PUBLIC_URL: ORIGIN, SOCIAL_RETRY_BASE_SECONDS: '1', LINKEDIN_CLIENT_ID: 'li', LINKEDIN_CLIENT_SECRET: 'secret' };
const sql = (q) => JSON.parse(execFileSync('node', [wrangler, 'd1', 'execute', 'taminsight-db', '--local', '--persist-to', dir, '--json', '--command', q, ...config], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

before(async () => {
  writeFileSync(join(dir, 'vars'), Object.entries(vars).map(([k, v]) => `${k}="${v}"`).join('\n'));
  execFileSync('node', [wrangler, 'd1', 'migrations', 'apply', 'taminsight-db', '--local', '--persist-to', dir, ...config], { cwd: root, stdio: 'ignore' });
  dev = spawn('node', [wrangler, 'dev', '--port', String(PORT), '--persist-to', dir, '--env-file', join(dir, 'vars'), ...config], { cwd: root });
  dev.stdout.on('data', (d) => { log += d; });
  dev.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${ORIGIN}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => { setTimeout(r, 250); });
  }
  throw new Error(`wrangler dev did not start:\n${log}`);
});
after(() => { dev?.kill(); rmSync(dir, { recursive: true, force: true }); });

/** call(key)(method, path, body) → { status, data } */
const as = (key) => async (method, path, body, extra = {}) => {
  const res = await fetch(API + path, { method, headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && !extra.raw && { 'content-type': 'application/json' }), ...extra.headers }, body: extra.raw ?? (body && JSON.stringify(body)) });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, data, headers: res.headers };
};
const ok = async (promise, status = 200) => { const r = await promise; assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; };
const owner = as('owner-token');
const guest = as(null);
const cron = (c = '* * * * *') => fetch(`${ORIGIN}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(c)}`).then((r) => assert.ok(r.ok));
async function until(fn, { tick = false, ms = 25000 } = {}) {
  const end = Date.now() + ms;
  for (;;) {
    if (tick) await cron();
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('Timed out waiting');
    await new Promise((r) => { setTimeout(r, 400); });
  }
}

function png(width, height, pad = 40) {
  const b = Buffer.alloc(33 + pad);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b);
  b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20);
  return b;
}
const box = (type, ...parts) => { const body = Buffer.concat(parts); const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8); h.write(type, 4); return Buffer.concat([h, body]); };
function mp4(width, height, seconds) {
  const mvhd = Buffer.alloc(100); mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(seconds * 1000, 16);
  const tkhd = Buffer.alloc(84); tkhd.writeInt32BE(0x10000, 40); tkhd.writeUInt32BE(width * 65536, 76); tkhd.writeUInt32BE(height * 65536, 80);
  return Buffer.concat([box('ftyp', Buffer.from('isom0000isom')), box('mdat', Buffer.alloc(700_000)), box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd)))]);
}

const S = {};
const post = (body = {}, who = owner) => ok(who('POST', `/workspaces/${S.ws}/posts`, { targets: [{ accountId: S.mock }], ...body }), 201);
const status = (p, to, who = owner, more = {}) => who('POST', `/posts/${p.id}/status`, { to, version: p.version, ...more });
async function approved(body) { const p = await post(body); await ok(status(p, 'IN_REVIEW')); return ok(status(p, 'APPROVED')); }

test('pages: sign-in required, admin panel links to Social', async () => {
  const page = await fetch(API);
  assert.match(await page.text(), /sign-in key/);
  const login = await fetch(`${ORIGIN}/api/desk-test/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: 'pw' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(await (await fetch(API, { headers: { cookie } })).text(), /TAMINSIGHT · SOCIAL/);
  assert.match(await (await fetch(`${ORIGIN}/api/desk-test`, { headers: { cookie } })).text(), /href="\/api\/social"/);
  const me = await (await fetch(`${API}/me`, { headers: { cookie } })).json();
  assert.equal(me.adminUrl, '/api/desk-test');
  const cross = await fetch(`${API}/workspaces`, { method: 'POST', headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"name":"x"}' });
  assert.equal(cross.status, 403);
  await ok(guest('GET', '/me'), 401);
});

test('workspace, team and roles', async () => {
  S.ws = (await ok(owner('POST', '/workspaces', { name: 'Client A' }), 201)).id;
  S.other = (await ok(owner('POST', '/workspaces', { name: 'Client B' }), 201)).id;
  const add = async (handle, role) => as((await ok(owner('POST', `/workspaces/${S.ws}/members`, { name: handle, handle, role }), 201)).key);
  [S.admin, S.editor, S.client, S.viewer] = [await add('adil', 'ADMIN'), await add('esha', 'EDITOR'), await add('karim', 'REVIEWER'), await add('vera', 'VIEWER')];
  assert.equal((await ok(S.editor('GET', '/me'))).workspaces.length, 1);
  await ok(S.editor('GET', `/workspaces/${S.other}/posts`), 404); // isolation
  await ok(S.editor('POST', `/workspaces/${S.ws}/accounts`, { platform: 'mock', accountName: 'x' }), 403);
  await ok(S.admin('POST', `/workspaces/${S.ws}/members`, { name: 'Z', handle: 'zed', role: 'OWNER' }), 403);
  await ok(S.admin('POST', '/users/3/reset-key'), 403);
  // Team keys open nothing else in the backend.
  const invoices = await fetch(`${ORIGIN}/api/admin/invoices`, { headers: { authorization: 'Bearer tsk_nope' } });
  assert.equal(invoices.status, 401);
  S.mock = (await ok(owner('POST', `/workspaces/${S.ws}/accounts`, { platform: 'mock', accountName: 'Test' }), 201)).id;
  const [row] = sql(`SELECT access_token_enc FROM social_accounts WHERE id = ${S.mock}`);
  assert.match(row.access_token_enc, /^v1\./); // encrypted at rest
});

test('team sign-in: cookie works, wrong keys lock out, reset signs out', async () => {
  const m = await ok(owner('POST', `/workspaces/${S.ws}/members`, { name: 'Lina', handle: 'lina', role: 'EDITOR' }), 201);
  const login = (key) => fetch(`${API}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ key }) });
  const res = await login(m.key);
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const me = () => fetch(`${API}/me`, { headers: { cookie } });
  assert.equal((await me()).status, 200);
  const invoices = await fetch(`${ORIGIN}/api/admin/invoices`, { headers: { cookie } });
  assert.equal(invoices.status, 401); // the team cookie is not an admin session
  await ok(owner('POST', `/users/${m.id}/reset-key`));
  assert.equal((await me()).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await login('tsk_wrong')).status, 401);
  assert.equal((await login('tsk_wrong')).status, 429);
});

test('workflow: only allowed moves, approval needs the current version', async () => {
  const p = await post({ caption: 'Hello' }, S.editor);
  await ok(status(p, 'APPROVED', S.editor), 409);
  await ok(owner('POST', `/posts/${p.id}/schedule`, { now: true }), 409);
  await ok(status(p, 'IN_REVIEW', S.editor));
  await ok(status(p, 'APPROVED', S.editor), 403);
  await ok(status(p, 'APPROVED', S.viewer), 403);
  await ok(status(p, 'CHANGES_REQUESTED', S.client, { note: 'Shorter please' }));
  const edited = await ok(S.editor('PATCH', `/posts/${p.id}`, { version: p.version, caption: 'Hi' }));
  await ok(S.editor('PATCH', `/posts/${p.id}`, { version: p.version, caption: 'stale' }), 409);
  await ok(status(edited, 'IN_REVIEW', S.editor));
  await ok(status(p, 'APPROVED', S.client), 409); // looked at the old version
  const done = await ok(status(edited, 'APPROVED', S.client));
  assert.equal(done.approvedBy, 'karim');
  const again = await ok(S.editor('PATCH', `/posts/${p.id}`, { version: done.version, caption: 'Sneaky change' }));
  assert.equal(again.status, 'IN_REVIEW');
  assert.equal(again.approvedBy, null);
  await ok(owner('PATCH', `/posts/${p.id}`, { caption: 'x', version: again.version, status: 'PUBLISHED' }));
  assert.equal((await ok(owner('GET', `/posts/${p.id}`))).status, 'IN_REVIEW');
});

test('comments: threads, mentions, internal notes stay hidden from clients', async () => {
  const p = await post({ caption: 'Comment on me' });
  const secret = await ok(S.editor('POST', `/posts/${p.id}/comments`, { body: 'Client is picky @karim @adil', isInternal: true }), 201);
  await ok(S.editor('POST', `/posts/${p.id}/comments`, { body: 'reply', parentId: secret.id }), 201);
  const open = await ok(S.editor('POST', `/posts/${p.id}/comments`, { body: 'What do you think @karim?' }), 201);
  assert.equal((await ok(S.editor('GET', `/posts/${p.id}/comments`))).items.length, 3);
  const seen = (await ok(S.client('GET', `/posts/${p.id}/comments`))).items;
  assert.deepEqual(seen.map((c) => c.id), [open.id]);
  await ok(S.client('PATCH', `/comments/${secret.id}`, { isResolved: true }), 404);
  await ok(S.client('POST', `/posts/${p.id}/comments`, { body: 'x', parentId: secret.id }), 422);
  assert.equal((await ok(S.client('POST', `/posts/${p.id}/comments`, { body: 'mine', isInternal: true }), 201)).isInternal, false);
  await ok(S.viewer('POST', `/posts/${p.id}/comments`, { body: 'x' }), 403);
  assert.equal((await ok(S.editor('PATCH', `/comments/${open.id}`, { isResolved: true }))).isResolved, true);
  const karim = (await ok(S.client('GET', '/notifications'))).items.filter((n) => n.type === 'MENTION');
  assert.equal(karim.length, 1); // not told about the internal note
  assert.equal((await ok(S.admin('GET', '/notifications'))).items.filter((n) => n.type === 'MENTION').length, 1);
});

test('history: who changed what, and restore', async () => {
  const p = await post({ caption: 'First', title: 'T' }, S.editor);
  const second = await ok(owner('PATCH', `/posts/${p.id}`, { version: p.version, caption: 'Second', targets: [] }));
  const { items } = await ok(owner('GET', `/posts/${p.id}/revisions`));
  assert.equal(items[0].editorName, 'Owner');
  assert.match(items[0].changeSummary, /caption.*channels/);
  const back = await ok(S.editor('POST', `/revisions/${items.at(-1).id}/restore`));
  assert.equal(back.caption, 'First');
  assert.equal(back.targets.length, 1);
  assert.ok(back.version > second.version);
});

test('media: read from the file itself, checked against platform rules', async () => {
  const up = (buf, name = 'a.png') => owner('POST', `/workspaces/${S.ws}/media`, null, { raw: buf, headers: { 'x-file-name': name } });
  const img = await ok(up(png(1080, 1080)), 201);
  assert.deepEqual([img.mime, img.width, img.height], ['image/png', 1080, 1080]);
  const video = await ok(up(mp4(1080, 1920, 90), 'clip.mp4'), 201);
  assert.deepEqual([video.mime, video.width, video.height, video.duration], ['video/mp4', 1080, 1920, 90]);
  await ok(up(Buffer.from('<html><script>alert(1)</script></html>'.repeat(5))), 422);
  const res = await fetch(ORIGIN + video.url, { headers: { range: 'bytes=0-9' } });
  assert.equal(res.status, 206);
  assert.equal((await res.arrayBuffer()).byteLength, 10);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  // A file of several storage parts comes back byte for byte, whole and across a part boundary.
  const big = png(800, 800, 9_000_000);
  for (let i = 33; i < big.length; i++) big[i] = (i * 31 + (i >> 12)) & 255;
  const b = await ok(up(big, 'big.png'), 201);
  assert.equal(b.size, big.length);
  assert.ok(Buffer.from(await (await fetch(ORIGIN + b.url)).arrayBuffer()).equals(big));
  const part = await fetch(ORIGIN + b.url, { headers: { range: 'bytes=4194000-8389000' } });
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(big.subarray(4194000, 8389001)));

  const wide = await ok(up(png(3000, 400), 'wide.png'), 201);
  const p = await approved({ caption: 'x', media: [wide.id] });
  assert.match(p.problems[0].errors[0], /shape 7.50:1 isn't allowed/);
  await ok(owner('POST', `/posts/${p.id}/schedule`, { now: true }), 422);
  const long = await approved({ caption: 'x', media: [video.id] });
  assert.match((await owner('POST', `/posts/${long.id}/schedule`, { now: true })).data.fields['mock Test'], /90 s long/);
  await ok(owner('DELETE', `/media/${wide.id}`), 409);
  await ok(owner('DELETE', `/media/${img.id}`), 204);
  await ok(owner('POST', `/workspaces/${S.other}/posts`, { media: [video.id] }), 422); // other workspace's file
});

test('schedule: UTC, reschedule, slots, then the cron publishes once', async () => {
  const at = new Date(Date.now() + 3 * 86400_000).toISOString();
  const p = await approved({ caption: 'Later' });
  const s = await ok(S.editor('POST', `/posts/${p.id}/schedule`, { scheduledAt: at.replace('Z', '+00:00') }));
  assert.equal(s.status, 'SCHEDULED');
  assert.equal(s.scheduledAt, at);
  await ok(owner('PATCH', `/posts/${p.id}`, { version: s.version, scheduledAt: '2020-01-01T00:00:00Z' }), 422);
  const moved = await ok(owner('PATCH', `/posts/${p.id}`, { version: s.version, scheduledAt: new Date(Date.now() + 1500).toISOString() }));
  assert.equal(moved.status, 'SCHEDULED'); // changing only the time keeps the approval
  const range = `from=${new Date(Date.now() - 3600_000).toISOString()}&to=${new Date(Date.now() + 3600_000).toISOString()}`;
  assert.ok((await ok(owner('GET', `/workspaces/${S.ws}/posts?${range}`))).items.some((x) => x.id === p.id));
  await new Promise((r) => { setTimeout(r, 1600); });
  await Promise.all([cron(), cron(), cron()]); // overlapping runs must not publish twice
  const done = await until(async () => { const x = await ok(owner('GET', `/posts/${p.id}`)); return x.status === 'PUBLISHED' && x; });
  assert.equal(done.targets[0].attempts, 1);
  assert.match(done.targets[0].platformUrl, /^https:\/\/example.com\/mock_/);
  await ok(owner('PATCH', `/posts/${p.id}`, { version: done.version, caption: 'x' }), 409);

  await ok(owner('PUT', `/accounts/${S.mock}/slots`, { slots: [1, 3, 5].map((dayOfWeek) => ({ dayOfWeek, timeUtc: '09:00' })) }));
  const slot = async () => { const q = await approved({ caption: 'Slot' }); return (await ok(owner('POST', `/posts/${q.id}/schedule`, { nextSlot: true }))).scheduledAt; };
  const [a, b] = [await slot(), await slot()];
  for (const x of [a, b]) { assert.ok([1, 3, 5].includes(new Date(x).getUTCDay())); assert.match(x, /T09:00:00.000Z$/); }
  assert.ok(b > a);
});

test('publishing errors: retry temporary ones, stop on permanent ones, notify', async () => {
  const run = async (caption) => { const p = await approved({ caption }); await ok(owner('POST', `/posts/${p.id}/schedule`, { now: true })); return until(async () => { const x = await ok(owner('GET', `/posts/${p.id}`)); return ['PUBLISHED', 'FAILED'].includes(x.status) && x; }, { tick: true }); };
  const [flaky, bad, unclear] = await Promise.all([run('[mock:flaky]'), run('[mock:fail]'), run('[mock:timeout]')]);
  assert.deepEqual([flaky.status, flaky.targets[0].attempts], ['PUBLISHED', 3]);
  assert.deepEqual([bad.status, bad.targets[0].attempts, bad.targets[0].errorMessage], ['FAILED', 1, 'Mock (400): media rejected.']);
  assert.deepEqual([unclear.status, unclear.targets[0].attempts], ['FAILED', 1]);
  assert.ok((await ok(S.editor('GET', '/notifications'))).items.some((n) => n.type === 'PUBLISH_FAILED' && n.postId === bad.id));
  // After fixing the content it needs approval again; then it goes out.
  const fixed = await ok(owner('PATCH', `/posts/${bad.id}`, { version: bad.version, caption: 'Fixed' }));
  assert.equal(fixed.status, 'IN_REVIEW');
  await ok(status(fixed, 'APPROVED'));
  await ok(owner('POST', `/posts/${bad.id}/schedule`, { now: true }));
  await until(async () => (await ok(owner('GET', `/posts/${bad.id}`))).status === 'PUBLISHED');
});

test('one-click and browser channels', async () => {
  const add = async (platform, accountName, publishMode, code = 201) => (await ok(owner('POST', `/workspaces/${S.ws}/accounts`, { platform, accountName, publishMode }), code)).id;
  const [fb, x] = [await add('facebook', 'My page', 'manual'), await add('x', '@me', 'browser')];
  await add('linkedin', 'Me', 'browser', 422);
  const p = await approved({ caption: 'By hand & quick', targets: [{ accountId: fb }, { accountId: x, customCaption: 'For X' }, { accountId: S.mock }] });
  await ok(owner('POST', `/posts/${p.id}/schedule`, { now: true }));
  const w = await until(async () => { const q = await ok(owner('GET', `/posts/${p.id}`)); return q.targets.filter((t) => t.publishStatus === 'AWAITING_MANUAL').length === 2 && q.targets[2].publishStatus === 'PUBLISHED' && q; });
  assert.equal(w.status, 'PUBLISHING');
  await ok(S.client('GET', `/targets/${w.targets[0].id}/manual`), 403);
  await ok(owner('POST', `/targets/${w.targets[0].id}/manual`, { url: 'javascript:alert(1)' }), 422);
  await ok(S.editor('POST', `/targets/${w.targets[0].id}/manual`, { url: 'https://facebook.com/1' }));
  const { job } = await ok(S.editor('POST', '/browser/claim', { platform: 'x' }));
  assert.deepEqual([job.caption, job.accountName], ['For X', '@me']);
  assert.equal((await ok(owner('POST', '/browser/claim', { platform: 'x' }))).job, null); // claimed once
  await ok(S.editor('POST', `/targets/${job.targetId}/browser-result`, { url: 'https://x.com/me/status/1' }));
  assert.equal((await ok(owner('GET', `/posts/${p.id}`))).status, 'PUBLISHED');
});

test('client link: review and approve without an account', async () => {
  const p = await post({ caption: 'For the client', title: 'Launch' });
  await ok(S.editor('POST', `/posts/${p.id}/comments`, { body: 'internal!', isInternal: true }), 201);
  await ok(status(p, 'IN_REVIEW'));
  const link = await ok(S.editor('POST', `/posts/${p.id}/review-links`, { label: 'Mr. Rahman', days: 7 }), 201);
  const path = new URL(link.url).pathname.replace('/api/social', '');
  assert.match((await guest('GET', path)).data, /Post review/);
  const seen = await ok(guest('GET', `${path}/data`));
  assert.equal(seen.comments.length, 0);
  await ok(guest('POST', `${path}/comments`, { body: 'Looks good' }), 201);
  await ok(guest('POST', `${path}/decision`, { decision: 'approve', version: seen.version - 1 }), 409);
  await ok(guest('POST', `${path}/decision`, { decision: 'approve', version: seen.version }));
  assert.equal((await ok(owner('GET', `/posts/${p.id}`))).approvedBy, 'Mr. Rahman (client)');
  await ok(S.editor('DELETE', `/review-links/${link.id}`), 204);
  await ok(guest('GET', `${path}/data`), 404);
  await ok(guest('GET', `/posts/${p.id}`), 401);
});

test('OAuth: state is single-use and tied to the browser that started it', async () => {
  const r = await owner('POST', `/workspaces/${S.ws}/connect/linkedin`);
  const url = new URL(r.data.url);
  assert.equal(url.searchParams.get('redirect_uri'), `${API}/oauth/linkedin/callback`);
  const state = url.searchParams.get('state');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const back = (h) => fetch(`${API}/oauth/linkedin/callback?error=access_denied&state=${state}`, { headers: h }).then((x) => x.text());
  assert.match(await back({}), /another browser/);
  assert.match(await back({ cookie }), /did not give access/);
  assert.match(await back({ cookie }), /has expired/);
  await ok(owner('POST', `/workspaces/${S.ws}/connect/facebook`), 422); // no keys on the server
});

test('templates, analytics and the hourly job', async () => {
  const h = await ok(S.editor('POST', `/workspaces/${S.ws}/snippets`, { kind: 'hashtags', name: 'Brand', content: 'design, #branding design' }), 201);
  assert.equal(h.content, '#design #branding');
  await ok(S.client('GET', `/workspaces/${S.ws}/snippets`), 403);
  await cron('17 * * * *');
  const { totals } = await ok(S.viewer('GET', `/workspaces/${S.ws}/analytics`));
  assert.ok(totals.published >= 4 && totals.impressions > 0);
});

test('tokens: refreshed before publishing; a rejected token asks for a reconnect', async () => {
  const [before] = sql(`SELECT access_token_enc AS t FROM social_accounts WHERE id = ${S.mock}`);
  const p = await approved({ caption: '[mock:auth]' });
  await ok(owner('POST', `/posts/${p.id}/schedule`, { now: true }));
  await until(async () => (await ok(owner('GET', `/posts/${p.id}`))).status === 'FAILED');
  const [now] = sql(`SELECT access_token_enc AS t, status FROM social_accounts WHERE id = ${S.mock}`);
  assert.notEqual(now.t, before.t);
  assert.equal(now.status, 'reauth');
  assert.ok((await ok(S.admin('GET', '/notifications'))).items.some((n) => n.type === 'ACCOUNT_REAUTH'));
});
