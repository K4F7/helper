import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  className?: string;
  children: ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  className,
  children,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[1px]" />
        <RadixDialog.Content
          className={cn(
            "border-line bg-surface fixed top-1/2 left-1/2 z-50 flex max-h-[88vh] w-[min(1160px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border shadow-xl outline-none",
            className
          )}
        >
          <div className="border-line bg-subtle flex items-start justify-between gap-3 border-b px-4 py-3">
            <div className="min-w-0">
              <RadixDialog.Title className="text-ink text-base font-semibold">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="text-muted mt-0.5 text-xs">
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close
              className="border-line bg-surface text-muted hover:bg-subtle hover:text-ink inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border"
              aria-label="关闭"
            >
              <X className="h-4 w-4" />
            </RadixDialog.Close>
          </div>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
