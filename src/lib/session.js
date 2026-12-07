// Who is signed in (Better Auth, Google).
//
// The session itself is an httpOnly cookie the page can't read. So that the
// app still opens offline, the signed-in user ({ id, email, name, image }) is
// also kept in localStorage: the app opens from it right away and checks with
// the server in the background once there is a connection.

import { createAuthClient } from 'better-auth/client';
import { readJSON, writeJSON } from './storage';

export const authClient = createAuthClient({ basePath: '/api/auth' });

const USER_KEY = 'bt:v2:user';
const SIGN_OUT_PENDING_KEY = 'bt:v2:sign-out-pending';

const listeners = new Set();

export const readCachedUser = () => {
  const user = readJSON(USER_KEY, null);
  return user?.id ? user : null;
};

export const hasCachedSession = () => Boolean(readCachedUser());

function setUser(user) {
  const current = readCachedUser();
  if (user) writeJSON(USER_KEY, user);
  else {
    try {
      localStorage.removeItem(USER_KEY);
    } catch {
      // storage unavailable
    }
  }
  if (current?.id !== user?.id) listeners.forEach((fn) => fn(user));
}

/** Calls fn(user | null) when the signed-in user changes. Returns an unsubscribe function. */
export function onUserChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const toUser = (u) => ({ id: u.id, email: u.email || '', name: u.name || '', image: u.image || null });

/**
 * Asks the server who is signed in and returns that user (or null). Offline,
 * or when the server is in trouble, it keeps the user we already had.
 */
export async function checkSession() {
  if (readJSON(SIGN_OUT_PENDING_KEY, false)) {
    // Signed out while offline: finish it now, so the cookie doesn't sign us back in.
    try {
      const { error } = await authClient.signOut();
      if (!error) localStorage.removeItem(SIGN_OUT_PENDING_KEY);
    } catch {
      // still offline
    }
    setUser(null);
    return null;
  }

  let result;
  try {
    result = await authClient.getSession();
  } catch {
    return readCachedUser();
  }
  const { data, error } = result || {};
  if (error) {
    if (error.status === 401) {
      setUser(null);
      return null;
    }
    return readCachedUser();
  }
  const user = data?.user ? toUser(data.user) : null;
  setUser(user);
  return user;
}

/** Sends the browser to Google, then back to the app. */
export async function signInWithGoogle() {
  const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/login' });
  if (error) throw new Error(error.message || "Couldn't start the Google sign-in");
}

/** Signs out here and on the server (or, offline, as soon as the connection is back). */
export async function signOut() {
  setUser(null);
  try {
    const { error } = await authClient.signOut();
    if (error) throw error;
  } catch {
    writeJSON(SIGN_OUT_PENDING_KEY, true);
  }
}

/** The server said the session is gone (expired, or signed out elsewhere). */
export const sessionLost = () => setUser(null);
