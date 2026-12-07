import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { checkSession, onUserChange, readCachedUser } from './lib/session';
import { importWithReload } from './lib/importWithReload';
import { AppProvider } from './data/AppProvider';
import { DEMO_USER, IS_DEMO } from './data/demo';
import { Dashboard } from './pages/Dashboard';
import { LogoMark } from './components/ui/Logo';

/**
 * The signed-in user. Opens straight from the user remembered on this device
 * (so the app works offline) and checks with the server in the background;
 * if the session turns out to be gone, we land on Login.
 */
function useSession() {
  const [state, setState] = useState(() => {
    if (IS_DEMO) return { loading: false, user: null };
    const user = readCachedUser();
    return { loading: !user, user };
  });
  useEffect(() => {
    if (IS_DEMO) return undefined;
    const unsubscribe = onUserChange((user) => setState({ loading: false, user }));
    checkSession().then((user) => setState({ loading: false, user }));
    return unsubscribe;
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

export default function App() {
  const { loading, user } = useSession();

  if (IS_DEMO) {
    return (
      <AppProvider user={DEMO_USER}>
        <Dashboard />
      </AppProvider>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            loading ? (
              <Splash />
            ) : user ? (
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
            ) : user ? (
              <AppProvider key={user.id} user={user}>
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
