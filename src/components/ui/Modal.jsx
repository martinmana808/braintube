import { AlertDialog, Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button, IconButton } from './Button';

const overlayClass =
  'fixed inset-0 z-50 bg-zinc-950/20 backdrop-blur-[3px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in';

/** Centered dialog with title, optional description and a close button. */
export function Modal({ open, onOpenChange, title, description, icon, children, className, width = 480 }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content
          style={{ width: `min(calc(100vw - 24px), ${width}px)` }}
          className={cn(
            'fixed left-1/2 top-[max(24px,10vh)] z-50 max-h-[calc(100dvh-48px)] -translate-x-1/2 overflow-y-auto rounded-2xl bg-white shadow-pop outline-none scroll-quiet data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in',
            className,
          )}
        >
          <div className="flex items-start gap-3 px-5 pb-1 pt-5">
            {icon && (
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900/[0.05] text-zinc-700 [&_svg]:size-[18px]">
                {icon}
              </div>
            )}
            <div className="min-w-0 flex-1 pr-8">
              <Dialog.Title className="text-[15px] font-semibold tracking-[-0.01em] text-zinc-900">{title}</Dialog.Title>
              <Dialog.Description className={cn('mt-0.5 text-[13px] text-zinc-500', !description && 'sr-only')}>
                {description || title}
              </Dialog.Description>
            </div>
          </div>
          <div className="px-5 pb-5 pt-3">{children}</div>
          <Dialog.Close asChild>
            <IconButton label="Close" tooltip={false} size="sm" className="absolute right-3.5 top-3.5">
              <X />
            </IconButton>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Confirmation dialog for destructive actions. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', tone = 'danger', onConfirm }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlayClass} />
        <AlertDialog.Content className="fixed left-1/2 top-[max(24px,18vh)] z-50 w-[min(calc(100vw-24px),400px)] -translate-x-1/2 rounded-2xl bg-white p-5 shadow-pop outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in">
          <AlertDialog.Title className="text-[15px] font-semibold text-zinc-900">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">{description}</AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button size="sm">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button size="sm" variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
