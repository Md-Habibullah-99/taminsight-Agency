/**
 * Admin panel: password login with a signed session cookie, the panel page itself,
 * and the saved-invoices API. The panel lives at env.ADMIN_PATH (a hard-to-guess URL);
 * the password is what actually protects it.
 */
import appHtml from './admin/app.html';
import loginHtml from './admin/login.html';
import postkitHtml from './admin/postkit.html';
import taminsightLetterhead from './admin/assets/taminsight-letterhead.png';
import interspaceHeader from './admin/assets/interspace-header.png';
import { createProject, resolveProject } from './projects.js';

const COOKIE = '__Host-tsadmin';
// Plain-http dev (e.g. the Vite dev server opened from a phone at http://192.168.x.x:5173):
// browsers drop Secure / __Host- cookies there, so local dev uses a non-Secure cookie.
const DEV_COOKIE = 'tsadmin-dev';
const SESSION_HOURS = 12;
const LOGIN_LOCK = { max: 5, windowMinutes: 15 }; // failed logins per IP before lockout
const BRANDS = ['taminsight', 'interspace'];
const ASSETS = {
  'taminsight-letterhead.png': taminsightLetterhead,
  'interspace-header.png': interspaceHeader,
};

const enc = new TextEncoder();

// ---------------------------------------------------------------- crypto helpers

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

export function safeEqual(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/**
 * Cleans a password before comparing. Secrets set through the `wrangler secret put` prompt,
 * the dashboard or a pipe often pick up a trailing newline/space or literal quotes
 * ("mypass"), and phones can type composed characters differently. Those made the correct
 * password fail every time.
 */
export function cleanPassword(value) {
  let s = String(value ?? '').normalize('NFC').trim();
  if (s.length >= 2 && /^(["'`]).*\1$/s.test(s)) s = s.slice(1, -1).trim();
  return s;
}

// Changing ADMIN_PASSWORD (or SESSION_SECRET) signs everyone out.
const sessionSecret = (env) => `${env.SESSION_SECRET || ''}|${env.ADMIN_PASSWORD}`;

// ---------------------------------------------------------------- config

/** Normalised admin URL path, e.g. "/api/desk-xxxxxxxxxxxx". Null when the panel is disabled. */
export function adminPath(env) {
  if (!env.ADMIN_PATH || !env.ADMIN_PASSWORD) return null;
  const p = `/${env.ADMIN_PATH.replace(/^\/+|\/+$/g, '')}`;
  return p.startsWith('/api/') ? p : null; // must sit under /api/ so the Worker handles it
}

// ---------------------------------------------------------------- local dev

/**
 * True only in local development over plain http: `wrangler dev` on localhost, or with
 * LOCAL_DEV="true" in .dev.vars (needed when the site is opened from another device on the
 * LAN, e.g. http://192.168.x.x:5173). Never set LOCAL_DEV in production.
 */
export function isLocalDev(request, env) {
  const url = new URL(request.url);
  if (url.protocol !== 'http:') return false;
  return env?.LOCAL_DEV === 'true' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

// ---------------------------------------------------------------- sessions

function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function createSession(env) {
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  return `${exp}.${await hmac(sessionSecret(env), String(exp))}`;
}

export async function hasSession(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const value = readCookie(request, isLocalDev(request, env) ? DEV_COOKIE : COOKIE);
  if (!value) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(sessionSecret(env), exp));
}

const sessionCookie = (request, env, value, maxAge) => (isLocalDev(request, env)
  ? `${DEV_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`
  : `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`);

// ---------------------------------------------------------------- pages

const pageHeaders = (nonce) => ({
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'content-security-policy': [
    "default-src 'self'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'self' 'nonce-${nonce}' https://fonts.googleapis.com`,
    "style-src-attr 'unsafe-inline'",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; '),
});

function render(template, base, extra = {}) {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  let html = template.replaceAll('{{NONCE}}', nonce).replaceAll('{{BASE}}', base);
  for (const [k, v] of Object.entries(extra)) html = html.replaceAll(`{{${k}}}`, v);
  return { html, nonce };
}

function loginPage(base, error = '', status = 200) {
  const { html, nonce } = render(loginHtml, base, { ERROR: error });
  return new Response(html, { status, headers: pageHeaders(nonce) });
}

async function handleLogin(request, env, base) {
  const ipHash = await sha256(`${env.IP_SALT || 'taminsight'}:${request.headers.get('cf-connecting-ip') || 'unknown'}`);
  const window = `-${LOGIN_LOCK.windowMinutes} minutes`;

  if (env.DB) {
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM login_attempts WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`,
    ).bind(ipHash, window).first();
    if (recent.n >= LOGIN_LOCK.max) {
      return loginPage(base, `Too many wrong passwords. Try again in ${LOGIN_LOCK.windowMinutes} minutes.`, 429);
    }
  }

  const form = await request.formData().catch(() => null);
  const password = form?.get('password');
  const expected = cleanPassword(env.ADMIN_PASSWORD);
  const given = typeof password === 'string' ? cleanPassword(password) : '';
  if (!given || !expected || !safeEqual(given, expected)) {
    // Diagnostic for `npx wrangler tail`: lengths only, never the password itself.
    console.warn(`Admin login failed: entered ${given.length} chars, ADMIN_PASSWORD has ${expected.length} chars (raw ${String(env.ADMIN_PASSWORD ?? '').length}).`);
    if (env.DB) await env.DB.prepare('INSERT INTO login_attempts (ip_hash) VALUES (?)').bind(ipHash).run();
    return loginPage(base, 'Wrong password.', 401);
  }

  if (env.DB) {
    await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash = ? OR created_at < strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\', \'-1 day\')')
      .bind(ipHash).run();
  }
  return new Response(null, {
    status: 303,
    headers: { location: base, 'set-cookie': sessionCookie(request, env, await createSession(env), SESSION_HOURS * 3600), 'cache-control': 'no-store' },
  });
}

/**
 * Handles every request under the admin path. Returns null when the path isn't the admin
 * path, so the caller answers with its normal 404 (the panel's URL stays undiscoverable).
 */
export async function handleAdminPanel(request, env) {
  const base = adminPath(env);
  if (!base) return null;
  const { pathname } = new URL(request.url);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
  const sub = pathname.slice(base.length) || '/';

  if (sub === '/login' && request.method === 'POST') {
    if (!sameOrigin(request, env)) return loginPage(base, 'Please try again.', 403);
    return handleLogin(request, env, base);
  }
  if (sub === '/logout' && request.method === 'POST') {
    return new Response(null, { status: 303, headers: { location: base, 'set-cookie': sessionCookie(request, env, '', 0) } });
  }
  if (request.method !== 'GET') return null;

  const loggedIn = await hasSession(request, env);
  if (sub === '/') {
    if (!loggedIn) return loginPage(base);
    const { html, nonce } = render(appHtml, base);
    return new Response(html, { headers: pageHeaders(nonce) });
  }
  // Post kit: a form that makes a zip (prompt + media) for any AI. Runs entirely in the browser.
  if (sub === '/post-kit' && loggedIn) {
    const { html, nonce } = render(postkitHtml, base);
    return new Response(html, { headers: pageHeaders(nonce) });
  }
  const asset = sub.startsWith('/assets/') && ASSETS[sub.slice(8)];
  if (asset && loggedIn) {
    return new Response(asset, { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400' } });
  }
  if (!loggedIn) return Response.redirect(new URL(base, request.url).toString(), 303);
  return null;
}

/** Blocks cross-site form posts / fetches made with the admin's cookie. */
export function sameOrigin(request, env) {
  const origin = request.headers.get('origin');
  // In dev, the Vite proxy sends x-forwarded-host and wrangler rebuilds request.url from it,
  // so this also matches when the site is opened at a LAN IP (vite.config.js).
  if (!origin || origin === new URL(request.url).origin) return true;
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
  return allowed.includes(origin);
}

// ---------------------------------------------------------------- invoices API

const toInvoice = (r, withData = false) => ({
  id: r.id,
  brand: r.brand,
  billNo: r.bill_no,
  client: r.client,
  title: r.title,
  grandTotal: r.grand_total,
  projectId: r.project_id ?? null,
  projectName: r.project_name ?? undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  ...(withData && { data: JSON.parse(r.data) }),
});

function cleanInvoice(body, HttpError) {
  const data = body?.data;
  if (!data || typeof data !== 'object') throw new HttpError(422, 'Missing invoice data.');
  if (!BRANDS.includes(data.brand)) throw new HttpError(422, 'Unknown brand.');
  const raw = JSON.stringify(data);
  if (raw.length > 200_000) throw new HttpError(413, 'Invoice is too large.');
  const s = (v, max) => String(v ?? '').trim().slice(0, max);
  const total = Number(body.grandTotal);
  return {
    brand: data.brand,
    billNo: s(data.billNo, 120) || 'Untitled',
    client: s(data.to?.name, 200),
    title: s(data.title, 300),
    date: /^\d{4}-\d{2}-\d{2}$/.test(data.date || '') ? data.date : '',
    grandTotal: Number.isFinite(total) ? total : 0,
    raw,
  };
}

export const invoiceRoutes = (HttpError, json) => {
  async function list(request, env) {
    const url = new URL(request.url);
    const brand = url.searchParams.get('brand');
    const q = url.searchParams.get('q');
    const where = [];
    const args = [];
    if (brand) {
      if (!BRANDS.includes(brand)) throw new HttpError(400, 'Unknown brand.');
      where.push('i.brand = ?');
      args.push(brand);
    }
    if (q) {
      where.push('(i.bill_no LIKE ? OR i.client LIKE ? OR i.title LIKE ? OR p.name LIKE ?)');
      args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    const { results } = await env.DB.prepare(
      `SELECT i.id, i.brand, i.bill_no, i.client, i.title, i.grand_total, i.project_id, p.name AS project_name,
       i.created_at, i.updated_at FROM invoices i LEFT JOIN projects p ON p.id = i.project_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY i.created_at DESC, i.id DESC LIMIT 500`,
    ).bind(...args).all();
    return json({ items: results.map((r) => toInvoice(r)) });
  }

  async function get(_request, env, id) {
    const row = await env.DB.prepare(
      'SELECT i.*, p.name AS project_name FROM invoices i LEFT JOIN projects p ON p.id = i.project_id WHERE i.id = ?',
    ).bind(id).first();
    if (!row) throw new HttpError(404, 'Invoice not found.');
    return json(toInvoice(row, true));
  }

  // A new project is named after the invoice title (editable later on the Projects page)
  // and filed under the invoice's year and month.
  const newProjectFor = (env, inv, body) => () => createProject(env, {
    name: String(body.projectName ?? '').trim() || inv.title || inv.client || inv.billNo,
    client: inv.client,
    date: inv.date,
  });

  async function create(request, env) {
    const body = await request.json().catch(() => null);
    const inv = cleanInvoice(body, HttpError);
    const projectId = await resolveProject(env, HttpError, body.projectId, null, newProjectFor(env, inv, body));
    const row = await env.DB.prepare(
      `INSERT INTO invoices (brand, bill_no, client, title, grand_total, data, project_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    ).bind(inv.brand, inv.billNo, inv.client, inv.title, inv.grandTotal, inv.raw, projectId).first();
    await env.DB.prepare('UPDATE projects SET source_invoice_id = COALESCE(source_invoice_id, ?) WHERE id = ?').bind(row.id, projectId).run();
    const res = await get(request, env, row.id);
    return new Response(res.body, { status: 201, headers: res.headers });
  }

  async function update(request, env, id) {
    const body = await request.json().catch(() => null);
    const inv = cleanInvoice(body, HttpError);
    const existing = await env.DB.prepare('SELECT project_id FROM invoices WHERE id = ?').bind(id).first();
    if (!existing) throw new HttpError(404, 'Invoice not found.');
    const projectId = await resolveProject(env, HttpError, body.projectId, existing.project_id, newProjectFor(env, inv, body));
    await env.DB.prepare(
      `UPDATE invoices SET brand = ?, bill_no = ?, client = ?, title = ?, grand_total = ?, data = ?, project_id = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    ).bind(inv.brand, inv.billNo, inv.client, inv.title, inv.grandTotal, inv.raw, projectId, id).run();
    if (projectId !== existing.project_id) {
      // Receipts paid against this invoice follow it to its new project.
      await env.DB.prepare('UPDATE receipts SET project_id = ? WHERE invoice_id = ? AND project_id IS ?')
        .bind(projectId, id, existing.project_id).run();
    }
    return get(request, env, id);
  }

  async function remove(_request, env, id) {
    const { meta } = await env.DB.prepare('DELETE FROM invoices WHERE id = ?').bind(id).run();
    if (!meta.changes) throw new HttpError(404, 'Invoice not found.');
    return new Response(null, { status: 204 });
  }

  return [
    ['GET', /^\/api\/admin\/invoices$/, list, true],
    ['POST', /^\/api\/admin\/invoices$/, create, true],
    ['GET', /^\/api\/admin\/invoices\/(\d+)$/, get, true],
    ['PUT', /^\/api\/admin\/invoices\/(\d+)$/, update, true],
    ['DELETE', /^\/api\/admin\/invoices\/(\d+)$/, remove, true],
  ];
};
