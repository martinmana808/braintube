import { useState } from 'react';
import { ArrowRight, BookmarkPlus, CircleAlert, Globe, Instagram, Link2, UserPlus, Youtube } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../lib/cn';
import { isNetworkError } from '../../lib/api';
import { useApp } from '../../data/AppProvider';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

const TYPES = {
  youtube_video: { label: 'YouTube video', icon: Youtube, tone: 'bg-red-50 text-red-600' },
  youtube_channel: { label: 'YouTube channel', icon: Youtube, tone: 'bg-red-50 text-red-600' },
  instagram_post: { label: 'Instagram post', icon: Instagram, tone: 'bg-pink-50 text-pink-600' },
  web: { label: 'Web page', icon: Globe, tone: 'bg-sky-50 text-sky-700' },
};

const OPTION_ICONS = {
  'Save video': BookmarkPlus,
  'Save post': BookmarkPlus,
  'Save page': BookmarkPlus,
  'Follow channel': UserPlus,
};

/** Bare @handles and channel IDs become YouTube URLs; everything else goes as typed. */
function toInput(raw) {
  const text = raw.trim();
  if (/^@[\w.-]{2,}$/.test(text)) return `https://www.youtube.com/${text}`;
  if (/^UC[\w-]{22}$/.test(text)) return `https://www.youtube.com/channel/${text}`;
  return text;
}

/**
 * "Add to BrainTube": paste any link (YouTube video or channel, Instagram post,
 * any web page). Uses the same server endpoint as the iOS Shortcut.
 */
export function AddDialog({ open, onOpenChange }) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Add to BrainTube"
      description="Paste a YouTube video or channel, an Instagram post, or any web page."
      icon={<Link2 />}
      width={520}
    >
      <AddForm onDone={() => onOpenChange(false)} />
    </Modal>
  );
}

function AddForm({ onDone }) {
  const { inspectLink, saveLink } = useApp();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | inspecting | ready | saving
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [offline, setOffline] = useState(false);

  const inspect = async (event) => {
    event?.preventDefault();
    const input = toInput(value);
    if (!input) return;
    setPhase('inspecting');
    setError(null);
    setResult(null);
    setOffline(false);
    try {
      const data = await inspectLink(input);
      setResult({ ...data, input });
      setPhase('ready');
    } catch (err) {
      if (isNetworkError(err)) setOffline(true);
      setError(err.message || 'Something went wrong');
      setPhase('idle');
    }
  };

  const save = async (action) => {
    const input = result?.input || toInput(value);
    setPhase('saving');
    try {
      const response = await saveLink({ input, action, note: note.trim() || undefined });
      toast.success(response.message || 'Saved');
      onDone();
    } catch (err) {
      setError(err.message || 'Could not save');
      setPhase('ready');
    }
  };

  const type = result ? TYPES[result.type] || TYPES.web : null;
  const TypeIcon = type?.icon;

  return (
    <>
      <form onSubmit={inspect} className="flex gap-2">
        <input
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (phase === 'ready') setPhase('idle');
            setResult(null);
            setError(null);
          }}
          placeholder="https://… or @handle"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 rounded-[10px] bg-white px-3 text-sm text-zinc-900 shadow-card outline-none ring-1 ring-inset ring-line-strong transition-shadow placeholder:text-zinc-400 focus:ring-2 focus:ring-brand-500"
        />
        <Button type="submit" variant="primary" className="h-10" loading={phase === 'inspecting'} disabled={!value.trim()}>
          {phase === 'inspecting' ? 'Checking' : 'Continue'}
          {phase !== 'inspecting' && <ArrowRight />}
        </Button>
      </form>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-[13px] text-red-700 ring-1 ring-inset ring-red-600/10">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            {error}
            {offline && (
              <button type="button" className="mt-1 block font-medium underline underline-offset-2" onClick={() => save('save_item')}>
                Save it anyway when I'm back online
              </button>
            )}
          </div>
        </div>
      )}

      {result && type && (
        <div className="mt-4 rounded-xl bg-zinc-50 p-3 ring-1 ring-inset ring-line">
          <div className="flex items-center gap-3">
            <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', type.tone)}>
              <TypeIcon className="size-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-medium text-zinc-400">{type.label}</p>
              <p className="truncate text-[13.5px] font-medium text-zinc-900">{result.title || result.input}</p>
            </div>
          </div>
          {(result.alreadySaved || result.alreadyFollowing) && (
            <p className="mt-2 text-xs text-zinc-500">
              {result.alreadySaved && 'Already in your Saved. '}
              {result.alreadyFollowing && 'You already follow this channel.'}
            </p>
          )}

          {showNote ? (
            <textarea
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Why are you saving this?"
              className="mt-3 block w-full resize-none rounded-lg bg-white px-3 py-2 text-[13px] text-zinc-800 shadow-card outline-none ring-1 ring-inset ring-line focus:ring-2 focus:ring-brand-500"
            />
          ) : (
            result.options?.some((o) => o.startsWith('Save') || o === 'Both') && (
              <button type="button" onClick={() => setShowNote(true)} className="mt-2 text-xs font-medium text-zinc-500 hover:text-zinc-800">
                + Add a note
              </button>
            )
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {(result.options || []).map((option, i) => {
              const Icon = OPTION_ICONS[option];
              return (
                <Button
                  key={option}
                  size="sm"
                  variant={i === 0 ? 'primary' : 'secondary'}
                  loading={phase === 'saving'}
                  disabled={phase === 'saving'}
                  onClick={() => save(option)}
                >
                  {Icon && phase !== 'saving' && <Icon />}
                  {option}
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {!result && !error && (
        <p className="mt-3 text-xs leading-relaxed text-zinc-400">
          Tip: on your iPhone, use <span className="font-medium text-zinc-500">Share → Send to BrainTube</span>. Set it up in Settings.
        </p>
      )}
    </>
  );
}
