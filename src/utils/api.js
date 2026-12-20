// Base URL of the backend. Empty = same origin (the Worker serves /api/* next to the site).
const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

/** Calls the backend and returns parsed JSON; throws an Error with the server's message on failure. */
export async function api(path, { body, ...options } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }), ...options.headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.fields = data.fields;
    throw error;
  }
  return data;
}
