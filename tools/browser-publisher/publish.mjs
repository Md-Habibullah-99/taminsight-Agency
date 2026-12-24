/**
 * Browser helper for X: posts scheduled posts through a normal browser window on YOUR computer,
 * with YOUR login. Free, but X's rules forbid automating the website, so X may lock or suspend
 * the account. Use it only for an account whose loss you can accept.
 *
 *   SOCIAL_URL=https://your-domain  SOCIAL_KEY=tsk_...  npm start
 *
 * The first time, log in to X in the window that opens; the login is kept in ./profile.
 * Your X password and cookies never leave this computer. Keep the ./profile folder private.
 * If X shows a captcha or a warning, the helper stops and leaves it to you.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const SITE = (process.env.SOCIAL_URL || '').replace(/\/+$/, '');
const KEY = process.env.SOCIAL_KEY || '';
const X = process.env.X_BASE || 'https://x.com';
const EVERY_MS = Number(process.env.POLL_SECONDS || 30) * 1000;
const ONCE = process.argv.includes('--once');
if (!SITE || !KEY) {
  console.error('Set SOCIAL_URL (your site) and SOCIAL_KEY (your sign-in key from the Team page).');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

async function api(path, body) {
  const res = await fetch(`${SITE}/api/social${path}`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { console.error('The site refused SOCIAL_KEY. Create a new key on the Team page.'); process.exit(1); }
  if (!res.ok) throw new Error(data.error || `The site answered ${res.status}`);
  return data;
}

const profileLink = (page) => page.locator('[data-testid="AppTabBar_Profile_Link"]');

/** Waits for you to log in, then returns the @name that is logged in. */
async function waitForLogin(page) {
  await page.goto(`${X}/home`, { waitUntil: 'domcontentloaded' });
  if (!(await profileLink(page).isVisible().catch(() => false))) log('Log in to X in the browser window. I will continue by myself.');
  await profileLink(page).waitFor({ state: 'visible', timeout: 15 * 60_000 });
  return (await profileLink(page).getAttribute('href')).replace(/^\//, '').toLowerCase();
}

async function post(page, job, dir) {
  const files = [];
  for (const [i, m] of job.media.entries()) {
    const res = await fetch(SITE + m.url);
    if (!res.ok) throw new Error(`Could not download ${m.fileName}.`);
    const path = join(dir, `${i + 1}.${m.url && m.mime.split('/')[1].replace('jpeg', 'jpg').replace('quicktime', 'mov')}`);
    await writeFile(path, Buffer.from(await res.arrayBuffer()));
    files.push(path);
  }
  await page.goto(`${X}/intent/post?text=${encodeURIComponent(job.caption)}`, { waitUntil: 'domcontentloaded' });
  const button = page.locator('[data-testid="tweetButton"]');
  await button.waitFor({ state: 'visible', timeout: 60_000 });
  if (files.length) {
    await page.locator('input[data-testid="fileInput"]').first().setInputFiles(files);
    await page.locator('[data-testid="attachments"]').waitFor({ state: 'visible', timeout: 60_000 });
  }
  // The button stays disabled while media uploads or when the text is too long.
  const deadline = Date.now() + 5 * 60_000;
  while (!(await button.isEnabled())) {
    if (Date.now() > deadline) throw new Error('X did not enable the Post button. The media may be rejected or the caption too long.');
    await sleep(1000);
  }
  await button.click();
  const toast = page.locator('[data-testid="toast"]');
  try {
    await toast.waitFor({ state: 'visible', timeout: 60_000 });
  } catch {
    throw new Error('X did not confirm the post, so it may or may not be live. Check X before retrying.');
  }
  const href = await toast.locator('a[href*="/status/"]').first().getAttribute('href', { timeout: 3000 }).catch(() => null);
  if (!href) throw new Error(`X answered: "${(await toast.innerText()).trim().slice(0, 200)}". The post may or may not be live. Check X before retrying.`);
  return new URL(href, 'https://x.com').href;
}

const context = await chromium.launchPersistentContext(process.env.PROFILE_DIR || fileURLToPath(new URL('./profile', import.meta.url)), {
  headless: process.env.HEADLESS === 'true', viewport: null,
});
const page = context.pages()[0] || await context.newPage();
let failures = 0;
try {
  const user = await waitForLogin(page);
  log(`Logged in as @${user}. Looking for due posts every ${EVERY_MS / 1000} s. Press Ctrl+C to stop.`);
  do {
    let job = null;
    try { ({ job } = await api('/browser/claim', { platform: 'x' })); } catch (err) { log('Could not reach the site:', err.message); }
    if (!job) { if (!ONCE) await sleep(EVERY_MS); continue; }
    if (job.accountName.replace(/^@/, '').toLowerCase() !== user) {
      await api(`/targets/${job.targetId}/browser-result`, { error: `The browser is logged in as @${user}, but this post is for ${job.accountName}.` });
      log(`Skipped "${job.title}": it belongs to ${job.accountName}.`);
      continue;
    }
    log(`Posting "${job.title}"…`);
    const dir = await mkdtemp(join(tmpdir(), 'taminsight-'));
    let result;
    try {
      result = { url: await post(page, job, dir) };
      failures = 0;
      log(`Done: ${result.url}`);
    } catch (err) {
      result = { error: `Browser helper: ${err.message}` };
      failures += 1;
      log('Failed:', err.message);
    }
    await rm(dir, { recursive: true, force: true });
    for (let i = 0; i < 5; i++) {
      try { await api(`/targets/${job.targetId}/browser-result`, result); break; } catch (err) { log('Could not save the result:', err.message); await sleep(3000); }
    }
    if (failures >= 2) { log('Two posts failed in a row, so I stopped. Look at the browser window, then start me again.'); if (!ONCE) await sleep(10 * 60_000); break; }
  } while (!ONCE);
} finally {
  await context.close();
}
