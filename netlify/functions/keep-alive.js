// Daily ping that keeps the free Supabase project awake.
//
// Supabase pauses a free project after 7 days without activity, which took
// BrainTube offline from about March to December 2026. The GitHub Action that
// used to ping it stopped running on its own (GitHub disables scheduled
// workflows in repos with no commits for 60 days). This function runs on
// Netlify's schedule instead (see netlify.toml), on published deploys only,
// so it keeps going whether or not the repo changes.

const TIMEOUT_MS = 8000;

/** Legacy Supabase keys are JWTs; the newer sb_… keys go in `apikey` only. */
const isJwt = (key) => key.split('.').length === 3;

export function createKeepAliveHandler({ env = process.env, fetchImpl = fetch, log = console } = {}) {
  return async () => {
    const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    // The service role key reads a real row (past RLS); the anon key still runs a query.
    const key = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
      log.error('keep-alive: SUPABASE_URL / VITE_SUPABASE_URL or a Supabase key is missing');
      return { statusCode: 500, body: 'not configured' };
    }

    const headers = { apikey: key };
    if (isJwt(key)) headers.Authorization = `Bearer ${key}`;

    try {
      const res = await fetchImpl(`${url}/rest/v1/channels?select=id&limit=1`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        log.error(`keep-alive: Supabase answered ${res.status}`);
        return { statusCode: 502, body: `supabase answered ${res.status}` };
      }
      log.info('keep-alive: Supabase is awake');
      return { statusCode: 200, body: 'ok' };
    } catch (err) {
      log.error(`keep-alive: Supabase unreachable: ${err.message}`);
      return { statusCode: 502, body: 'supabase unreachable' };
    }
  };
}

export const handler = createKeepAliveHandler();
