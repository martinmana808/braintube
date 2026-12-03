import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { supabase, supabaseConfigured } from './lib/supabase';
import { AppProvider } from './data/AppProvider';
import { DEMO_USER, IS_DEMO } from './data/demo';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { LogoMark } from './components/ui/Logo';

function useSession() {
  const [state, setState] = useState({ loading: !IS_DEMO && supabaseConfigured, session: null });
  useEffect(() => {
    if (IS_DEMO || !supabaseConfigured) return undefined;
    supabase.auth.getSession().then(({ data }) => setState({ loading: false, session: data.session }));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => setState({ loading: false, session }));
    return () => subscription.unsubscribe();
  }, []);
  return state;
}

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
        <Route path="/login" element={loading ? <Splash /> : session ? <Navigate to="/" replace /> : <Login />} />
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
