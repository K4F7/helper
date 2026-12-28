import type { HTMLAttributes } from "react";

import { cn } from "@/lib/cn";

type BadgeVariant = "neutral" | "brand" | "pending" | "danger" | "warn";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-line bg-subtle text-ink",
  brand: "border-brand-border bg-brand-soft text-brand",
  pending: "border-pending-border bg-pending-soft text-pending",
  danger: "border-danger-border bg-danger-soft text-danger",
  warn: "border-warn-border bg-warn-soft text-warn",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-tight font-medium",
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
