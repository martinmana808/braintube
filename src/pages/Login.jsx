import { useState } from 'react';
import { ArrowRight, BookmarkCheck, CircleCheck, Smartphone, Youtube } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/Button';
import { LogoMark, Wordmark } from '../components/ui/Logo';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

const FEATURES = [
  { icon: Youtube, title: 'Only the channels you chose', body: 'No algorithm, no recommendations. Today and the past week, in two calm columns.' },
  { icon: Smartphone, title: 'Save from any app', body: 'Share a video, an Instagram post or any page from your iPhone. It lands in Saved.' },
  { icon: BookmarkCheck, title: 'Keep what matters', body: 'Notes, tags and a viewer that pages through a column like a playlist.' },
];

export function Login() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(null); // 'google' | 'email'
  const [message, setMessage] = useState(null);

  const google = async () => {
    setBusy('google');
    setMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) {
      setMessage({ tone: 'error', text: error.message });
      setBusy(null);
    }
  };

  const magicLink = async (event) => {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy('email');
    setMessage(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/` } });
    setBusy(null);
    setMessage(error ? { tone: 'error', text: error.message } : { tone: 'ok', text: 'Check your inbox for a sign-in link.' });
  };

  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-white p-12 lg:flex lg:flex-col xl:p-16">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.55]"
          style={{
            backgroundImage: 'radial-gradient(circle at 1px 1px, rgb(24 24 27 / 0.08) 1px, transparent 0)',
            backgroundSize: '22px 22px',
            maskImage: 'radial-gradient(ellipse at 30% 40%, black 30%, transparent 75%)',
          }}
        />
        <div className="pointer-events-none absolute -left-24 top-1/3 size-[420px] rounded-full bg-brand-200/40 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <LogoMark size={30} />
          <Wordmark className="text-[17px]" />
        </div>
        <div className="relative my-auto max-w-[460px]">
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.035em] text-zinc-900">
            A calmer YouTube.
            <br />
            <span className="text-zinc-400">Plus everything you save.</span>
          </h1>
          <ul className="mt-10 space-y-6">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-700 shadow-card ring-1 ring-zinc-900/5">
                  <Icon className="size-[18px]" />
                </div>
                <div>
                  <p className="text-[14px] font-medium text-zinc-900">{title}</p>
                  <p className="mt-0.5 text-[13.5px] leading-relaxed text-zinc-500">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-zinc-400">Built for the curious mind.</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <LogoMark size={28} />
            <Wordmark className="text-[16px]" />
          </div>
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-zinc-900">Sign in</h2>
          <p className="mt-1 text-[14px] text-zinc-500">Pick up your feed where you left it.</p>

          <Button size="lg" className="mt-7 w-full" onClick={google} loading={busy === 'google'}>
            {busy !== 'google' && <GoogleIcon />} Continue with Google
          </Button>

          <div className="my-6 flex items-center gap-3 text-xs text-zinc-400">
            <div className="h-px flex-1 bg-line" />
            or with email
            <div className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={magicLink} className="space-y-2.5">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="h-11 w-full rounded-xl bg-white px-3.5 text-[14px] shadow-card outline-none ring-1 ring-inset ring-line-strong placeholder:text-zinc-400 focus:ring-2 focus:ring-brand-500"
            />
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy === 'email'} disabled={!email.trim()}>
              Email me a sign-in link {busy !== 'email' && <ArrowRight />}
            </Button>
          </form>

          {message && (
            <p
              className={`mt-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] ring-1 ring-inset ${
                message.tone === 'ok' ? 'bg-brand-50 text-brand-700 ring-brand-600/15' : 'bg-red-50 text-red-700 ring-red-600/10'
              }`}
            >
              {message.tone === 'ok' && <CircleCheck className="size-4 shrink-0" />}
              {message.text}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
