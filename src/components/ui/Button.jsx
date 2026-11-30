import { LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Tip } from './Tip';

const VARIANTS = {
  primary:
    'bg-zinc-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(24_24_27/0.2)] hover:bg-zinc-800 active:bg-zinc-950 disabled:bg-zinc-300 disabled:shadow-none',
  brand: 'bg-brand-500 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2)] hover:bg-brand-600 disabled:bg-brand-200',
  secondary: 'bg-white text-zinc-800 shadow-card ring-1 ring-inset ring-line-strong hover:bg-zinc-50 hover:text-zinc-950 disabled:text-zinc-400',
  ghost: 'text-zinc-600 hover:bg-zinc-900/[0.05] hover:text-zinc-900 disabled:text-zinc-300',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-200',
  'danger-ghost': 'text-red-600 hover:bg-red-50 hover:text-red-700',
};

const SIZES = {
  xs: 'h-7 gap-1 rounded-md px-2 text-xs',
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-9 gap-2 rounded-[10px] px-3.5 text-sm',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[15px]',
};

export function Button({ variant = 'secondary', size = 'md', loading = false, className, children, disabled, ref, ...props }) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,color,box-shadow] duration-150 [&_svg]:size-4 [&_svg]:shrink-0',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && <LoaderCircle className="animate-spin" />}
      {children}
    </button>
  );
}

const ICON_SIZES = { xs: 'size-6 rounded-md [&_svg]:size-3.5', sm: 'size-7 rounded-lg [&_svg]:size-4', md: 'size-8 rounded-lg [&_svg]:size-[18px]', lg: 'size-10 rounded-xl [&_svg]:size-5' };

/** Square icon button with an optional tooltip. */
export function IconButton({ label, shortcut, side, size = 'md', active = false, tooltip = true, className, children, ref, ...props }) {
  const button = (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-zinc-500 transition-colors duration-150 hover:bg-zinc-900/[0.06] hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-40',
        ICON_SIZES[size],
        active && 'bg-zinc-900/[0.07] text-zinc-900',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
  if (!tooltip || !label) return button;
  return (
    <Tip label={label} shortcut={shortcut} side={side}>
      {button}
    </Tip>
  );
}
