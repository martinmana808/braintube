import { afterEach, describe, expect, it, vi } from 'vitest';

// The browser Supabase client is created at import time. Without keys it used to
// throw ("supabaseUrl is required") before React rendered, leaving a blank page.

async function load(env) {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', env.url ?? '');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', env.key ?? '');
  return import('../src/lib/supabase.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('browser supabase client', () => {
  it('imports without keys and reports it is not configured', async () => {
    const mod = await load({});
    expect(mod.supabaseConfigured).toBe(false);
    expect(mod.supabase).toBeTruthy();
  });

  it('is not configured when only one of the two keys is set', async () => {
    expect((await load({ url: 'https://example.supabase.co' })).supabaseConfigured).toBe(false);
    expect((await load({ key: 'anon' })).supabaseConfigured).toBe(false);
  });

  it('is configured when both keys are set', async () => {
    const mod = await load({ url: 'https://example.supabase.co', key: 'anon-key' });
    expect(mod.supabaseConfigured).toBe(true);
  });
});
