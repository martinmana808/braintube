import { DropdownMenu } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Kbd } from './Kbd';

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;
export const MenuRadioGroup = DropdownMenu.RadioGroup;

export function MenuContent({ children, align = 'start', side = 'bottom', className, ...props }) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        side={side}
        sideOffset={6}
        collisionPadding={8}
        className={cn(
          'z-[60] min-w-52 overflow-hidden rounded-xl bg-white p-1 shadow-pop outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in',
          className,
        )}
        {...props}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

const itemClass =
  'relative flex h-8 cursor-default select-none items-center gap-2.5 rounded-lg px-2 text-[13px] text-zinc-700 outline-none transition-colors data-[disabled]:pointer-events-none data-[highlighted]:bg-zinc-900/[0.05] data-[highlighted]:text-zinc-900 data-[disabled]:opacity-40';

export function MenuItem({ icon, shortcut, hint, tone, children, className, ...props }) {
  return (
    <DropdownMenu.Item
      className={cn(itemClass, tone === 'danger' && 'text-red-600 data-[highlighted]:bg-red-50 data-[highlighted]:text-red-700', className)}
      {...props}
    >
      {icon && <span className={cn('text-zinc-400 [&_svg]:size-4', tone === 'danger' && 'text-red-500')}>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-xs text-zinc-400">{hint}</span>}
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </DropdownMenu.Item>
  );
}

export function MenuRadioItem({ children, value, ...props }) {
  return (
    <DropdownMenu.RadioItem value={value} className={cn(itemClass, 'pl-8')} {...props}>
      <DropdownMenu.ItemIndicator className="absolute left-2 text-brand-600">
        <Check className="size-4" />
      </DropdownMenu.ItemIndicator>
      <span className="truncate">{children}</span>
    </DropdownMenu.RadioItem>
  );
}

export function MenuLabel({ children }) {
  return <DropdownMenu.Label className="px-2 pb-1 pt-2 text-[11px] font-medium text-zinc-400">{children}</DropdownMenu.Label>;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-zinc-100" />;
}
