import { describe, expect, it, vi } from 'vitest';
import { pingSupabase } from '../server/handlers/keep-alive.js';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig';
const quietLog = { info: vi.fn(), error: vi.fn() };

const okFetch = () => vi.fn(async () => ({ ok: true, status: 200 }));
const anonEnv = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: JWT };

describe('keep-alive', () => {
  it('queries the channels table through the REST API', async () => {
    const fetchImpl = okFetch();
    await pingSupabase({ env: { ...anonEnv, VITE_SUPABASE_URL: 'https://x.supabase.co/' }, fetchImpl, log: quietLog });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/rest/v1/channels?select=id&limit=1');
    expect(init.headers).toEqual({ apikey: JWT, Authorization: `Bearer ${JWT}` });
  });

  it('prefers the server URL and the service role key', async () => {
    const fetchImpl = okFetch();
    const env = { SUPABASE_URL: 'https://server.supabase.co', VITE_SUPABASE_URL: 'https://browser.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_abc', VITE_SUPABASE_ANON_KEY: JWT };
    await pingSupabase({ env, fetchImpl, log: quietLog });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url.startsWith('https://server.supabase.co/')).toBe(true);
    // New-style sb_ keys are not JWTs, so they must not go in Authorization.
    expect(init.headers).toEqual({ apikey: 'sb_secret_abc' });
  });

  it('fails clearly when not configured', async () => {
    const fetchImpl = okFetch();
    await expect(pingSupabase({ env: {}, fetchImpl, log: quietLog })).rejects.toThrow(/missing/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails on an error status from Supabase', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503 }));
    await expect(pingSupabase({ env: anonEnv, fetchImpl, log: quietLog })).rejects.toThrow('Supabase answered 503');
  });

  it('fails when the project is unreachable (paused projects do not resolve)', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(pingSupabase({ env: anonEnv, fetchImpl, log: quietLog })).rejects.toThrow('Supabase unreachable: fetch failed');
  });
});
