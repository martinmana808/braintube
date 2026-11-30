import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../lib/cn';
import { CountPill } from '../ui/Badges';
import { Segmented } from '../ui/Segmented';
import { EntryCard } from './EntryCard';

const listItem = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.15 } },
  transition: { type: 'spring', bounce: 0, duration: 0.35 },
};

function EntryList({ entries, context, onOpen }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {entries.map((entry) => (
        <motion.div key={entry.key} layout="position" {...listItem}>
          <EntryCard entry={entry} context={context} onOpen={(e) => onOpen(e, entries)} />
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

function SkeletonRows({ count = 6 }) {
  return (
    <div className="space-y-1 p-2" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-3 p-0.5">
          <div className="skeleton aspect-video w-[132px] shrink-0 rounded-lg sm:w-[148px]" />
          <div className="flex-1 space-y-2 py-1">
            <div className="skeleton h-3 w-11/12 rounded" />
            <div className="skeleton h-3 w-2/3 rounded" />
            <div className="skeleton mt-3 h-2.5 w-1/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * A feed column (Today, Past 7 Days, Saved).
 * onOpen(entry, list) opens the viewer on that entry, paging through `list`.
 */
export function Column({
  title,
  icon,
  entries,
  context = 'feed',
  loading = false,
  showWatchFilter = true,
  headerActions,
  toolbar,
  empty,
  bin,
  onOpen,
  className,
}) {
  const [filter, setFilter] = useState('all');
  const [binOpen, setBinOpen] = useState(false);

  const unwatched = entries.filter((e) => !e.seen);
  const visible = showWatchFilter && filter === 'unwatched' ? unwatched : entries;

  return (
    <section className={cn('flex h-full min-w-0 flex-col', className)} aria-label={title}>
      <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-line/70 px-4">
        {icon && <span className="text-zinc-400 [&_svg]:size-4">{icon}</span>}
        <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-zinc-900">{title}</h2>
        <CountPill>{visible.length}</CountPill>
        <div className="ml-auto flex items-center gap-1">
          {showWatchFilter && entries.length > 0 && (
            <Segmented
              ariaLabel={`${title} filter`}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'unwatched', label: `Unwatched` },
              ]}
            />
          )}
          {headerActions}
        </div>
      </header>

      {toolbar}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-10 pt-2 scroll-quiet">
        {loading && entries.length === 0 ? (
          <SkeletonRows />
        ) : visible.length === 0 ? (
          filter === 'unwatched' && entries.length > 0 ? (
            <div className="px-6 py-16 text-center text-[13px] text-zinc-400">All caught up here.</div>
          ) : (
            empty
          )
        ) : (
          <EntryList entries={visible} context={context} onOpen={onOpen} />
        )}

        {bin && bin.length > 0 && (
          <div className="mt-4 border-t border-dashed border-line px-2 pt-3">
            <button
              type="button"
              onClick={() => setBinOpen((v) => !v)}
              className="flex w-full items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-700"
              aria-expanded={binOpen}
            >
              <ChevronRight className={cn('size-3.5 transition-transform', binOpen && 'rotate-90')} />
              Bin
              <CountPill>{bin.length}</CountPill>
            </button>
            {binOpen && (
              <div className="mt-1 -mx-2">
                <EntryList entries={bin} context="bin" onOpen={onOpen} />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-white text-zinc-400 shadow-card ring-1 ring-zinc-900/5 [&_svg]:size-5">
        {icon}
      </div>
      <p className="text-[13.5px] font-medium text-zinc-800">{title}</p>
      {children && <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-zinc-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
