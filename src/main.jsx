import { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './index.css';
import App from './App.jsx';
import { TipProvider } from './components/ui/Tip';

class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Uncaught error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-pop">
          <p className="text-[15px] font-semibold text-zinc-900">Something went wrong</p>
          <p className="mt-1 text-[13px] text-zinc-500">Reloading usually fixes it. Your data is safe.</p>
          <pre className="mt-4 max-h-40 overflow-auto rounded-lg bg-zinc-50 p-3 font-mono text-[11.5px] text-zinc-600">{String(this.state.error?.message || this.state.error)}</pre>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 h-9 rounded-[10px] bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-800">
            Reload
          </button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <TipProvider>
        <App />
        <Toaster
          position="bottom-center"
          offset={20}
          gap={8}
          toastOptions={{
            className: 'font-sans',
            style: { borderRadius: 14, fontSize: 13 },
          }}
        />
      </TipProvider>
    </ErrorBoundary>
  </StrictMode>,
);

// Offline: the service worker caches the app so it opens with no connection.
// Production builds only, so the dev server never serves stale files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('[sw] not registered:', error));
  });
}
