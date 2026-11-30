import { useState } from 'react';
import { Dialog } from 'radix-ui';
import { Keyboard, LogOut, Settings2, Smartphone, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../lib/cn';
import { compactNumber } from '../../lib/format';
import { YOUTUBE_DAILY_LIMIT } from '../../lib/quota';
import { useApp } from '../../data/AppProvider';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/Button';
import { Kbd } from '../ui/Kbd';
import { ShareTokens } from './ShareTokens';

const TABS = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'iphone', label: 'Share from iPhone', icon: Smartphone },
  { id: 'keys', label: 'Keyboard', icon: Keyboard },
];

function Section({ title, description, children }) {
  return (
    <section className="py-5 first:pt-0">
      <h3 className="text-[13.5px] font-semibold text-zinc-900">{title}</h3>
      {description && <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-500">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function General() {
  const { user, signOut, youtubeKey, saveYoutubeKey, youtubeUsage, retagAll, demo } = useApp();
  const [keyDraft, setKeyDraft] = useState(youtubeKey);
  const [retagging, setRetagging] = useState(false);
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'You';
  const usagePct = Math.min(100, (youtubeUsage / YOUTUBE_DAILY_LIMIT) * 100);

  const retag = async () => {
    setRetagging(true);
    try {
      const { processed, remaining } = await retagAll();
      toast.success(processed ? `Tagged ${processed} item${processed === 1 ? '' : 's'}` : 'Nothing left to tag', {
        description: remaining ? `${remaining} still waiting. Run it again in a minute.` : undefined,
      });
    } catch (err) {
      toast.error(`Tagging failed: ${err.message}`);
    } finally {
      setRetagging(false);
    }
  };

  return (
    <div className="divide-y divide-line">
      <Section title="Account">
        <div className="flex items-center gap-3">
          <Avatar src={user.user_metadata?.avatar_url} name={name} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium text-zinc-900">{name}</p>
            <p className="truncate text-[12.5px] text-zinc-500">{user.email}</p>
          </div>
          <Button size="sm" onClick={signOut} disabled={demo}>
            <LogOut /> Sign out
          </Button>
        </div>
      </Section>

      <Section title="YouTube Data API key" description="Used to refresh your channels. Leave empty to use the key the app was deployed with.">
        <div className="flex gap-2">
          <input
            type="password"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder="AIza…"
            autoComplete="off"
            className="h-9 min-w-0 flex-1 rounded-[10px] bg-white px-3 font-mono text-[12.5px] shadow-card outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-brand-500"
          />
          <Button
            size="md"
            disabled={keyDraft === youtubeKey}
            onClick={() => {
              saveYoutubeKey(keyDraft);
              toast.success('API key saved');
            }}
          >
            Save
          </Button>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-[11.5px] text-zinc-500">
            <span>Used today on this device</span>
            <span className="font-mono tabular-nums">
              {compactNumber(youtubeUsage)} / {compactNumber(YOUTUBE_DAILY_LIMIT)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100">
            <div className={cn('h-full rounded-full', usagePct > 80 ? 'bg-red-500' : 'bg-brand-500')} style={{ width: `${Math.max(usagePct, 1)}%` }} />
          </div>
        </div>
      </Section>

      <Section title="AI tags" description="Saved items get 1–3 tags from your list (src/config/tags.json). If tagging failed or was skipped, run it again here.">
        <Button size="sm" onClick={retag} loading={retagging} disabled={demo}>
          <Sparkles /> Retag untagged
        </Button>
      </Section>
    </div>
  );
}

const SHORTCUTS = [
  ['Search', ['/']],
  ['Add to BrainTube', ['N']],
  ['Show or hide Saved', ['⇧', 'S']],
  ['Toggle sidebar', ['[']],
  ['In the viewer: previous / next', ['←', '→']],
  ['In the viewer: mark as watched', ['W']],
  ['In the viewer: save / unsave', ['S']],
  ['Close', ['Esc']],
];

function Shortcuts() {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
      {SHORTCUTS.map(([label, keys]) => (
        <li key={label} className="flex items-center justify-between bg-white px-3 py-2.5 text-[13px] text-zinc-700">
          {label}
          <span className="flex gap-1">
            {keys.map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SettingsDialog({ open, onOpenChange, initialTab = 'general' }) {
  const [tab, setTab] = useState(initialTab);
  const [lastInitial, setLastInitial] = useState(initialTab);
  if (initialTab !== lastInitial) {
    setLastInitial(initialTab);
    setTab(initialTab);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-zinc-950/20 backdrop-blur-[3px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[max(16px,8vh)] z-50 flex h-[min(640px,calc(100dvh-32px))] w-[min(calc(100vw-24px),760px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl bg-white shadow-pop outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in sm:flex-row"
        >
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-zinc-50/80 p-2 sm:w-52 sm:flex-col sm:border-b-0 sm:border-r sm:p-3">
            <Dialog.Title className="sr-only px-2 pb-3 pt-1 text-[15px] font-semibold text-zinc-900 sm:not-sr-only">Settings</Dialog.Title>
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
                  tab === id ? 'bg-white text-zinc-900 shadow-card ring-1 ring-zinc-900/5' : 'text-zinc-500 hover:bg-zinc-900/[0.04] hover:text-zinc-800',
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </nav>
          <div className="relative min-h-0 flex-1 overflow-y-auto p-5 scroll-quiet sm:p-6">
            <h2 className="mb-5 text-[17px] font-semibold tracking-[-0.01em] text-zinc-900">{TABS.find((t) => t.id === tab)?.label}</h2>
            {tab === 'general' && <General />}
            {tab === 'iphone' && <ShareTokens />}
            {tab === 'keys' && <Shortcuts />}
          </div>
          <Dialog.Close asChild>
            <IconButton label="Close" tooltip={false} size="sm" className="absolute right-3.5 top-3.5">
              <X />
            </IconButton>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
