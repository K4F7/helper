import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          'h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink placeholder:text-muted/80 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15',
          className,
        )}
        {...props}
      />
    );
  },
);
