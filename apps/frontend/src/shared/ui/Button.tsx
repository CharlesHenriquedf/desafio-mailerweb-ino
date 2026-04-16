import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "../lib/cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "compact";
  variant?: "primary" | "secondary" | "ghost" | "danger";
};

const baseClassName =
  "inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const variants = {
  primary:
    "border-brand-primary bg-gradient-to-r from-brand-primary to-brand-primaryStrong text-white shadow-glow focus-visible:outline-brand-primary",
  secondary:
    "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary hover:bg-brand-secondary/15 focus-visible:outline-brand-secondary dark:border-brand-secondary/30 dark:bg-brand-secondary/20 dark:text-indigo-200",
  ghost:
    "border-surface-border bg-white/80 text-surface-text hover:bg-surface-soft focus-visible:outline-brand-secondary dark:border-night-border dark:bg-night-card/80 dark:text-night-text dark:hover:bg-night-soft",
  danger:
    "border-feedback-error bg-feedback-error text-white hover:bg-red-700 focus-visible:outline-feedback-error dark:border-feedback-error dark:bg-feedback-error dark:text-white",
} as const;

const tones = {
  compact: "min-h-9 px-3 py-2 text-xs",
  default: "min-h-11",
} as const;

export function Button({
  children,
  className,
  icon,
  tone = "default",
  variant = "primary",
  ...props
}: ButtonProps) {
  return (
    <button className={cn(baseClassName, variants[variant], tones[tone], className)} {...props}>
      {icon}
      {children}
    </button>
  );
}
