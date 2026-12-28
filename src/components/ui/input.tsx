import { forwardRef, type InputHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "border-line bg-surface text-ink placeholder:text-muted/80 focus:border-brand focus:ring-brand/15 h-8 w-full rounded-lg border px-2.5 text-xs transition outline-none focus:ring-2",
        className
      )}
      {...props}
    />
  );
});
