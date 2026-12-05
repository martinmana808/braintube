// Daily ping that keeps the free Supabase project awake.
//
// Supabase pauses a free project after 7 days without activity, which took
// BrainTube offline from about March to December 2026. The GitHub Action that
// used to ping it stopped running on its own (GitHub disables scheduled
// workflows in repos with no commits for 60 days). Vercel runs this instead,
// from the `supabase-keep-alive` schedule in vercel.json (api/keep-alive.js),
// so it keeps going whether or not the repo changes.

const TIMEOUT_MS = 8000;

/** Legacy Supabase keys are JWTs; the newer sb_… keys go in `apikey` only. */
const isJwt = (key) => key.split('.').length === 3;

/**
 * Runs one small query against Supabase. Throws when it can't, so the run
 * shows up as failed in the schedule's execution history.
 */
export async function pingSupabase({ env = process.env, fetchImpl = fetch, log = console } = {}) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  // The service role key reads a real row (past RLS); the anon key still runs a query.
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('keep-alive: SUPABASE_URL / VITE_SUPABASE_URL or a Supabase key is missing');
  }

  const headers = { apikey: key };
  if (isJwt(key)) headers.Authorization = `Bearer ${key}`;

  let res;
  try {
    res = await fetchImpl(`${url}/rest/v1/channels?select=id&limit=1`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    // A paused project's hostname stops resolving, so this is what a pause looks like.
    throw new Error(`keep-alive: Supabase unreachable: ${err.message}`);
  }
  if (!res.ok) throw new Error(`keep-alive: Supabase answered ${res.status}`);
  log.info('keep-alive: Supabase is awake');
}
