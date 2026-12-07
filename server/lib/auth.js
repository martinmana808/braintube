// Authentication for the server functions.
//
// Two kinds of credentials are accepted:
//   * Share tokens ("bt_" + base64url) created in Settings → Share from iPhone,
//     sent as `Authorization: Bearer bt_…`. Only the lowercase hex SHA-256 of
//     the FULL token (prefix included) is stored; consume_share_token() checks
//     it and applies the per-token rate limit atomically.
//   * The web app's session cookie (Better Auth). No rate limit for these.

import { createHash } from 'node:crypto';

export const SHARE_TOKEN_RE = /^bt_[A-Za-z0-9_-]{32,}$/;

export const sha256Hex = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex');

export function getBearer(headers = {}) {
  const raw = headers.authorization || headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(raw).trim());
  return match ? match[1].trim() : null;
}

const deny = (status, message) => ({ ok: false, status, message });

/** consume_share_token() through a query(sql, params) -> rows function. */
export const shareTokenConsumer = (query) => async (tokenHash, limit) => {
  const rows = await query('select * from consume_share_token($1, $2)', [tokenHash, limit]);
  return rows[0] ?? null;
};

/**
 * createAuthenticator({ consumeShareToken, getSessionUserId, rateLimit })
 *   -> authenticate(headers, { allowShareTokens })
 * resolves to { ok: true, userId, via: 'token' | 'session', tokenId? }
 *          or { ok: false, status: 401 | 429, message }
 *
 * consumeShareToken(tokenHash, limit) -> { token_id, token_user_id, is_revoked, is_allowed } | null
 * getSessionUserId(headers) -> user id from the session cookie, or null
 */
export function createAuthenticator({ consumeShareToken, getSessionUserId, rateLimit = 60 }) {
  return async function authenticate(headers, { allowShareTokens = true } = {}) {
    const credential = getBearer(headers);

    if (credential) {
      if (!credential.startsWith('bt_')) return deny(401, 'Invalid token');
      if (!allowShareTokens) return deny(401, 'Sign in to BrainTube to use this');
      if (!SHARE_TOKEN_RE.test(credential)) return deny(401, 'Invalid token');

      let row;
      try {
        row = await consumeShareToken(sha256Hex(credential), rateLimit);
      } catch (error) {
        throw new Error(`Token check failed: ${error.message}`);
      }
      if (!row) return deny(401, 'Invalid token');
      if (row.is_revoked) return deny(401, 'This token was revoked');
      if (!row.is_allowed) return deny(429, 'Too many requests. Try again in a few minutes');
      return { ok: true, userId: row.token_user_id, via: 'token', tokenId: row.token_id };
    }

    const userId = await getSessionUserId(headers);
    if (!userId) return deny(401, 'Invalid token');
    return { ok: true, userId, via: 'session' };
  };
}
