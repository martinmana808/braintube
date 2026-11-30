import { cn } from '../../lib/cn';
import { SOURCES } from './sources';

export function SourceBadge({ kind, className, iconOnly = false }) {
  const source = SOURCES[kind] || SOURCES.web;
  const Icon = source.icon;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md text-[10.5px] font-medium ring-1 ring-inset',
        iconOnly ? 'size-5 justify-center' : 'h-5 px-1.5',
        source.className,
        className,
      )}
      title={source.label}
    >
      <Icon className="size-3" strokeWidth={2.25} />
      {!iconOnly && source.label}
    </span>
  );
}

export function TagChip({ children, active = false, onClick, count, className }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
        active ? 'bg-zinc-900 text-white' : 'bg-zinc-900/[0.05] text-zinc-600',
        onClick && !active && 'hover:bg-zinc-900/[0.09] hover:text-zinc-900',
        className,
      )}
    >
      {children}
      {count != null && <span className={cn('tabular-nums', active ? 'text-white/60' : 'text-zinc-400')}>{count}</span>}
    </Tag>
  );
}

export function CountPill({ children, tone = 'neutral', className, title }) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-medium tabular-nums leading-none',
        tone === 'brand' && 'bg-brand-100 text-brand-700',
        tone === 'neutral' && 'bg-zinc-900/[0.06] text-zinc-500',
        tone === 'dark' && 'bg-zinc-900 text-white',
        className,
      )}
    >
      {children}
    </span>
  );
}
