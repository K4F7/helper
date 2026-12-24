import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  className?: string;
  children: ReactNode;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  subtitle,
  className,
  children,
}: SheetProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[1px]" />
        <RadixDialog.Content
          className={cn(
            'fixed right-0 top-0 bottom-0 z-50 flex w-[min(520px,100vw)] flex-col border-l border-line bg-surface shadow-2xl outline-none',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-line bg-subtle px-4 py-3.5">
            <div className="min-w-0">
              <RadixDialog.Title className="text-base font-semibold text-ink">
                {title}
              </RadixDialog.Title>
              {subtitle ? (
                <RadixDialog.Description className="mt-0.5 text-xs text-muted">
                  {subtitle}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:bg-subtle hover:text-ink cursor-pointer"
              aria-label="关闭"
            >
              <X className="h-4 w-4" />
            </RadixDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
