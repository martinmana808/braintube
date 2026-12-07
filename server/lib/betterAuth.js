// Sign-in (Better Auth): Google, sessions in an httpOnly cookie, users and
// sessions stored in the same Neon database as everything else.
//
// Routes live under /api/auth/* (api/auth.js). Needs these env vars:
//   BETTER_AUTH_SECRET    random string, at least 32 characters
//   BETTER_AUTH_URL       the app's address, e.g. https://braintube.vercel.app
//   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET   (Google Cloud → Credentials)

import { betterAuth } from 'better-auth';
import { ConfigError, getPool } from './pg.js';

const DAY_S = 24 * 60 * 60;

export function buildAuthOptions(env, database) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, prompt: 'select_account' } }
      : {};
  return {
    appName: 'BrainTube',
    database,
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: google,
    // People copied over from Supabase already have a user row with their
    // email: signing in with Google attaches to it instead of making a new one.
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    // A personal app: stay signed in for 60 days, renewed while you use it.
    // No cookie cache: every request checks the session in the database, so
    // signing out ends it at once.
    session: { expiresIn: 60 * DAY_S, updateAge: DAY_S },
    telemetry: { enabled: false },
  };
}

let cached;

export function getAuth(env = process.env) {
  if (cached) return cached;
  if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL) {
    throw new ConfigError('BETTER_AUTH_SECRET and BETTER_AUTH_URL must be set');
  }
  cached = betterAuth(buildAuthOptions(env, getPool(env)));
  return cached;
}

/** The signed-in user's id from the request's session cookie, or null. */
export async function sessionUserId(auth, headers) {
  const pairs = Object.entries(headers || {}).filter(([, value]) => typeof value === 'string');
  const session = await auth.api.getSession({ headers: new Headers(pairs) });
  return session?.user?.id ?? null;
}
