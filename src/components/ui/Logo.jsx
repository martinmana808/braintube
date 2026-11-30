import { useId } from 'react';
import { cn } from '../../lib/cn';

export function LogoMark({ size = 28, className }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={cn('shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4ade80" />
          <stop offset="1" stopColor="#16a34a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <path d="M18 32c0-9 6-15 14-15s14 6 14 15" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M18 32c0 9 6 15 14 15s14-6 14-15" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M28 24.5v15a1.5 1.5 0 0 0 2.3 1.3l11.6-7.5a1.5 1.5 0 0 0 0-2.6l-11.6-7.5a1.5 1.5 0 0 0-2.3 1.3z" fill="#fff" />
    </svg>
  );
}

export function Wordmark({ className }) {
  return (
    <span className={cn('text-[15px] font-semibold tracking-[-0.02em] text-zinc-900', className)}>
      Brain<span className="text-zinc-400">Tube</span>
    </span>
  );
}
