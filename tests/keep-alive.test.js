import { describe, expect, it, vi } from 'vitest';
import { createKeepAliveHandler } from '../netlify/functions/keep-alive.js';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig';
const quietLog = { info: vi.fn(), error: vi.fn() };

const okFetch = () => vi.fn(async () => ({ ok: true, status: 200 }));

describe('keep-alive', () => {
  it('queries the channels table through the REST API', async () => {
    const fetchImpl = okFetch();
    const run = createKeepAliveHandler({ env: { VITE_SUPABASE_URL: 'https://x.supabase.co/', VITE_SUPABASE_ANON_KEY: JWT }, fetchImpl, log: quietLog });
    const res = await run();
    expect(res.statusCode).toBe(200);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/rest/v1/channels?select=id&limit=1');
    expect(init.headers).toEqual({ apikey: JWT, Authorization: `Bearer ${JWT}` });
  });

  it('prefers the server URL and the service role key', async () => {
    const fetchImpl = okFetch();
    const env = { SUPABASE_URL: 'https://server.supabase.co', VITE_SUPABASE_URL: 'https://browser.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_abc', VITE_SUPABASE_ANON_KEY: JWT };
    await createKeepAliveHandler({ env, fetchImpl, log: quietLog })();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url.startsWith('https://server.supabase.co/')).toBe(true);
    // New-style sb_ keys are not JWTs, so they must not go in Authorization.
    expect(init.headers).toEqual({ apikey: 'sb_secret_abc' });
  });

  it('fails clearly when not configured', async () => {
    const fetchImpl = okFetch();
    const res = await createKeepAliveHandler({ env: {}, fetchImpl, log: quietLog })();
    expect(res.statusCode).toBe(500);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports an error status from Supabase', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503 }));
    const res = await createKeepAliveHandler({ env: { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: JWT }, fetchImpl, log: quietLog })();
    expect(res).toEqual({ statusCode: 502, body: 'supabase answered 503' });
  });

  it('reports an unreachable project (paused projects do not resolve)', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const res = await createKeepAliveHandler({ env: { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: JWT }, fetchImpl, log: quietLog })();
    expect(res).toEqual({ statusCode: 502, body: 'supabase unreachable' });
  });
});
