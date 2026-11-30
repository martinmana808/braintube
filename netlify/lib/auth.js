// Authentication for the Netlify functions.
//
// Two kinds of bearer credentials are accepted:
//   * Share tokens ("bt_" + base64url) created in Settings → Share from iPhone.
//     Only the lowercase hex SHA-256 of the FULL token (prefix included) is
//     stored; the consume_share_token RPC validates it and applies the
//     per-token rate limit atomically.
//   * A Supabase user access token (JWT) from the signed-in web app.
//     No rate limit for these.

import { createHash } from 'node:crypto';

export const SHARE_TOKEN_RE = /^bt_[A-Za-z0-9_-]{32,}$/;

export const sha256Hex = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex');

export function getBearer(headers = {}) {
  const raw = headers.authorization || headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(raw).trim());
  return match ? match[1].trim() : null;
}

const deny = (status, message) => ({ ok: false, status, message });

/**
 * createAuthenticator({ admin, rateLimit }) -> authenticate(headers, { allowShareTokens })
 * resolves to { ok: true, userId, via: 'token' | 'jwt', tokenId? }
 *          or { ok: false, status: 401 | 429, message }
 */
export function createAuthenticator({ admin, rateLimit = 60 }) {
  return async function authenticate(headers, { allowShareTokens = true } = {}) {
    const credential = getBearer(headers);
    if (!credential) return deny(401, 'Invalid token');

    if (credential.startsWith('bt_')) {
      if (!allowShareTokens) return deny(401, 'Sign in to BrainTube to use this');
      if (!SHARE_TOKEN_RE.test(credential)) return deny(401, 'Invalid token');

      // p_window keeps its SQL default (1 hour); only the limit is passed.
      const { data, error } = await admin.rpc('consume_share_token', {
        p_token_hash: sha256Hex(credential),
        p_limit: rateLimit,
      });
      if (error) throw new Error(`Token check failed: ${error.message}`);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) return deny(401, 'Invalid token');
      if (row.is_revoked) return deny(401, 'This token was revoked');
      if (!row.is_allowed) return deny(429, 'Too many requests. Try again in a few minutes');
      return { ok: true, userId: row.token_user_id, via: 'token', tokenId: row.token_id };
    }

    const { data, error } = await admin.auth.getUser(credential);
    if (error || !data?.user?.id) return deny(401, 'Invalid token');
    return { ok: true, userId: data.user.id, via: 'jwt' };
  };
}
