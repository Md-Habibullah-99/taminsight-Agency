/**
 * Social media module: everything under /api/social.
 *   /api/social                         the page (owner session or team sign-in)
 *   /api/social/review/<token>          client review page
 *   /api/social/oauth/<platform>/...    where platforms send people back after signing in
 *   /api/social/media/<key>             public media files (Meta downloads them from here)
 * See SOCIAL_MODULE_README.md.
 */
import socialHtml from '../admin/social.html';
import reviewHtml from '../admin/review.html';
import socialLoginHtml from '../admin/social-login.html';
import { HttpError, json } from '../http.js';
import { pageHeaders, render, sameOrigin } from '../admin.js';
import { accountRoutes, oauthCallback } from './accounts.js';
import { analyticsRoutes } from './analytics.js';
import { currentUser, login, makeCookie } from './auth.js';
import { commentRoutes, publicReviewRoutes } from './comments.js';
import { mediaRoutes, publicMediaRoutes } from './media.js';
import { notificationRoutes } from './notify.js';
import { postRoutes } from './posts.js';
import { publishRoutes } from './scheduler.js';
import { teamRoutes } from './team.js';

export { consumeSocialQueue, runSocialCron } from './scheduler.js';

const BASE = '/api/social';
const publicRoutes = [...publicReviewRoutes, ...publicMediaRoutes];
const routes = [...teamRoutes, ...postRoutes, ...commentRoutes, ...accountRoutes, ...mediaRoutes, ...publishRoutes, ...analyticsRoutes, ...notificationRoutes];
const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(template, extra = {}, status = 200, headers = {}) {
  const { html, nonce } = render(template, BASE, extra);
  return new Response(html, { status, headers: { ...pageHeaders(nonce), ...headers } });
}

/** Loads the page from our own site, so the SameSite=Strict session cookie is sent again. */
function oauthResult(request, env, { ok, message }) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${ok ? 'Connected' : 'Not connected'}</title>
<meta http-equiv="refresh" content="${ok ? 2 : 30};url=${BASE}#channels"></head><body style="font:16px system-ui;max-width:520px;margin:15vh auto;padding:0 20px">
<h1 style="font-size:22px">${ok ? 'Channel connected' : 'Could not connect the channel'}</h1><p>${escapeHtml(message)}</p><p><a href="${BASE}#channels">Back to Channels</a></p></body></html>`;
  return new Response(html, { status: ok ? 200 : 400, headers: { ...pageHeaders('none'), 'set-cookie': makeCookie(request, env, 'tsoauth', '', 0, 'Lax') } });
}

async function dispatch(table, c, path) {
  let pathMatched = false;
  for (const [method, pattern, handler] of table) {
    const match = path.match(pattern);
    if (!match) continue;
    pathMatched = true;
    if (method !== c.request.method) continue;
    c.params = match.slice(1).map((v) => (/^\d+$/.test(v) && v.length < 16 ? Number(v) : v));
    return handler(c);
  }
  if (pathMatched) throw new HttpError(405, 'Method not allowed.');
  return null;
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.slice(BASE.length).replace(/\/$/, '');
  const c = { request, env, ctx, url, user: null, params: [] };
  if (!env.DB) throw new HttpError(503, 'Database is not configured (D1 binding "DB").');

  if (path === '/login' && request.method === 'POST') {
    if (!sameOrigin(request, env)) return page(socialLoginHtml, { ERROR: 'Please try again.' }, 403);
    const result = await login(request, env);
    if (result.error) return page(socialLoginHtml, { ERROR: result.error }, result.status);
    return new Response(null, { status: 303, headers: { location: BASE, 'set-cookie': result.cookie, 'cache-control': 'no-store' } });
  }
  if (path === '/logout' && request.method === 'POST') {
    return new Response(null, { status: 303, headers: { location: BASE, 'set-cookie': makeCookie(request, env, 'tssocial', '', 0) } });
  }
  const callback = path.match(/^\/oauth\/([a-z]+)\/callback$/);
  if (callback && request.method === 'GET') return oauthResult(request, env, await oauthCallback(request, env, callback[1]));
  if (/^\/review\/[\w-]{43}$/.test(path) && request.method === 'GET') return page(reviewHtml, {}, 200, { 'referrer-policy': 'no-referrer' });

  // Client links come with no session; writes still have to come from our own page.
  if (path.startsWith('/review/') && request.method !== 'GET' && !sameOrigin(request, env)) throw new HttpError(403, 'Cross-site request blocked.');
  const open = await dispatch(publicRoutes, c, path);
  if (open) return open;

  c.user = await currentUser(request, env);
  if (!path) {
    if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
    return c.user ? page(socialHtml) : page(socialLoginHtml, { ERROR: '' });
  }
  if (!c.user) throw new HttpError(401, 'Unauthorized.');
  const res = await dispatch(routes, c, path);
  if (!res) throw new HttpError(404, 'Not found.');
  return res;
}

export async function handleSocial(request, env, ctx) {
  try {
    return await route(request, env, ctx);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...(err.details && { fields: err.details }) }, err.status);
    console.error('Unhandled social API error:', err);
    return json({ error: 'Internal server error.' }, 500);
  }
}
