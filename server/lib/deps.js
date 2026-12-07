// Real dependencies for the server functions, built lazily on the first
// request so that importing a function module never needs env vars (tests).

import allowedTags from '../../src/config/tags.json' with { type: 'json' };
import { createAuthenticator, shareTokenConsumer } from './auth.js';
import { getAuth, sessionUserId } from './betterAuth.js';
import { createDb } from './db.js';
import { createPageFetcher } from './page.js';
import { getPool, makeQuery } from './pg.js';
import { createTagger } from './tagger.js';
import { createYouTubeClient } from './youtube.js';

// Time budget per request. Vercel allows 300 s, but the iPhone Shortcut and the
// Add dialog wait for the answer, so slow extras (tags) give up after this.
export const FUNCTION_DEADLINE_MS = 20000;

let cached;

export function buildDeps(env = process.env) {
  if (cached) return cached;
  const query = makeQuery(getPool(env));
  const betterAuth = getAuth(env);
  const fetchPage = createPageFetcher();
  cached = {
    query,
    auth: createAuthenticator({
      consumeShareToken: shareTokenConsumer(query),
      getSessionUserId: (headers) => sessionUserId(betterAuth, headers),
    }),
    db: createDb(query),
    fetchPage,
    youtube: createYouTubeClient({ apiKey: env.YOUTUBE_API_KEY || env.VITE_YOUTUBE_API_KEY, fetchPage }),
    tagger: createTagger({ apiKey: env.GROQ_API_KEY || env.VITE_GROQ_API_KEY, allowedTags }),
    now: () => Date.now(),
    deadlineMs: FUNCTION_DEADLINE_MS,
    log: console,
  };
  return cached;
}
