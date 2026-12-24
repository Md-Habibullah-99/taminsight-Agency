/** Encryption at rest for platform tokens (AES-256-GCM), and random secrets. */
import { HttpError } from '../http.js';

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(env) {
  const secret = String(env.SOCIAL_TOKEN_KEY || '').trim();
  if (secret.length < 32) throw new HttpError(503, 'Set the SOCIAL_TOKEN_KEY secret (32+ random characters) before connecting accounts.');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** `context` ties the ciphertext to one account, so a value copied to another row won't decrypt. */
export async function encryptToken(env, text, context) {
  if (!text) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, await aesKey(env), enc.encode(text));
  return `v1.${b64(iv)}.${b64(data)}`;
}

export async function decryptToken(env, value, context) {
  if (!value) return null;
  const [version, iv, data] = value.split('.');
  if (version !== 'v1') throw new Error('Unknown token format.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(context) }, await aesKey(env), unb64(data));
  return new TextDecoder().decode(plain);
}

export const tokenContext = (a, kind) => `${a.workspace_id}:${a.platform}:${a.external_id}:${kind}`;

/** 256 random bits, URL-safe. Unguessable, so a fast hash is enough when storing it. */
export function randomToken(bytes = 32) {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** PKCE S256 challenge. */
export async function pkceChallenge(verifier) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(verifier))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
