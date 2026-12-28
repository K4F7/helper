import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ComponentPropsWithoutRef, ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export const TooltipContent = ({
  className,
  sideOffset = 5,
  collisionPadding = 10,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        "bg-ink z-50 max-w-xs rounded-md px-2 py-1 text-[11px] leading-snug text-white shadow-md select-none",
        className
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
);

interface QuickTipProps {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
}

export const QuickTip = ({
  content,
  children,
  side = "top",
}: QuickTipProps) => {
  const hasContent =
    content !== null &&
    content !== undefined &&
    content !== false &&
    content !== "" &&
    content !== 0;

  if (hasContent) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side={side}>{content}</TooltipContent>
      </Tooltip>
    );
  }

  return children;
};
