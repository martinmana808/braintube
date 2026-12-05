import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { supabase, supabaseConfigured } from './lib/supabase';
import { readJSON } from './lib/storage';
import { importWithReload } from './lib/importWithReload';
import { AppProvider } from './data/AppProvider';
import { DEMO_USER, IS_DEMO } from './data/demo';
import { Dashboard } from './pages/Dashboard';
import { LogoMark } from './components/ui/Logo';

/**
 * The session supabase-js keeps in localStorage. Opened offline more than an
 * hour after the last visit, the access token has expired and can't be
 * refreshed, so getSession() answers "no session" even though the user never
 * signed out. supabase-js only deletes the stored session when it is truly
 * invalid (or on sign out), so while it's still there we can open the app from
 * the local cache. It refreshes itself once the connection is back.
 */
function storedSession() {
  const stored = readJSON(supabase.auth.storageKey, null);
  return stored?.user?.id ? stored : null;
}

function useSession() {
  // Open straight from the stored session when there is one: offline, supabase-js
  // keeps retrying the token refresh for up to ~30 s before getSession() answers.
  // If the session turns out to be invalid it is removed and we land on Login.
  const [state, setState] = useState(() => {
    if (IS_DEMO || !supabaseConfigured) return { loading: false, session: null };
    const stored = storedSession();
    return { loading: !stored, session: stored };
  });
  useEffect(() => {
    if (IS_DEMO || !supabaseConfigured) return undefined;
    supabase.auth.getSession().then(({ data }) => setState({ loading: false, session: data.session ?? storedSession() }));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) =>
      setState({ loading: false, session: event === 'SIGNED_OUT' ? null : (session ?? storedSession()) }),
    );
    return () => subscription.unsubscribe();
  }, []);
  return state;
}

const Login = lazy(() => importWithReload(() => import('./pages/Login')).then((m) => ({ default: m.Login })));

function Splash() {
  return (
    <div className="flex h-dvh items-center justify-center bg-canvas">
      <LogoMark size={36} className="animate-pulse" />
    </div>
  );
}

/** Shown instead of a blank page when the build has no Supabase keys. */
function NotConfigured() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-pop">
        <LogoMark size={28} />
        <p className="mt-4 text-[15px] font-semibold text-zinc-900">BrainTube isn&apos;t configured</p>
        <p className="mt-1 text-[13px] text-zinc-500">
          This build has no Supabase keys. Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> to <code className="font-mono">.env</code> and restart. To look
          around without signing in, open <code className="font-mono">?demo</code> on the dev server.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const { loading, session } = useSession();

  if (IS_DEMO) {
    return (
      <AppProvider user={DEMO_USER}>
        <Dashboard />
      </AppProvider>
    );
  }

  if (!supabaseConfigured) return <NotConfigured />;

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            loading ? (
              <Splash />
            ) : session ? (
              <Navigate to="/" replace />
            ) : (
              <Suspense fallback={<Splash />}>
                <Login />
              </Suspense>
            )
          }
        />
        <Route
          path="*"
          element={
            loading ? (
              <Splash />
            ) : session ? (
              <AppProvider key={session.user.id} user={session.user}>
                <Dashboard />
              </AppProvider>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
