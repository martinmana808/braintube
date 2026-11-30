import { cn } from '../../lib/cn';

export function Kbd({ children, tone = 'light', className }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] px-1 font-mono text-[10.5px] font-medium leading-none',
        tone === 'dark' ? 'bg-white/15 text-white/80' : 'bg-white text-zinc-500 shadow-[0_0_0_1px_rgb(24_24_27/0.08),0_1px_0_rgb(24_24_27/0.08)]',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
