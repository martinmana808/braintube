import { Tooltip } from 'radix-ui';
import { Kbd } from './Kbd';

export function TipProvider({ children }) {
  return (
    <Tooltip.Provider delayDuration={350} skipDelayDuration={150}>
      {children}
    </Tooltip.Provider>
  );
}

/** Tooltip around a single focusable child. */
export function Tip({ label, shortcut, side = 'top', align = 'center', children }) {
  if (!label) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className="z-[200] flex items-center gap-2 rounded-lg bg-zinc-900 px-2 py-1 text-xs font-medium text-white shadow-lg data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in"
        >
          {label}
          {shortcut && <Kbd tone="dark">{shortcut}</Kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
