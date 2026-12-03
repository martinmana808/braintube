import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** False when the build has no Supabase keys (for example a fresh checkout without `.env`). */
export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// createClient throws on an empty URL. That happens at import time, before React
// can render anything, so the page would stay blank. Use an unreachable
// placeholder instead: the demo (?demo) never calls Supabase, and App shows a
// "not configured" screen for everything else.
export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : createClient('http://supabase.invalid', 'not-configured', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
