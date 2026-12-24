/**
 * Taminsight backend — a Cloudflare Worker that serves the API under /api/*.
 * Every other request falls through to the static site in ./dist (env.ASSETS).
 *
 * Bindings (see wrangler.toml / .dev.vars.example):
 *   DB                  D1 database (migrations/)
 *   ASSETS              static assets
 *   ADMIN_PASSWORD      secret — password for the admin panel (login page)
 *   ADMIN_PATH          secret — the panel's hidden URL, e.g. /api/desk-xxxxxxxxxxxx
 *   ADMIN_TOKEN         secret — optional bearer token for scripts calling /api/admin/*
 *   OPENWEATHER_API_KEY secret — used by /api/weather
 *   IP_SALT             secret — salt for hashing client IPs (rate limiting)
 *   ALLOWED_ORIGINS     var    — comma-separated extra origins allowed by CORS
 *   SOCIAL_*            the social media module — see SOCIAL_MODULE_README.md
 */

import { HttpError, json } from './http.js';
import { projectRoutes } from './projects.js';
import { consumeSocialQueue, handleSocial, runSocialCron } from './social/index.js';
import { handleAdminPanel, hasSession, invoiceRoutes, safeEqual, sameOrigin, sha256 } from './admin.js';

const PROGRAMS = ['affiliate', 'partnership'];
const STATUSES = ['new', 'reviewed', 'accepted', 'rejected'];
const RATE_LIMIT = { max: 5, windowMinutes: 10 }; // submissions per IP
const WEATHER_CITY = 'Dhaka';
const WEATHER_CACHE_SECONDS = 600;

const LIMITS = { fullName: 120, email: 254, category: 120, companyLink: 300, jobTitle: 120, referralReason: 3000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------------------------------------------------------------- helpers

async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    try {
      return await request.json();
    } catch {
      throw new HttpError(400, 'Invalid JSON body.');
    }
  }
  if (type.includes('form')) return Object.fromEntries(await request.formData());
  throw new HttpError(415, 'Send the body as JSON or form data.');
}

const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

/** Admin access: a logged-in panel session (cookie) or `Authorization: Bearer <ADMIN_TOKEN>`. */
async function requireAdmin(request, env) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (token && env.ADMIN_TOKEN && safeEqual(token, env.ADMIN_TOKEN)) return;
  if (await hasSession(request, env)) {
    if (request.method !== 'GET' && !sameOrigin(request, env)) throw new HttpError(403, 'Cross-site request blocked.');
    return;
  }
  throw new HttpError(401, 'Unauthorized.');
}

function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  if (!sameOrigin(request, env)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}

// ---------------------------------------------------------------- validation

function validateApplication(body) {
  const data = {
    program: str(body.program).toLowerCase(),
    fullName: str(body.fullName),
    email: str(body.email).toLowerCase(),
    category: str(body.category ?? body.weAreLookingFor),
    companyLink: str(body.companyLink),
    jobTitle: str(body.jobTitle),
    referralReason: str(body.referralReason),
    agreedToTerms: body.agreedToTerms === true || body.agreedToTerms === 'true' || body.agreedToTerms === 'on',
  };

  const errors = {};
  if (!PROGRAMS.includes(data.program)) errors.program = `Must be one of: ${PROGRAMS.join(', ')}.`;
  if (!data.fullName) errors.fullName = 'Full name is required.';
  if (!data.email) errors.email = 'Email is required.';
  else if (!EMAIL_RE.test(data.email)) errors.email = 'Email address looks invalid.';
  if (!data.category) errors.category = 'Please select a category.';
  if (!data.agreedToTerms) errors.agreedToTerms = 'You must agree to the terms.';
  for (const [field, max] of Object.entries(LIMITS)) {
    if (data[field].length > max) errors[field] = `Must be at most ${max} characters.`;
  }

  if (Object.keys(errors).length) throw new HttpError(422, 'Please check the highlighted fields.', errors);
  return data;
}

// ---------------------------------------------------------------- handlers

async function health(_request, env) {
  let database = 'not configured';
  if (env.DB) {
    try {
      await env.DB.prepare('SELECT 1').first();
      database = 'ok';
    } catch {
      database = 'error';
    }
  }
  return json({ status: 'ok', database, time: new Date().toISOString() });
}

async function submitApplication(request, env) {
  const body = await readJson(request);

  // Honeypot: bots fill every field, people never see this one. Pretend success.
  if (str(body.website)) return json({ ok: true }, 201);

  const app = validateApplication(body);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256(`${env.IP_SALT || 'taminsight'}:${ip}`);

  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM applications
     WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`,
  )
    .bind(ipHash, `-${RATE_LIMIT.windowMinutes} minutes`)
    .first();
  if (recent.n >= RATE_LIMIT.max) {
    throw new HttpError(429, 'Too many submissions. Please try again in a few minutes.');
  }

  const row = await env.DB.prepare(
    `INSERT INTO applications (program, full_name, email, category, company_link, job_title, reason, ip_hash, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, created_at`,
  )
    .bind(
      app.program,
      app.fullName,
      app.email,
      app.category,
      app.companyLink,
      app.jobTitle,
      app.referralReason,
      ipHash,
      (request.headers.get('user-agent') || '').slice(0, 300),
    )
    .first();

  return json({ ok: true, id: row.id, createdAt: row.created_at }, 201);
}

const toApi = (r) => ({
  id: r.id,
  program: r.program,
  fullName: r.full_name,
  email: r.email,
  category: r.category,
  companyLink: r.company_link,
  jobTitle: r.job_title,
  referralReason: r.reason,
  status: r.status,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function listFilters(url) {
  const where = [];
  const args = [];
  const program = url.searchParams.get('program');
  const status = url.searchParams.get('status');
  const q = url.searchParams.get('q');
  if (program) {
    if (!PROGRAMS.includes(program)) throw new HttpError(400, 'Unknown program.');
    where.push('program = ?');
    args.push(program);
  }
  if (status) {
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    where.push('status = ?');
    args.push(status);
  }
  if (q) {
    where.push('(full_name LIKE ? OR email LIKE ? OR company_link LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', args };
}

async function listApplications(request, env) {
  const url = new URL(request.url);
  const { sql, args } = listFilters(url);
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit'), 10) || 50, 1), 200);
  const offset = Math.max(parseInt(url.searchParams.get('offset'), 10) || 0, 0);

  const [{ results }, total] = await Promise.all([
    env.DB.prepare(`SELECT * FROM applications ${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...args, limit, offset)
      .all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM applications ${sql}`).bind(...args).first(),
  ]);
  return json({ total: total.n, limit, offset, items: results.map(toApi) });
}

async function exportCsv(request, env) {
  const { sql, args } = listFilters(new URL(request.url));
  const { results } = await env.DB.prepare(`SELECT * FROM applications ${sql} ORDER BY created_at DESC, id DESC`)
    .bind(...args)
    .all();
  const cols = ['id', 'program', 'fullName', 'email', 'category', 'companyLink', 'jobTitle', 'referralReason', 'status', 'notes', 'createdAt'];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // block formula injection in Sheets/Excel
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(','), ...results.map(toApi).map((r) => cols.map((c) => cell(r[c])).join(','))];
  return new Response(`\uFEFF${lines.join('\r\n')}\r\n`, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="applications-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store',
    },
  });
}

async function getApplication(_request, env, id) {
  const row = await env.DB.prepare('SELECT * FROM applications WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Application not found.');
  return json(toApi(row));
}

async function updateApplication(request, env, id) {
  const body = await readJson(request);
  const sets = [];
  const args = [];
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw new HttpError(422, `status must be one of: ${STATUSES.join(', ')}.`);
    sets.push('status = ?');
    args.push(body.status);
  }
  if (body.notes !== undefined) {
    const notes = str(body.notes);
    if (notes.length > 3000) throw new HttpError(422, 'notes must be at most 3000 characters.');
    sets.push('notes = ?');
    args.push(notes);
  }
  if (!sets.length) throw new HttpError(422, 'Nothing to update: send status and/or notes.');

  const row = await env.DB.prepare(
    `UPDATE applications SET ${sets.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? RETURNING *`,
  )
    .bind(...args, id)
    .first();
  if (!row) throw new HttpError(404, 'Application not found.');
  return json(toApi(row));
}

async function deleteApplication(_request, env, id) {
  const { meta } = await env.DB.prepare('DELETE FROM applications WHERE id = ?').bind(id).run();
  if (!meta.changes) throw new HttpError(404, 'Application not found.');
  return new Response(null, { status: 204 });
}

async function stats(_request, env) {
  const { results } = await env.DB.prepare(
    'SELECT program, status, COUNT(*) AS n FROM applications GROUP BY program, status',
  ).all();
  const out = { total: 0, byProgram: {}, byStatus: {} };
  for (const { program, status, n } of results) {
    out.total += n;
    out.byProgram[program] = (out.byProgram[program] || 0) + n;
    out.byStatus[status] = (out.byStatus[status] || 0) + n;
  }
  return json(out);
}

/** Proxies OpenWeather so the API key stays on the server; cached at the edge. */
async function weather(request, env, _id, ctx) {
  if (!env.OPENWEATHER_API_KEY) throw new HttpError(503, 'Weather is not configured (set OPENWEATHER_API_KEY).');

  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/weather', request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const upstream = await fetch(
    `https://api.openweathermap.org/data/2.5/weather?q=${WEATHER_CITY}&units=metric&appid=${env.OPENWEATHER_API_KEY}`,
  );
  if (!upstream.ok) throw new HttpError(502, 'Weather provider error.');
  const data = await upstream.json();
  const current = data?.weather?.[0];
  if (!data?.main || !current) throw new HttpError(502, 'Weather provider returned an unexpected payload.');

  const res = json(
    {
      city: WEATHER_CITY,
      temperature: Math.round(data.main.temp * 10) / 10,
      main: current.main,
      description: current.description || current.main,
      updatedAt: new Date().toISOString(),
    },
    200,
    { 'cache-control': `public, max-age=${WEATHER_CACHE_SECONDS}` },
  );
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

// ---------------------------------------------------------------- router

const routes = [
  ['GET', /^\/api\/health$/, health],
  ['GET', /^\/api\/weather$/, weather],
  ['POST', /^\/api\/applications$/, submitApplication],
  ['GET', /^\/api\/admin\/stats$/, stats, true],
  ['GET', /^\/api\/admin\/applications$/, listApplications, true],
  ['GET', /^\/api\/admin\/applications\.csv$/, exportCsv, true],
  ['GET', /^\/api\/admin\/applications\/(\d+)$/, getApplication, true],
  ['PATCH', /^\/api\/admin\/applications\/(\d+)$/, updateApplication, true],
  ['DELETE', /^\/api\/admin\/applications\/(\d+)$/, deleteApplication, true],
  ...invoiceRoutes(HttpError, json),
  ...projectRoutes(HttpError, json),
];

async function handleApi(request, env, ctx) {
  const { pathname } = new URL(request.url);
  let pathMatched = false;
  for (const [method, pattern, handler, admin] of routes) {
    const match = pathname.match(pattern);
    if (!match) continue;
    pathMatched = true;
    if (method !== request.method) continue;
    if (admin) await requireAdmin(request, env);
    if (handler !== health && handler !== weather && !env.DB) {
      throw new HttpError(503, 'Database is not configured (D1 binding "DB").');
    }
    return handler(request, env, match[1] ? Number(match[1]) : undefined, ctx);
  }
  throw pathMatched ? new HttpError(405, 'Method not allowed.') : new HttpError(404, 'Not found.');
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    }

    // Hidden admin panel (login page, panel, its images). null = not the admin path.
    try {
      const panel = await handleAdminPanel(request, env);
      if (panel) return panel;
    } catch (err) {
      console.error('Admin panel error:', err);
      return json({ error: 'Internal server error.' }, 500);
    }

    // Social media module: its own pages, team sign-in and API (same-origin only, no CORS).
    if (pathname === '/api/social' || pathname.startsWith('/api/social/')) return handleSocial(request, env, ctx);

    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    let response;
    try {
      response = await handleApi(request, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        response = json({ error: err.message, ...(err.details && { fields: err.details }) }, err.status);
      } else {
        console.error('Unhandled API error:', err);
        response = json({ error: 'Internal server error.' }, 500);
      }
    }
    if (!Object.keys(cors).length) return response;
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(response.body, { status: response.status, headers });
  },

  /** Cron Triggers: publish due posts every minute, sync analytics every hour. */
  async scheduled(controller, env, ctx) {
    await runSocialCron(controller.cron, env, ctx);
  },

  /** Cloudflare Queue consumer: each message is one post target to publish. */
  async queue(batch, env, ctx) {
    await consumeSocialQueue(batch, env, ctx);
  },
};
