import { useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CircleCheck,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { formatDuration, friendlyDate, isShortDuration, parseDuration, timeAgo } from '../../lib/format';
import { useApp } from '../../data/AppProvider';
import { IconButton } from '../ui/Button';
import { SourceBadge } from '../ui/Badges';
import { Thumb } from '../ui/Thumb';

function watchProgress(entry) {
  if (entry.kind !== 'youtube') return 0;
  const seconds = Number.parseFloat(localStorage.getItem(`progress_${entry.videoId}`) || '0');
  const total = parseDuration(entry.duration);
  return seconds > 0 && total > 0 ? Math.min(100, (seconds / total) * 100) : 0;
}

/**
 * One row in a column. Works for YouTube videos, web pages and Instagram posts.
 * `context` is 'feed' | 'bin' | 'saved'.
 */
export function EntryCard({ entry, context = 'feed', onOpen }) {
  const { toggleSeen, toggleBin, saveVideo, unsave, rename } = useApp();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(entry.title);

  const isVideo = entry.kind === 'youtube';
  const dimmed = isVideo && entry.seen && context !== 'saved';
  const progress = watchProgress(entry);
  const short = isVideo && isShortDuration(entry.duration);
  const canRename = context === 'saved';

  const startRename = () => {
    setDraft(entry.title);
    setRenaming(true);
  };
  const commitRename = () => {
    rename(entry, draft);
    setRenaming(false);
  };

  const open = () => {
    if (!renaming) onOpen?.(entry);
  };

  return (
    <article
      className={cn(
        'group/card relative flex cursor-pointer gap-3 rounded-xl p-2 outline-none transition-colors duration-150 hover:bg-zinc-900/[0.035] focus-visible:bg-zinc-900/[0.035] focus-visible:ring-2 focus-visible:ring-brand-500/50',
      )}
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      }}
      aria-label={entry.title}
    >
      {/* Thumbnail */}
      <div
        className={cn(
          'relative aspect-video w-[132px] shrink-0 overflow-hidden rounded-lg bg-zinc-100 ring-1 ring-inset ring-zinc-900/5 sm:w-[148px]',
          dimmed && 'opacity-55 saturate-50',
        )}
      >
        <Thumb src={entry.thumbnail} url={entry.url} kind={entry.kind} className="transition-transform duration-300 group-hover/card:scale-[1.03]" />
        {isVideo && entry.duration && formatDuration(entry.duration) && (
          <span className="absolute bottom-1 right-1 rounded-[5px] bg-zinc-950/80 px-1 py-px font-mono text-[10px] font-medium leading-[14px] text-white backdrop-blur-sm">
            {formatDuration(entry.duration)}
          </span>
        )}
        {short && (
          <span className="absolute left-1 top-1 rounded-[5px] bg-red-600 px-1.5 py-px text-[9px] font-bold uppercase leading-[14px] tracking-wider text-white shadow-sm">
            Shorts
          </span>
        )}
        {isVideo && entry.seen && (
          <span className="absolute left-1 bottom-1 flex items-center gap-0.5 rounded-[5px] bg-white/90 px-1 py-px text-[10px] font-medium leading-[14px] text-zinc-700 backdrop-blur-sm">
            <Check className="size-2.5" strokeWidth={3} /> Watched
          </span>
        )}
        {progress > 0 && !entry.seen && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-zinc-900/20">
            <div className="h-full bg-red-600" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {/* Text */}
      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        {renaming ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setRenaming(false);
              }}
              className="h-7 min-w-0 flex-1 rounded-md bg-white px-2 text-[13px] text-zinc-900 shadow-card outline-none ring-1 ring-brand-500"
            />
            <IconButton label="Save title" size="xs" onClick={commitRename}>
              <Check />
            </IconButton>
            {isVideo && entry.title !== entry.originalTitle && (
              <IconButton
                label="Back to original title"
                size="xs"
                onClick={() => {
                  rename(entry, null);
                  setRenaming(false);
                }}
              >
                <Undo2 />
              </IconButton>
            )}
            <IconButton label="Cancel" size="xs" onClick={() => setRenaming(false)}>
              <X />
            </IconButton>
          </div>
        ) : (
          <h3
            className={cn(
              'line-clamp-2 pr-1 text-[13.5px] font-medium leading-[1.35] tracking-[-0.005em] text-zinc-900',
              dimmed && 'text-zinc-400',
            )}
            title={entry.title !== entry.originalTitle ? `Original: ${entry.originalTitle}` : undefined}
          >
            {entry.title}
          </h3>
        )}

        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">
          {context === 'saved' && <SourceBadge kind={entry.kind} iconOnly />}
          <span className="truncate">{isVideo ? entry.channelTitle : entry.siteName}</span>
          <span className="text-zinc-300">·</span>
          <span className="shrink-0 tabular-nums">
            {context === 'saved' ? friendlyDate(entry.savedAt) : timeAgo(entry.publishedAt)}
          </span>
        </div>
      </div>

      {/* Hover actions */}
      {!renaming && (
        <div
          className="pointer-events-none absolute right-2 top-2 flex items-center gap-0.5 rounded-[10px] bg-white/95 p-0.5 opacity-0 shadow-lift ring-1 ring-zinc-900/[0.06] backdrop-blur transition-opacity duration-150 group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          {context === 'bin' && (
            <IconButton label="Restore" size="sm" onClick={() => toggleBin(entry)}>
              <RotateCcw />
            </IconButton>
          )}

          {context === 'feed' && isVideo && (
            <>
              <IconButton label={entry.seen ? 'Mark as unwatched' : 'Mark as watched'} size="sm" active={entry.seen} onClick={() => toggleSeen(entry)}>
                <CircleCheck />
              </IconButton>
              <IconButton label="Save" size="sm" onClick={() => saveVideo(entry)}>
                <Bookmark />
              </IconButton>
              <IconButton label="Move to bin" size="sm" className="hover:text-red-600" onClick={() => toggleBin(entry)}>
                <Trash2 />
              </IconButton>
            </>
          )}

          {context === 'saved' && (
            <>
              {isVideo ? (
                <IconButton label={entry.seen ? 'Mark as unwatched' : 'Mark as watched'} size="sm" active={entry.seen} onClick={() => toggleSeen(entry)}>
                  <CircleCheck />
                </IconButton>
              ) : (
                <IconButton label="Open original" size="sm" onClick={() => window.open(entry.url, '_blank', 'noopener,noreferrer')}>
                  <ArrowUpRight />
                </IconButton>
              )}
              {canRename && (
                <IconButton label="Rename" size="sm" onClick={startRename}>
                  <Pencil />
                </IconButton>
              )}
              <IconButton label="Remove from Saved" size="sm" className="text-zinc-900" onClick={() => unsave(entry)}>
                <BookmarkCheck />
              </IconButton>
            </>
          )}
        </div>
      )}
    </article>
  );
}
