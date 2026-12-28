import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/cn";

export interface CompactSelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly displayLabel?: string;
}

interface CompactSelectProps<T extends string> {
  ariaLabel: string;
  value: T;
  active?: boolean;
  options: readonly CompactSelectOption<T>[];
  onChange: (value: T) => void;
}

export function CompactSelect<T extends string>({
  ariaLabel,
  value,
  active = false,
  options,
  onChange,
}: CompactSelectProps<T>) {
  const current = options.find((opt) => opt.value === value) ?? options[0];
  const displayText = current ? (current.displayLabel ?? current.label) : "";

  return (
    <div
      className={cn(
        "has-[select:focus-visible]:border-brand has-[select:focus-visible]:ring-brand/15 relative inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] transition has-[select:focus-visible]:ring-2",
        active
          ? "border-brand-border bg-brand-soft text-brand font-semibold"
          : "border-line bg-surface text-ink hover:border-line-strong font-medium"
      )}
    >
      <span className="pointer-events-none whitespace-nowrap">
        {displayText}
      </span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none h-3 w-3 shrink-0",
          active ? "text-brand" : "text-muted"
        )}
      />
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => {
          const matched = options.find((opt) => opt.value === e.target.value);

          if (matched) {
            onChange(matched.value);
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
