/**
 * LinkedIn. Personal profiles work with the self-serve products "Sign In with LinkedIn using
 * OpenID Connect" and "Share on LinkedIn". Company pages also need the Community Management API
 * (LinkedIn must approve it); then set LINKEDIN_ORG_ACCESS="true" and reconnect.
 */
import { PublishError, expiresIn, form, isVideo, jsonBody, platformFetch, readMedia, sleep, validateContent } from './base.js';

const API = 'https://api.linkedin.com';
const rules = {
  captionMax: 3000,
  maxMedia: 20,
  image: { types: ['image/jpeg', 'image/png', 'image/gif'], maxMB: 20, maxPixels: 36_152_320 },
  video: { types: ['video/mp4'], maxMB: 500, minSeconds: 3, maxSeconds: 1800, minRatio: 1 / 2.4, maxRatio: 2.4 },
};
const orgAccess = (env) => env.LINKEDIN_ORG_ACCESS === 'true';
const headers = (env, token) => ({
  authorization: `Bearer ${token}`,
  'LinkedIn-Version': env.LINKEDIN_VERSION || '202611',
  'X-Restli-Protocol-Version': '2.0.0',
});
const call = (url, init, options) => platformFetch('LinkedIn', url, init, options);

/** The "commentary" field is LinkedIn's Little Text format: reserved characters need a backslash. */
export const escapeCommentary = (text) => text.replace(/[\\|{}@[\]()<>*_~]/g, '\\$&');

async function tokens(env, params) {
  const data = await (await call('https://www.linkedin.com/oauth/v2/accessToken', form({
    ...params, client_id: env.LINKEDIN_CLIENT_ID, client_secret: env.LINKEDIN_CLIENT_SECRET,
  }))).json();
  return { accessToken: data.access_token, refreshToken: data.refresh_token || null, expiresAt: expiresIn(data.expires_in) };
}

async function uploadImage(env, h, ownerUrn, m) {
  const { value } = await (await call(`${API}/rest/images?action=initializeUpload`, jsonBody({ initializeUploadRequest: { owner: ownerUrn } }, h))).json();
  await call(value.uploadUrl, { method: 'PUT', headers: { authorization: h.authorization, 'content-type': m.mime }, body: await readMedia(env, m) });
  return value.image;
}

async function uploadVideo(env, h, ownerUrn, m) {
  const { value } = await (await call(`${API}/rest/videos?action=initializeUpload`, jsonBody({
    initializeUploadRequest: { owner: ownerUrn, fileSizeBytes: m.size, uploadCaptions: false, uploadThumbnail: false },
  }, h))).json();
  const parts = [];
  for (const part of value.uploadInstructions) {
    const body = await readMedia(env, m, { offset: part.firstByte, length: part.lastByte - part.firstByte + 1 });
    const res = await call(part.uploadUrl, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body });
    parts.push((res.headers.get('etag') || '').replace(/"/g, ''));
  }
  await call(`${API}/rest/videos?action=finalizeUpload`, jsonBody({
    finalizeUploadRequest: { video: value.video, uploadToken: value.uploadToken || '', uploadedPartIds: parts },
  }, h));
  for (let i = 0; i < 12; i++) {
    const { status } = await (await call(`${API}/rest/videos/${encodeURIComponent(value.video)}`, { headers: h })).json();
    if (status === 'AVAILABLE') return value.video;
    if (status === 'PROCESSING_FAILED') throw new PublishError('permanent', 'LinkedIn could not process the video.');
    await sleep(5000);
  }
  throw new PublishError('transient', 'LinkedIn is still processing the video.');
}

export default {
  id: 'linkedin',
  label: 'LinkedIn',
  rules,
  manualUrl: (caption) => `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(caption)}`,
  configured: (env) => !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET),
  validateMedia: (content) => validateContent(rules, content),

  authorizeUrl({ env, state, redirectUri }) {
    const scope = ['openid', 'profile', 'w_member_social', ...(orgAccess(env) ? ['w_organization_social', 'r_organization_social', 'rw_organization_admin'] : [])];
    return `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({
      response_type: 'code', client_id: env.LINKEDIN_CLIENT_ID, redirect_uri: redirectUri, state, scope: scope.join(' '),
    })}`;
  },

  async connect({ env, code, redirectUri }) {
    const t = await tokens(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
    const me = await (await call(`${API}/v2/userinfo`, { headers: { authorization: `Bearer ${t.accessToken}` } })).json();
    const accounts = [{ externalId: `urn:li:person:${me.sub}`, name: me.name || 'LinkedIn profile', profileUrl: 'https://www.linkedin.com/in/me/', ...t }];
    if (orgAccess(env)) {
      const h = headers(env, t.accessToken);
      const { elements = [] } = await (await call(`${API}/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED`, { headers: h })).json();
      for (const { organization } of elements.slice(0, 20)) {
        const org = await (await call(`${API}/rest/organizations/${organization.split(':').pop()}`, { headers: h })).json();
        accounts.push({
          externalId: organization, name: org.localizedName || organization, ...t,
          profileUrl: org.vanityName ? `https://www.linkedin.com/company/${org.vanityName}/` : '',
        });
      }
    }
    return accounts;
  },

  // Only apps LinkedIn approved for it get refresh tokens; others reconnect about every 60 days.
  refreshToken: ({ env, refreshToken }) => (refreshToken ? tokens(env, { grant_type: 'refresh_token', refresh_token: refreshToken }) : null),

  async publishPost({ env, account, token, caption, media }) {
    const h = headers(env, token);
    const author = account.external_id;
    let content;
    if (media.length && isVideo(media[0])) {
      content = { media: { id: await uploadVideo(env, h, author, media[0]), title: media[0].file_name || 'Video' } };
    } else if (media.length) {
      const ids = [];
      for (const m of media) ids.push(await uploadImage(env, h, author, m));
      content = ids.length === 1 ? { media: { id: ids[0] } } : { multiImage: { images: ids.map((id) => ({ id })) } };
    }
    const res = await call(`${API}/rest/posts`, jsonBody({
      author,
      commentary: escapeCommentary(caption),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      ...(content && { content }),
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }, h), { creates: true });
    const id = res.headers.get('x-restli-id') || res.headers.get('x-linkedin-id') || '';
    return { id, url: id ? `https://www.linkedin.com/feed/update/${id}/` : '' };
  },

  // LinkedIn only reports statistics for company pages here.
  async fetchAnalytics({ env, account, token, postId }) {
    if (!account.external_id.startsWith('urn:li:organization:')) return null;
    const list = postId.includes(':ugcPost:') ? 'ugcPosts' : 'shares';
    const url = `${API}/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(account.external_id)}&${list}=List(${encodeURIComponent(postId)})`;
    const { elements = [] } = await (await call(url, { headers: headers(env, token) })).json();
    const s = elements[0]?.totalShareStatistics;
    if (!s) return null;
    return { likes: s.likeCount ?? null, comments: s.commentCount ?? null, shares: s.shareCount ?? null, impressions: s.impressionCount ?? null, clicks: s.clickCount ?? null };
  },
};
