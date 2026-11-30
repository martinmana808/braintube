import { useId } from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { Tip } from './Tip';

/**
 * Segmented control with a sliding highlight.
 * options: [{ value, label, icon?, title? }]
 */
export function Segmented({ value, onChange, options, className, size = 'sm', ariaLabel }) {
  const layoutId = useId();
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('grid auto-cols-fr grid-flow-col rounded-[10px] bg-zinc-900/[0.05] p-[3px]', className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        const button = (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.title || (typeof option.label === 'string' ? option.label : undefined)}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative isolate flex min-w-0 items-center justify-center gap-1 rounded-[7px] font-medium transition-colors duration-150 [&_svg]:size-3.5 [&_svg]:shrink-0',
              size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-[13px]',
              active ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 -z-10 rounded-[7px] bg-white shadow-[0_1px_2px_rgb(24_24_27/0.08),0_0_0_1px_rgb(24_24_27/0.05)]"
                transition={{ type: 'spring', bounce: 0.15, duration: 0.35 }}
              />
            )}
            {option.icon}
            {option.label && <span className="truncate">{option.label}</span>}
          </button>
        );
        return option.title && !option.label ? (
          <Tip key={option.value} label={option.title}>
            {button}
          </Tip>
        ) : (
          button
        );
      })}
    </div>
  );
}
