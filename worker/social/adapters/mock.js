/**
 * Fake platform for testing the whole flow without API keys. Put one of these in the caption:
 *   [mock:flaky]    fails twice with a temporary error, then works
 *   [mock:fail]     permanent error (rejected media)
 *   [mock:timeout]  unclear result (may already be live)
 *   [mock:auth]     the platform rejects the token
 */
import { PublishError, expiresIn, validateContent } from './base.js';

const rules = {
  captionMax: 500,
  maxMedia: 4,
  image: { types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxMB: 10, minRatio: 0.5, maxRatio: 2 },
  video: { types: ['video/mp4', 'video/quicktime'], maxMB: 100, maxSeconds: 60 },
};

export default {
  id: 'mock',
  label: 'Mock (testing)',
  rules,
  manualUrl: () => 'https://example.com/',
  configured: (env) => env.SOCIAL_MOCK === 'true',
  validateMedia: (content) => validateContent(rules, content),
  // Tokens last one minute, so every publish exercises the refresh step.
  newTokens: () => ({ accessToken: `mock-${crypto.randomUUID()}`, refreshToken: `mock-refresh-${crypto.randomUUID()}`, expiresAt: expiresIn(60) }),
  async refreshToken({ refreshToken }) {
    if (!refreshToken?.startsWith('mock-refresh-')) throw new PublishError('auth', 'Mock: bad refresh token.');
    return this.newTokens();
  },
  async publishPost({ token, caption, attempt }) {
    if (!token?.startsWith('mock-')) throw new PublishError('auth', 'Mock: bad access token.');
    if (caption.includes('[mock:flaky]') && attempt < 3) throw new PublishError('transient', 'Mock (503): temporary outage.');
    if (caption.includes('[mock:fail]')) throw new PublishError('permanent', 'Mock (400): media rejected.');
    if (caption.includes('[mock:timeout]')) throw new PublishError('unknown', 'Mock didn\'t answer in time, so the post may or may not be live.');
    if (caption.includes('[mock:auth]')) throw new PublishError('auth', 'Mock (401): token revoked.');
    const id = `mock_${crypto.randomUUID().slice(0, 8)}`;
    return { id, url: `https://example.com/${id}` };
  },
  async fetchAnalytics() {
    const n = (max) => Math.floor(Math.random() * max);
    return { likes: n(200), comments: n(40), shares: n(30), impressions: 500 + n(5000), clicks: n(120) };
  },
};
