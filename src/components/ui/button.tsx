import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

type ButtonVariant = "default" | "primary" | "danger" | "ghost";

type ButtonSize = "default" | "sm" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    "border border-line bg-surface text-ink hover:bg-subtle disabled:opacity-45 disabled:cursor-not-allowed",
  primary:
    "border border-brand bg-brand text-white hover:bg-brand-hover disabled:opacity-45 disabled:cursor-not-allowed",
  danger:
    "border border-danger-border bg-surface text-danger hover:bg-danger-soft disabled:opacity-45 disabled:cursor-not-allowed",
  ghost:
    "border border-transparent bg-transparent text-muted hover:bg-subtle hover:text-ink disabled:opacity-45",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: "h-8 px-3 text-xs rounded-lg",
  sm: "h-7 px-2.5 text-xs rounded-lg",
  icon: "h-7 w-7 rounded-lg p-0",
};

export const Button = ({
  className,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}: ButtonProps) => {
  const buttonClassName = cn(
    "inline-flex cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors select-none",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className
  );

  if (type === "submit") {
    return <button type="submit" className={buttonClassName} {...props} />;
  }

  if (type === "reset") {
    return <button type="reset" className={buttonClassName} {...props} />;
  }

  return <button type="button" className={buttonClassName} {...props} />;
};
