// Small HTTP helpers shared by the server handlers (Lambda-style; see web.js for the Vercel adapter).

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

export const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  body: JSON.stringify(body),
});

export const preflight = () => ({ statusCode: 204, headers: CORS_HEADERS, body: '' });

/** Parses a JSON request body. Returns { ok: true, value } or { ok: false }. */
export function parseJsonBody(event) {
  let raw = event?.body ?? '';
  if (event?.isBase64Encoded && raw) raw = Buffer.from(raw, 'base64').toString('utf8');
  if (!raw) return { ok: true, value: {} };
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? { ok: true, value } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Lower-cases header names (Vercel already does; tests may not). */
export const normalizeHeaders = (headers = {}) =>
  Object.fromEntries(Object.entries(headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
