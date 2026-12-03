import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = data?.code;
  }
}

/** POST to one of our Netlify Functions, authenticated with the Supabase session. */
async function post(path, body) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new ApiError('You are signed out. Sign in again.', 401, { code: 'NO_SESSION' });

  const response = await fetch(`/.netlify/functions/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body ?? {}),
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON body (e.g. the function is not running locally).
  }
  if (!response.ok || data.ok === false) {
    const fallback =
      response.status === 404 ? 'BrainTube functions are not running (use `netlify dev`).' : `Request failed (${response.status})`;
    throw new ApiError(data.message || fallback, response.status, data);
  }
  return data;
}

/** Same endpoint the iOS Shortcut uses. action: inspect | save_item | follow_source | both */
export const shareLink = ({ input, action, note }) => post('share', { input, action, note });

/** Ask the server to (re)tag saved items still waiting for AI tags. */
export const retagPending = (options = {}) => post('retag', options);

/** True for errors caused by being offline / the request never reaching the server. */
export function isNetworkError(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error) return false;
  if (error instanceof ApiError) return false;
  const message = String(error.message || error);
  return error.name === 'TypeError' || /failed to fetch|networkerror|load failed|network request failed/i.test(message);
}
