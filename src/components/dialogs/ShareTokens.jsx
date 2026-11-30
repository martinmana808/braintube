import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Check, Copy, KeyRound, Plus, ShieldAlert, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { friendlyDate, timeAgo } from '../../lib/format';
import { useApp } from '../../data/AppProvider';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Modal';

const SHORTCUT_DOCS_URL = 'https://github.com/martinmana808/BrainTube/blob/main/docs/IOS_SHORTCUT.md';
const shareEndpoint = () => `${window.location.origin}/.netlify/functions/share`;

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCharCode(...bytes));
  return `bt_${base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** Lowercase hex SHA-256 of the full token (including "bt_"), matching the server. */
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function CopyField({ label, value, mono = true, highlight = false }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      {label && <p className="mb-1 text-[11.5px] font-medium text-zinc-500">{label}</p>}
      <div className={cn('flex items-center gap-2 rounded-[10px] bg-white p-1 pl-3 ring-1 ring-inset', highlight ? 'ring-brand-500/60' : 'ring-line-strong')}>
        <code className={cn('min-w-0 flex-1 truncate text-[12.5px] text-zinc-800', mono && 'font-mono')}>{value}</code>
        <Button
          size="xs"
          variant={highlight ? 'primary' : 'secondary'}
          onClick={() =>
            navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

/** Settings → Share from iPhone. */
export function ShareTokens() {
  const { demo, savedItemsReady } = useApp();
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('iPhone');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState(null); // { id, token } shown once
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    if (demo) {
      setTokens([{ id: 'demo', label: 'iPhone', created_at: new Date(Date.now() - 5 * 864e5).toISOString(), last_used_at: new Date(Date.now() - 3600e3).toISOString(), revoked_at: null }]);
      setLoading(false);
      return;
    }
    const { data, error: err } = await supabase
      .from('share_tokens')
      .select('id, label, created_at, last_used_at, revoked_at')
      .order('created_at', { ascending: false });
    if (err) setError(/share_tokens|does not exist|could not find/i.test(err.message) ? 'missing' : err.message);
    else setTokens(data || []);
    setLoading(false);
  }, [demo]);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const token = randomToken();
      if (demo) {
        setFresh({ id: crypto.randomUUID(), token });
        return;
      }
      const tokenHash = await sha256Hex(token);
      const { data, error: err } = await supabase
        .from('share_tokens')
        .insert({ token_hash: tokenHash, label: label.trim() || 'iPhone' })
        .select('id, label, created_at, last_used_at, revoked_at')
        .single();
      if (err) throw err;
      setTokens((prev) => [data, ...prev]);
      setFresh({ id: data.id, token });
    } catch (err) {
      toast.error(`Couldn't create the token: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (token) => {
    const revokedAt = new Date().toISOString();
    const { error: err } = demo ? { error: null } : await supabase.from('share_tokens').update({ revoked_at: revokedAt }).eq('id', token.id);
    if (err) return toast.error(err.message);
    setTokens((prev) => prev.map((t) => (t.id === token.id ? { ...t, revoked_at: revokedAt } : t)));
    if (fresh?.id === token.id) setFresh(null);
    toast.success(`“${token.label}” revoked. Shortcuts using it stop working now.`);
  };

  const remove = async (token) => {
    const { error: err } = demo ? { error: null } : await supabase.from('share_tokens').delete().eq('id', token.id);
    if (err) return toast.error(err.message);
    setTokens((prev) => prev.filter((t) => t.id !== token.id));
  };

  if (error === 'missing' || !savedItemsReady) {
    return (
      <div className="flex gap-3 rounded-xl bg-amber-50 p-4 text-[13px] text-amber-900 ring-1 ring-inset ring-amber-600/15">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-medium">One step left: run the database migration.</p>
          <p className="mt-1 text-amber-800/80">
            Paste <code className="font-mono text-[12px]">supabase/migrations/20261130000000_send_to_braintube.sql</code> into the Supabase SQL editor and run it. Then reopen Settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3 rounded-xl bg-zinc-50 p-4 ring-1 ring-inset ring-line">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-700 shadow-card ring-1 ring-zinc-900/5">
          <Smartphone className="size-[18px]" />
        </div>
        <div className="text-[13px] leading-relaxed text-zinc-600">
          <p className="font-medium text-zinc-900">Send to BrainTube from any app</p>
          <p className="mt-0.5">
            Create a token, paste it into the <span className="font-medium text-zinc-800">Send to BrainTube</span> Shortcut, then use the Share button in YouTube, Instagram, Safari or anywhere else.
          </p>
          <a href={SHORTCUT_DOCS_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 font-medium text-zinc-900 underline decoration-zinc-300 underline-offset-[3px] hover:decoration-zinc-900">
            <BookOpen className="size-3.5" /> Shortcut setup guide
          </a>
        </div>
      </div>

      <CopyField label="Endpoint" value={shareEndpoint()} />

      {fresh ? (
        <div className="rounded-xl bg-brand-50/70 p-4 ring-1 ring-inset ring-brand-600/20">
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-brand-700">
            <KeyRound className="size-4" /> Your new token
          </p>
          <p className="mb-3 mt-1 text-[12.5px] text-brand-700/80">Copy it now. For your security it is shown only once.</p>
          <CopyField value={fresh.token} highlight />
          <div className="mt-3 flex justify-end">
            <Button size="xs" variant="ghost" onClick={() => setFresh(null)}>
              I've copied it
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[11.5px] font-medium text-zinc-500">Device name</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="h-9 w-full rounded-[10px] bg-white px-3 text-[13px] shadow-card outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-brand-500"
            />
          </label>
          <Button variant="primary" onClick={create} loading={creating}>
            <Plus /> Create token
          </Button>
        </div>
      )}

      <div>
        <p className="mb-2 text-[11.5px] font-medium text-zinc-500">Your tokens</p>
        {loading ? (
          <div className="skeleton h-14 rounded-xl" />
        ) : tokens.length === 0 ? (
          <p className="rounded-xl px-3 py-4 text-center text-[13px] text-zinc-400 border border-dashed border-line-strong">No tokens yet.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-3 bg-white px-3 py-2.5">
                <KeyRound className={cn('size-4 shrink-0', token.revoked_at ? 'text-zinc-300' : 'text-zinc-500')} />
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate text-[13px] font-medium', token.revoked_at ? 'text-zinc-400 line-through' : 'text-zinc-900')}>{token.label}</p>
                  <p className="text-[11.5px] text-zinc-400">
                    Created {friendlyDate(token.created_at).toLowerCase()} · {token.revoked_at ? 'Revoked' : token.last_used_at ? `Last used ${timeAgo(token.last_used_at)}` : 'Never used'}
                  </p>
                </div>
                {token.revoked_at ? (
                  <Button size="xs" variant="ghost" onClick={() => remove(token)}>
                    Delete
                  </Button>
                ) : (
                  <Button size="xs" variant="danger-ghost" onClick={() => setConfirm(token)}>
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Revoke “${confirm?.label}”?`}
        description="Any Shortcut using this token stops working immediately. You can create a new one at any time."
        confirmLabel="Revoke token"
        onConfirm={() => revoke(confirm)}
      />
    </div>
  );
}
