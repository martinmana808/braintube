// Real dependencies for the server functions, built lazily on the first
// request so that importing a function module never needs env vars (tests).

import allowedTags from '../../src/config/tags.json' with { type: 'json' };
import { createAuthenticator } from './auth.js';
import { createDb } from './db.js';
import { createPageFetcher } from './page.js';
import { getAdminClient } from './supabaseAdmin.js';
import { createTagger } from './tagger.js';
import { createYouTubeClient } from './youtube.js';

// Time budget per request. Vercel allows 300 s, but the iPhone Shortcut and the
// Add dialog wait for the answer, so slow extras (tags) give up after this.
export const FUNCTION_DEADLINE_MS = 20000;

let cached;

export function buildDeps(env = process.env) {
  if (cached) return cached;
  const admin = getAdminClient(env);
  const fetchPage = createPageFetcher();
  cached = {
    auth: createAuthenticator({ admin }),
    db: createDb(admin),
    fetchPage,
    youtube: createYouTubeClient({ apiKey: env.YOUTUBE_API_KEY || env.VITE_YOUTUBE_API_KEY, fetchPage }),
    tagger: createTagger({ apiKey: env.GROQ_API_KEY || env.VITE_GROQ_API_KEY, allowedTags }),
    now: () => Date.now(),
    deadlineMs: FUNCTION_DEADLINE_MS,
    log: console,
  };
  return cached;
}
