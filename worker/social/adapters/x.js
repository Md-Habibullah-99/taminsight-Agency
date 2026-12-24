/**
 * X (Twitter). The API charges per request, so it stays off unless X_API_ENABLED="true".
 * Without it, X channels use one-click posting or the browser helper, both free.
 */
import { PublishError, expiresIn, isVideo, jsonBody, platformFetch, readMedia, sleep, validateContent } from './base.js';

const API = 'https://api.x.com/2';
const CHUNK = 4 * 1024 * 1024;

/** X's weighted length: links count 23, emoji and most non-Latin scripts 2. Bengali counts 1. */
export function xLength(text) {
  let n = 0;
  const rest = text.normalize('NFC').replace(/https?:\/\/\S+/gi, () => { n += 23; return ''; });
  for (const { segment } of new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(rest)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(segment)) { n += 2; continue; }
    for (const ch of segment) {
      const c = ch.codePointAt(0);
      n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
    }
  }
  return n;
}

const rules = {
  captionMax: 280,
  countCaption: xLength,
  maxMedia: 4,
  image: { types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxMB: 5 },
  video: { types: ['video/mp4', 'video/quicktime'], maxMB: 512, minSeconds: 0.5, maxSeconds: 140, minRatio: 1 / 3, maxRatio: 3 },
};
const call = (url, init, options) => platformFetch('X', url, init, options);
const bearer = (token) => ({ authorization: `Bearer ${token}` });

async function tokens(env, params) {
  const data = await (await call(`${API}/oauth2/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`)}`,
    },
    body: new URLSearchParams(params).toString(),
  }, {
    // A used or revoked refresh token comes back as 400 invalid_grant / invalid_request.
    classify: (res, body) => (res.status === 400 && /invalid_(grant|request)/.test(body?.error || '') ? 'auth' : null),
  })).json();
  return { accessToken: data.access_token, refreshToken: data.refresh_token || null, expiresAt: expiresIn(data.expires_in) };
}

async function upload(env, token, m) {
  const category = isVideo(m) ? 'tweet_video' : m.mime === 'image/gif' ? 'tweet_gif' : 'tweet_image';
  const { data } = await (await call(`${API}/media/upload/initialize`, jsonBody({ media_type: m.mime, total_bytes: m.size, media_category: category }, bearer(token)))).json();
  for (let offset = 0, i = 0; offset < m.size; offset += CHUNK, i++) {
    const body = new FormData();
    body.append('segment_index', String(i));
    body.append('media', new Blob([await readMedia(env, m, { offset, length: Math.min(CHUNK, m.size - offset) })]), 'chunk');
    await call(`${API}/media/upload/${data.id}/append`, { method: 'POST', headers: bearer(token), body });
  }
  let info = (await (await call(`${API}/media/upload/${data.id}/finalize`, { method: 'POST', headers: bearer(token) })).json()).data?.processing_info;
  for (let i = 0; info && info.state !== 'succeeded'; i++) {
    if (info.state === 'failed') throw new PublishError('permanent', `X could not process the media: ${info.error?.message || 'unknown reason'}`);
    if (i >= 15) throw new PublishError('transient', 'X is still processing the media.');
    await sleep(Math.min(info.check_after_secs || 5, 15) * 1000);
    info = (await (await call(`${API}/media/upload?command=STATUS&media_id=${data.id}`, { headers: bearer(token) })).json()).data?.processing_info;
  }
  return data.id;
}

export default {
  id: 'x',
  label: 'X (Twitter)',
  rules,
  manualUrl: (caption) => `https://x.com/intent/post?text=${encodeURIComponent(caption)}`,
  configured: (env) => env.X_API_ENABLED === 'true' && !!(env.X_CLIENT_ID && env.X_CLIENT_SECRET),
  validateMedia(content) {
    const errors = validateContent(rules, content);
    if (content.media.length > 1 && content.media.some((m) => m.mime === 'image/gif')) errors.push('A GIF has to be the only file in the post.');
    return errors;
  },
  authorizeUrl: ({ env, state, challenge, redirectUri }) => `https://x.com/i/oauth2/authorize?${new URLSearchParams({
    response_type: 'code', client_id: env.X_CLIENT_ID, redirect_uri: redirectUri, state,
    scope: 'tweet.read tweet.write users.read media.write offline.access', code_challenge: challenge, code_challenge_method: 'S256',
  })}`,
  async connect({ env, code, verifier, redirectUri }) {
    const t = await tokens(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
    const { data } = await (await call(`${API}/users/me`, { headers: bearer(t.accessToken) })).json();
    return [{ externalId: data.id, name: `@${data.username}`, profileUrl: `https://x.com/${data.username}`, ...t }];
  },
  refreshToken: ({ env, refreshToken }) => (refreshToken ? tokens(env, { grant_type: 'refresh_token', refresh_token: refreshToken }) : null),
  async publishPost({ env, account, token, caption, media }) {
    const ids = [];
    for (const m of media) ids.push(await upload(env, token, m));
    const { data } = await (await call(`${API}/tweets`, jsonBody({
      ...(caption && { text: caption }), ...(ids.length && { media: { media_ids: ids } }),
    }, bearer(token)), { creates: true })).json();
    return { id: data.id, url: `${account.profile_url || 'https://x.com/i'}/status/${data.id}` };
  },
  // Reads cost money too, so analytics has its own switch.
  async fetchAnalytics({ env, token, postId }) {
    if (env.X_ANALYTICS_ENABLED !== 'true') return null;
    const { data } = await (await call(`${API}/tweets/${postId}?tweet.fields=public_metrics`, { headers: bearer(token) })).json();
    const m = data?.public_metrics;
    return m ? { likes: m.like_count, comments: m.reply_count, shares: m.retweet_count + m.quote_count, impressions: m.impression_count ?? null, clicks: null } : null;
  },
};
