import type { ReactNode } from "react";

import { cn } from "../lib/cn";

type BannerProps = {
  children: ReactNode;
  title: string;
  tone?: "error" | "warning" | "success" | "info";
};

const tones = {
  error:
    "border-feedback-error/20 bg-feedback-errorSoft text-feedback-error dark:border-feedback-error/35 dark:bg-feedback-error/15 dark:text-rose-200",
  warning:
    "border-feedback-warning/20 bg-feedback-warningSoft text-feedback-warning dark:border-feedback-warning/35 dark:bg-feedback-warning/15 dark:text-amber-200",
  success:
    "border-feedback-success/20 bg-feedback-successSoft text-feedback-success dark:border-feedback-success/35 dark:bg-feedback-success/15 dark:text-emerald-200",
  info:
    "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary dark:border-brand-secondary/35 dark:bg-brand-secondary/20 dark:text-indigo-200",
} as const;

export function Banner({ children, title, tone = "info" }: BannerProps) {
  return (
    <div className={cn("rounded-modal border px-4 py-3", tones[tone])}>
      <p className="font-semibold">{title}</p>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  );
}
