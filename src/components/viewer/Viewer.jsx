import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Link2,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../lib/cn';
import { formatDuration, friendlyDate, hostname, isShortDuration, timeAgo } from '../../lib/format';
import { useApp } from '../../data/AppProvider';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/Button';
import { SourceBadge, TagChip } from '../ui/Badges';
import { Kbd } from '../ui/Kbd';
import { Thumb } from '../ui/Thumb';
import { InstagramEmbed } from './InstagramEmbed';
import { NoteField } from './NoteField';
import { YouTubeStage } from './YouTubeStage';

const slide = {
  enter: (dir) => ({ opacity: 0, x: dir >= 0 ? 40 : -40 }),
  center: { opacity: 1, x: 0, transition: { type: 'spring', bounce: 0, duration: 0.38 } },
  exit: (dir) => ({ opacity: 0, x: dir >= 0 ? -40 : 40, transition: { duration: 0.14 } }),
};

function isTyping(target) {
  const tag = target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
}

function copy(url) {
  navigator.clipboard?.writeText(url).then(
    () => toast.success('Link copied'),
    () => toast.error("Couldn't copy the link"),
  );
}

/**
 * Full-screen viewer. `session` = { title, list: Entry[], index }.
 * Next / previous move through `list`: the column you opened it from,
 * frozen at the moment you opened it, so saving or binning an item never
 * reshuffles what you are paging through.
 */
export function Viewer({ session, onClose }) {
  const { entryByKey, channelsById, toggleSeen, markSeen, saveVideo, unsave, toggleBin, setNote } = useApp();
  const [index, setIndex] = useState(session.index);
  const [direction, setDirection] = useState(0);
  const panelRef = useRef(null);
  const activeRowRef = useRef(null);

  const list = session.list;
  const snapshot = list[index];
  const entry = useMemo(() => entryByKey.get(snapshot.key) ?? { ...snapshot, saved: false }, [entryByKey, snapshot]);
  const hasPrev = index > 0;
  const hasNext = index < list.length - 1;

  const jump = useCallback(
    (next) => {
      if (next < 0 || next >= list.length || next === index) return;
      setDirection(next > index ? 1 : -1);
      setIndex(next);
    },
    [index, list.length],
  );

  const toggleSave = useCallback(() => {
    if (entry.kind === 'youtube') {
      if (entry.saved) unsave(entry);
      else {
        saveVideo(entry);
        toast.success('Saved', { description: entry.title });
      }
    } else if (entry.saved) unsave(entry);
  }, [entry, saveVideo, unsave]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.key === 'ArrowRight' || event.key === 'j') {
        event.preventDefault();
        jump(index + 1);
      } else if (event.key === 'ArrowLeft' || event.key === 'k') {
        event.preventDefault();
        jump(index - 1);
      } else if (event.key === 'w' && entry.kind === 'youtube') {
        toggleSeen(entry);
      } else if (event.key === 's') {
        toggleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, jump, entry, toggleSeen, toggleSave]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [index]);

  const channel = entry.channelId ? channelsById.get(entry.channelId) : null;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-zinc-950/25 backdrop-blur-md data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            panelRef.current?.focus();
          }}
          className="fixed inset-0 z-40 flex overflow-hidden bg-white shadow-pop outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in sm:inset-3 sm:rounded-[22px] lg:inset-5"
        >
          <Dialog.Title className="sr-only">{entry.title}</Dialog.Title>

          <div ref={panelRef} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
            {/* Top bar */}
            <div className="flex h-14 shrink-0 items-center gap-2 px-3 sm:px-4">
              <span className="truncate rounded-lg bg-zinc-900/[0.05] px-2 py-1 text-xs font-medium text-zinc-700">{session.title}</span>
              <span className="font-mono text-xs tabular-nums text-zinc-400">
                {index + 1} / {list.length}
              </span>
              <div className="ml-auto flex items-center gap-0.5">
                <IconButton label="Previous" shortcut="←" side="bottom" disabled={!hasPrev} onClick={() => jump(index - 1)}>
                  <ChevronLeft />
                </IconButton>
                <IconButton label="Next" shortcut="→" side="bottom" disabled={!hasNext} onClick={() => jump(index + 1)}>
                  <ChevronRight />
                </IconButton>
                <div className="mx-1.5 h-5 w-px bg-line" />
                <Dialog.Close asChild>
                  <IconButton label="Close" shortcut="Esc" side="bottom">
                    <X />
                  </IconButton>
                </Dialog.Close>
              </div>
            </div>
            <div className="h-px bg-line/70">
              <motion.div
                className="h-px bg-brand-500"
                initial={false}
                animate={{ width: `${((index + 1) / list.length) * 100}%` }}
                transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
              />
            </div>

            {/* Stage + details */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-quiet">
              <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-3 px-4 py-5 sm:px-6 sm:py-7 md:grid-cols-[44px_minmax(0,1fr)_44px]">
                <SideArrow dir="prev" disabled={!hasPrev} onClick={() => jump(index - 1)} />
                <AnimatePresence mode="wait" custom={direction} initial={false}>
                  <motion.div key={entry.key} custom={direction} variants={slide} initial="enter" animate="center" exit="exit" className="min-w-0">
                    {entry.kind === 'youtube' ? (
                      <div className="mx-auto w-full max-w-[calc(min(62vh,660px)*16/9)]">
                        <YouTubeStage entry={entry} onEnded={() => markSeen(entry)} />
                      </div>
                    ) : entry.kind === 'instagram' ? (
                      <InstagramEmbed url={entry.url} />
                    ) : (
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group/hero mx-auto block aspect-[1.91/1] w-full max-w-[760px] overflow-hidden rounded-2xl bg-zinc-100 shadow-card ring-1 ring-zinc-900/5"
                      >
                        <Thumb src={entry.thumbnail} url={entry.url} kind={entry.kind} large className="transition-transform duration-500 group-hover/hero:scale-[1.02]" />
                      </a>
                    )}

                    <Details
                      entry={entry}
                      channel={channel}
                      onToggleSeen={() => toggleSeen(entry)}
                      onToggleSave={toggleSave}
                      onToggleBin={() => toggleBin(entry)}
                      onNote={(text) => setNote(entry, text)}
                    />
                  </motion.div>
                </AnimatePresence>
                <SideArrow dir="next" disabled={!hasNext} onClick={() => jump(index + 1)} />
              </div>
            </div>

            <div className="hidden h-10 shrink-0 items-center justify-center gap-4 border-t border-line/70 text-[11.5px] text-zinc-400 md:flex">
              <span className="flex items-center gap-1.5">
                <Kbd>←</Kbd>
                <Kbd>→</Kbd> browse
              </span>
              {entry.kind === 'youtube' && (
                <span className="flex items-center gap-1.5">
                  <Kbd>W</Kbd> watched
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <Kbd>S</Kbd> save
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>Esc</Kbd> close
              </span>
            </div>
          </div>

          {/* Up next */}
          <aside className="hidden w-[320px] shrink-0 flex-col border-l border-line/70 bg-zinc-50/70 xl:flex">
            <div className="flex h-14 shrink-0 items-center gap-1.5 px-4 text-[13px]">
              <span className="font-semibold text-zinc-900">Up next</span>
              <span className="text-zinc-400">in {session.title}</span>
            </div>
            <div className="h-px bg-line/70" />
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2 scroll-quiet">
              {list.map((item, i) => {
                const row = entryByKey.get(item.key) ?? item;
                const active = i === index;
                return (
                  <button
                    key={item.key}
                    ref={active ? activeRowRef : undefined}
                    type="button"
                    onClick={() => jump(i)}
                    className={cn(
                      'flex w-full gap-2.5 rounded-xl p-1.5 text-left transition-colors',
                      active ? 'bg-white shadow-card ring-1 ring-zinc-900/5' : 'hover:bg-zinc-900/[0.04]',
                    )}
                  >
                    <div className="relative aspect-video w-[104px] shrink-0 overflow-hidden rounded-md bg-zinc-100">
                      <Thumb src={row.thumbnail} url={row.url} kind={row.kind} className={cn(row.seen && !active && 'opacity-50')} />
                      {active && row.kind === 'youtube' && (
                        <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/35">
                          <Play className="size-4 fill-white text-white" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 py-0.5">
                      <p className={cn('line-clamp-2 text-[12.5px] font-medium leading-snug', active ? 'text-zinc-900' : row.seen ? 'text-zinc-400' : 'text-zinc-700')}>
                        {row.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-zinc-400">{row.kind === 'youtube' ? row.channelTitle : row.siteName}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SideArrow({ dir, disabled, onClick }) {
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <div className="hidden items-start md:flex">
      <button
        type="button"
        aria-label={dir === 'prev' ? 'Previous' : 'Next'}
        disabled={disabled}
        onClick={onClick}
        className="sticky top-[calc(min(31vh,330px)-22px)] mt-[calc(min(31vh,330px)-22px)] flex size-11 items-center justify-center rounded-full bg-white text-zinc-700 shadow-lift ring-1 ring-zinc-900/[0.07] transition-all duration-150 hover:scale-105 hover:text-zinc-950 active:scale-95 disabled:pointer-events-none disabled:opacity-0"
      >
        <Icon className="size-5" />
      </button>
    </div>
  );
}

function Details({ entry, channel, onToggleSeen, onToggleSave, onToggleBin, onNote }) {
  const isVideo = entry.kind === 'youtube';
  const wide = isVideo ? 'max-w-[calc(min(62vh,660px)*16/9)]' : 'max-w-[760px]';

  return (
    <div className={cn('mx-auto mt-5 w-full', wide)}>
      {!isVideo && (
        <div className="mb-2 flex items-center gap-2 text-[12.5px] text-zinc-500">
          <SourceBadge kind={entry.kind} />
          <span className="truncate">{entry.siteName || hostname(entry.url)}</span>
          {entry.savedAt && (
            <>
              <span className="text-zinc-300">·</span>
              <span>Saved {friendlyDate(entry.savedAt).toLowerCase()}</span>
            </>
          )}
        </div>
      )}

      <h1 className="text-balance text-[21px] font-semibold leading-[1.25] tracking-[-0.02em] text-zinc-900 sm:text-[23px]">{entry.title}</h1>

      {isVideo && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-zinc-500">
          <Avatar src={channel?.thumbnail} name={entry.channelTitle} size={22} />
          <span className="font-medium text-zinc-700">{entry.channelTitle}</span>
          {entry.publishedAt && (
            <>
              <span className="text-zinc-300">·</span>
              <span>{timeAgo(entry.publishedAt)}</span>
            </>
          )}
          {formatDuration(entry.duration) && (
            <>
              <span className="text-zinc-300">·</span>
              <span className="tabular-nums">{formatDuration(entry.duration)}</span>
            </>
          )}
          {isShortDuration(entry.duration) && (
            <span className="rounded-[5px] bg-red-600 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-white">Shorts</span>
          )}
        </div>
      )}

      {!isVideo && entry.description && <p className="mt-2 max-w-[68ch] text-[14px] leading-relaxed text-zinc-600">{entry.description}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!isVideo && (
          <Button variant="primary" size="sm" onClick={() => window.open(entry.url, '_blank', 'noopener,noreferrer')}>
            Open original <ArrowUpRight />
          </Button>
        )}
        {isVideo && (
          <Button size="sm" onClick={onToggleSeen} className={cn(entry.seen && 'bg-brand-50 text-brand-700 ring-brand-600/20 hover:bg-brand-100')}>
            <CircleCheck /> {entry.seen ? 'Watched' : 'Mark as watched'}
          </Button>
        )}
        {(isVideo || entry.saved) && (
          <Button size="sm" onClick={onToggleSave} className={cn(entry.saved && 'bg-zinc-900 text-white ring-zinc-900 hover:bg-zinc-800 hover:text-white')}>
            {entry.saved ? <BookmarkCheck /> : <Bookmark />} {entry.saved ? 'Saved' : 'Save'}
          </Button>
        )}
        {isVideo && !entry.saved && (
          <Button size="sm" variant={entry.deleted ? 'secondary' : 'ghost'} onClick={onToggleBin}>
            {entry.deleted ? <RotateCcw /> : <Trash2 />} {entry.deleted ? 'Restore' : 'Move to bin'}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton label="Copy link" onClick={() => copy(entry.url)}>
            <Link2 />
          </IconButton>
          {isVideo && (
            <IconButton label="Open on YouTube" onClick={() => window.open(entry.url, '_blank', 'noopener,noreferrer')}>
              <ArrowUpRight />
            </IconButton>
          )}
        </div>
      </div>

      {entry.tags?.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {entry.tags.map((tag) => (
            <TagChip key={tag}>{tag}</TagChip>
          ))}
        </div>
      )}

      {entry.saved && (
        <div className="mt-5 max-w-2xl">
          <NoteField key={entry.key} value={entry.note} onSave={onNote} />
        </div>
      )}
    </div>
  );
}
