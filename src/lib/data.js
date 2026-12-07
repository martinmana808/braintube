// The app's data on the server (Neon, through /api/data). Only the signed-in
// user's rows; the server scopes every read and write to the session.

import { apiFetch } from './api';

/** Everything the app shows: { categories, channels, videoMetadata, savedItems }. */
export const pullAll = () => apiFetch('data', { method: 'GET' });

/**
 * One write. op: { type: 'insert' | 'upsert' | 'update' | 'delete', table,
 * values?, match?, onConflict?, ignoreDuplicates? }. Resolves to the rows written.
 */
export const mutate = (op) =>
  apiFetch('data', {
    body: {
      type: op.type,
      table: op.table,
      values: op.values,
      match: op.match,
      onConflict: op.onConflict,
      ignoreDuplicates: op.ignoreDuplicates,
    },
  }).then((data) => data.rows || []);

/** Settings → Share from iPhone: the user's tokens (never the token itself). */
export const listShareTokens = () => apiFetch('data?table=share_tokens', { method: 'GET' }).then((data) => data.rows || []);
