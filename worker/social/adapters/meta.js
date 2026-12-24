/**
 * Facebook Pages and Instagram Business, both through a free Meta developer app and Facebook
 * Login. Instagram accounts must be linked to a Facebook Page. Page tokens made from a
 * long-lived user token don't expire on a schedule, so there is nothing to refresh.
 */
import { PublishError, isVideo, jsonBody, platformFetch, sleep, validateContent } from './base.js';

const RATE_CODES = [4, 17, 32, 341, 613, 80001, 80002];
const graph = (env) => `https://graph.facebook.com/${env.META_GRAPH_VERSION || 'v26.0'}`;
const classify = (_res, body) => {
  const e = body?.error;
  if (e?.code === 190) return 'auth';
  return e?.is_transient || RATE_CODES.includes(e?.code) ? 'transient' : null;
};

/** Graph API helpers. The token goes in a header, never in the URL. */
function client(env, token, name) {
  const headers = { authorization: `Bearer ${token}` };
  return {
    get: async (path) => (await platformFetch(name, `${graph(env)}/${path}`, { headers }, { classify })).json(),
    post: async (path, data, creates = false) => (await platformFetch(name, `${graph(env)}/${path}`, jsonBody(data, headers), { classify, creates })).json(),
  };
}

const configured = (env) => !!(env.META_APP_ID && env.META_APP_SECRET);
const authorizeUrl = (scopes) => ({ env, state, redirectUri }) =>
  `https://www.facebook.com/${env.META_GRAPH_VERSION || 'v26.0'}/dialog/oauth?${new URLSearchParams({
    client_id: env.META_APP_ID, redirect_uri: redirectUri, state, response_type: 'code', scope: scopes.join(','),
  })}`;

async function pages({ env, code, redirectUri }) {
  const token = async (params) => (await (await platformFetch('Facebook', `${graph(env)}/oauth/access_token?${new URLSearchParams({
    client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET, ...params,
  })}`, {}, { classify })).json()).access_token;
  const short = await token({ code, redirect_uri: redirectUri });
  const long = await token({ grant_type: 'fb_exchange_token', fb_exchange_token: short });
  const { data = [] } = await client(env, long, 'Facebook').get('me/accounts?limit=100&fields=id,name,link,access_token,instagram_business_account{id,username}');
  return data;
}

// ---------------------------------------------------------------- Facebook

const fbRules = {
  captionMax: 63206,
  maxMedia: 10,
  image: { types: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], maxMB: 10 },
  video: { types: ['video/mp4', 'video/quicktime'], maxMB: 1024, maxSeconds: 14400 },
};

export const facebook = {
  id: 'facebook',
  label: 'Facebook Page',
  rules: fbRules,
  manualUrl: () => 'https://business.facebook.com/latest/composer',
  configured,
  validateMedia: (content) => validateContent(fbRules, content),
  authorizeUrl: authorizeUrl(['pages_show_list', 'pages_manage_posts', 'pages_read_engagement', 'read_insights']),
  async connect(args) {
    const list = await pages(args);
    if (!list.length) throw new PublishError('permanent', 'No Facebook Page was shared. Connect again and select at least one Page you manage.');
    return list.map((p) => ({ externalId: p.id, name: p.name, profileUrl: p.link || `https://www.facebook.com/${p.id}`, accessToken: p.access_token, refreshToken: null, expiresAt: null }));
  },
  refreshToken: () => null,
  async publishPost({ env, account, token, caption, media }) {
    const api = client(env, token, 'Facebook');
    const page = account.external_id;
    let id;
    if (!media.length) id = (await api.post(`${page}/feed`, { message: caption }, true)).id;
    else if (isVideo(media[0])) id = (await api.post(`${page}/videos`, { file_url: media[0].url, description: caption }, true)).id;
    else if (media.length === 1) {
      const res = await api.post(`${page}/photos`, { url: media[0].url, message: caption }, true);
      id = res.post_id || res.id;
    } else {
      const ids = [];
      for (const m of media) ids.push((await api.post(`${page}/photos`, { url: m.url, published: false })).id);
      id = (await api.post(`${page}/feed`, { message: caption, attached_media: ids.map((media_fbid) => ({ media_fbid })) }, true)).id;
    }
    return { id, url: `https://www.facebook.com/${id}` };
  },
  async fetchAnalytics({ env, token, postId }) {
    const api = client(env, token, 'Facebook');
    const d = await api.get(`${postId}?fields=likes.summary(true).limit(0),comments.summary(true).limit(0)${postId.includes('_') ? ',shares' : ''}`);
    const out = { likes: d.likes?.summary?.total_count ?? null, comments: d.comments?.summary?.total_count ?? null, shares: d.shares?.count ?? 0, impressions: null, clicks: null };
    // Views and clicks aren't available for every post type or permission level.
    for (const [field, metric] of [['impressions', 'post_media_view'], ['clicks', 'post_clicks']]) {
      try { out[field] = (await api.get(`${postId}/insights?metric=${metric}`)).data?.[0]?.values?.[0]?.value ?? null; } catch { /* leave null */ }
    }
    return out;
  },
};

// ---------------------------------------------------------------- Instagram

const igRules = {
  captionMax: 2200,
  maxHashtags: 30,
  mediaRequired: true,
  mixedMedia: true,
  maxMedia: 10,
  image: { types: ['image/jpeg'], maxMB: 8, minRatio: 4 / 5, maxRatio: 1.91 },
  video: { types: ['video/mp4', 'video/quicktime'], maxMB: 300, minSeconds: 3, maxSeconds: 900, minRatio: 0.01, maxRatio: 10 },
};

async function igReady(api, id) {
  for (let i = 0; i < 24; i++) {
    const { status_code: status, status: detail } = await api.get(`${id}?fields=status_code,status`);
    if (status === 'FINISHED') return;
    if (status === 'ERROR' || status === 'EXPIRED') throw new PublishError('permanent', `Instagram could not process the media: ${detail || status}`);
    await sleep(5000);
  }
  throw new PublishError('transient', 'Instagram is still processing the media.');
}

export const instagram = {
  id: 'instagram',
  label: 'Instagram Business',
  rules: igRules,
  manualUrl: () => 'https://www.instagram.com/',
  configured,
  validateMedia: (content) => validateContent(igRules, content),
  authorizeUrl: authorizeUrl(['pages_show_list', 'pages_read_engagement', 'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights']),
  async connect(args) {
    const list = (await pages(args)).filter((p) => p.instagram_business_account);
    if (!list.length) throw new PublishError('permanent', 'No Instagram Business account found. Link it to a Facebook Page you manage, then connect again.');
    return list.map((p) => ({
      externalId: p.instagram_business_account.id, name: `@${p.instagram_business_account.username}`,
      profileUrl: `https://www.instagram.com/${p.instagram_business_account.username}/`, accessToken: p.access_token, refreshToken: null, expiresAt: null,
    }));
  },
  refreshToken: () => null,
  async publishPost({ env, account, token, caption, media }) {
    const api = client(env, token, 'Instagram');
    const ig = account.external_id;
    const container = async (m, extra) => {
      const { id } = await api.post(`${ig}/media`, { ...(isVideo(m) ? { media_type: extra.is_carousel_item ? 'VIDEO' : 'REELS', video_url: m.url } : { image_url: m.url }), ...extra });
      await igReady(api, id);
      return id;
    };
    let creation;
    if (media.length === 1) creation = await container(media[0], { caption });
    else {
      const children = [];
      for (const m of media) children.push(await container(m, { is_carousel_item: true }));
      creation = (await api.post(`${ig}/media`, { media_type: 'CAROUSEL', children, caption })).id;
      await igReady(api, creation);
    }
    const { id } = await api.post(`${ig}/media_publish`, { creation_id: creation }, true);
    // The post is live now: a failure from here on must not count as a failed publish.
    const url = await api.get(`${id}?fields=permalink`).then((r) => r.permalink, () => account.profile_url);
    return { id, url };
  },
  async fetchAnalytics({ env, token, postId }) {
    const { data = [] } = await client(env, token, 'Instagram').get(`${postId}/insights?metric=views,likes,comments,shares`);
    const get = (name) => { const m = data.find((d) => d.name === name); return m?.values?.[0]?.value ?? m?.total_value?.value ?? null; };
    return { likes: get('likes'), comments: get('comments'), shares: get('shares'), impressions: get('views'), clicks: null };
  },
};
