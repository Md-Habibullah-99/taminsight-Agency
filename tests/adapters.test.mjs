/** Checks the requests each platform adapter sends, with a fake fetch(). No network, no API keys. */
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { adapters } from '../worker/social/adapters/index.js';
import { escapeCommentary } from '../worker/social/adapters/linkedin.js';
import { xLength } from '../worker/social/adapters/x.js';
import { upcomingSlots } from '../worker/social/slots.js';
import { decryptToken, encryptToken } from '../worker/social/crypto.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
/** Answers requests in order; each step is [url pattern, body, headers, status]. */
function fake(...steps) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const step = steps[calls.length];
    calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : init.body });
    assert.ok(step, `Unexpected request ${url}`);
    assert.match(String(url), step[0]);
    if (step[1] instanceof Error) throw step[1];
    return new Response(step[1] == null ? null : JSON.stringify(step[1]), { status: step[3] || 200, headers: step[2] });
  };
  return calls;
}
const env = {
  LINKEDIN_CLIENT_ID: 'i', LINKEDIN_CLIENT_SECRET: 's', X_CLIENT_ID: 'i', X_CLIENT_SECRET: 's', META_APP_ID: 'i', META_APP_SECRET: 's',
  SOCIAL_MEDIA: { get: async (_k, o) => ({ arrayBuffer: async () => new ArrayBuffer(o.range.length) }) },
};
const img = (n = 1, mime = 'image/jpeg') => ({ id: n, mime, size: 5, width: 1080, height: 1080, duration: null, file_name: `${n}.jpg`, object_key: `k${n}`, url: `https://site/m/${n}` });
const mp4 = { ...img(9, 'video/mp4'), duration: 20 };
const run = (id, media, account = { external_id: 'ACC', profile_url: 'https://x.com/me' }, caption = 'Hi (there)') => adapters[id].publishPost({ env, account, token: 'TOK', caption, media });

test('every adapter has the full interface', () => {
  for (const a of Object.values(adapters)) for (const f of ['validateMedia', 'publishPost', 'refreshToken', 'fetchAnalytics', 'configured', 'manualUrl']) assert.equal(typeof a[f], 'function', `${a.id}.${f}`);
  assert.equal(adapters.x.configured(env), false); // paid API stays off by default
  assert.equal(adapters.x.configured({ ...env, X_API_ENABLED: 'true' }), true);
});

test('LinkedIn: uploads images, then posts', async () => {
  const calls = fake([/images\?action=initializeUpload/, { value: { uploadUrl: 'https://up/1', image: 'urn:li:image:1' } }], [/up\/1/, null, {}, 201], [/rest\/posts$/, null, { 'x-restli-id': 'urn:li:share:7' }, 201]);
  const r = await run('linkedin', [img()], { external_id: 'urn:li:person:1' });
  assert.equal(r.url, 'https://www.linkedin.com/feed/update/urn:li:share:7/');
  assert.equal(calls[1].method, 'PUT');
  assert.equal(calls[2].headers['LinkedIn-Version'], '202611');
  assert.equal(calls[2].body.commentary, 'Hi \\(there\\)');
  assert.deepEqual(calls[2].body.content, { media: { id: 'urn:li:image:1' } });
  assert.equal(escapeCommentary('#tag a_b @x'), '#tag a\\_b \\@x');
});

test('X: chunked upload, then the post; refresh failures ask for a reconnect', async () => {
  const calls = fake([/upload\/initialize/, { data: { id: '55' } }], [/upload\/55\/append/, {}], [/upload\/55\/finalize/, { data: { id: '55' } }], [/\/2\/tweets$/, { data: { id: '99' } }, {}, 201]);
  assert.deepEqual(await run('x', [img()]), { id: '99', url: 'https://x.com/me/status/99' });
  assert.deepEqual(calls[3].body, { text: 'Hi (there)', media: { media_ids: ['55'] } });
  fake([/oauth2\/token/, { error: 'invalid_grant' }, {}, 400]);
  await assert.rejects(adapters.x.refreshToken({ env, refreshToken: 'old' }), { kind: 'auth' });
});

test('Facebook: one photo, several photos, video', async () => {
  let calls = fake([/ACC\/photos$/, { id: '1', post_id: 'ACC_1' }]);
  assert.equal((await run('facebook', [img()])).id, 'ACC_1');
  assert.equal(calls[0].headers.authorization, 'Bearer TOK');
  assert.ok(!calls[0].url.includes('TOK'));
  calls = fake([/photos$/, { id: '1' }], [/photos$/, { id: '2' }], [/feed$/, { id: 'ACC_3' }]);
  await run('facebook', [img(1), img(2)]);
  assert.equal(calls[0].body.published, false);
  assert.deepEqual(calls[2].body.attached_media, [{ media_fbid: '1' }, { media_fbid: '2' }]);
  calls = fake([/videos$/, { id: '4' }]);
  await run('facebook', [mp4]);
  assert.equal(calls[0].body.file_url, mp4.url);
});

test('Instagram: container, wait, publish; a missing permalink is not a failure', async () => {
  const calls = fake([/ACC\/media$/, { id: 'c1' }], [/c1\?fields/, { status_code: 'FINISHED' }], [/media_publish$/, { id: 'm1' }], [/m1\?fields=permalink/, { error: { message: 'x' } }, {}, 500]);
  assert.deepEqual(await run('instagram', [img()], { external_id: 'ACC', profile_url: 'https://www.instagram.com/me/' }), { id: 'm1', url: 'https://www.instagram.com/me/' });
  assert.equal(calls[0].body.image_url, img().url);
});

test('errors are sorted into retry and no-retry', async () => {
  const kinds = async (...step) => { fake(step); return run('facebook', []).then(() => 'none', (e) => e.kind); };
  assert.equal(await kinds(/feed/, {}, {}, 503), 'transient');
  assert.equal(await kinds(/feed/, { error: { code: 4 } }, {}, 400), 'transient');
  assert.equal(await kinds(/feed/, { error: { code: 190 } }, {}, 400), 'auth');
  assert.equal(await kinds(/feed/, { error: { code: 100 } }, {}, 400), 'permanent');
  assert.equal(await kinds(/feed/, new Error('socket closed')), 'unknown'); // may be live: never retried
  fake([/tweets/, {}, { 'retry-after': '120' }, 429]);
  await assert.rejects(run('x', []), { kind: 'transient', retryAfter: 120 });
});

test('content rules', () => {
  const v = (id, media, caption = 'ok') => adapters[id].validateMedia({ caption, media });
  assert.deepEqual(v('instagram', [img()]), []);
  assert.match(v('instagram', [])[0], /at least one/);
  assert.match(v('instagram', [img(1, 'image/png')])[0], /isn't accepted/);
  assert.match(v('instagram', [{ ...img(), width: 2000, height: 500 }])[0], /shape/);
  assert.match(v('linkedin', [img(), mp4])[0], /only file/);
  assert.equal(v('x', [], 'a'.repeat(280)).length, 0);
  assert.equal(v('x', [], 'a'.repeat(281)).length, 1);
  assert.equal(xLength('see https://example.com/a/very/long/path/that/counts/23'), 27);
  assert.equal(xLength('আমি'), 3);
  assert.equal(xLength('👨‍👩‍👧'), 2);
});

test('posting slots and token encryption', async () => {
  const now = Date.parse('2026-01-05T09:00:00Z'); // a Monday, exactly on the slot
  const next = upcomingSlots([{ day_of_week: 1, time_utc: '09:00' }, { day_of_week: 3, time_utc: '18:30' }], now).slice(0, 2).map((t) => new Date(t).toISOString());
  assert.deepEqual(next, ['2026-01-07T18:30:00.000Z', '2026-01-12T09:00:00.000Z']);
  const e = { SOCIAL_TOKEN_KEY: 'k'.repeat(32) };
  const sealed = await encryptToken(e, 'secret', 'account-1');
  assert.ok(!sealed.includes('secret'));
  assert.equal(await decryptToken(e, sealed, 'account-1'), 'secret');
  await assert.rejects(decryptToken(e, sealed, 'account-2'));
});
