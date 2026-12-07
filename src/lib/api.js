export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = data?.code;
  }
}

/**
 * Calls one of our server functions (/api/*). Signed in through the session
 * cookie, which the browser sends by itself. A 401 comes back as
 * ApiError with code 'NO_SESSION'.
 */
export async function apiFetch(path, { method = 'POST', body } = {}) {
  const response = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON body (e.g. the function is not running locally).
  }
  if (!response.ok || data.ok === false) {
    const fallback =
      response.status === 404 ? 'BrainTube functions are not running (use `vercel dev`).' : `Request failed (${response.status})`;
    if (response.status === 401) {
      throw new ApiError('You are signed out. Sign in again.', 401, { ...data, code: 'NO_SESSION' });
    }
    throw new ApiError(data.message || fallback, response.status, data);
  }
  return data;
}

/** Same endpoint the iOS Shortcut uses. action: inspect | save_item | follow_source | both */
export const shareLink = ({ input, action, note }) => apiFetch('share', { body: { input, action, note } });

/** Ask the server to (re)tag saved items still waiting for AI tags. */
export const retagPending = (options = {}) => apiFetch('retag', { body: options });

/** True for errors caused by being offline / the request never reaching the server. */
export function isNetworkError(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error) return false;
  if (error instanceof ApiError) return false;
  const message = String(error.message || error);
  return error.name === 'TypeError' || /failed to fetch|networkerror|load failed|network request failed/i.test(message);
}
