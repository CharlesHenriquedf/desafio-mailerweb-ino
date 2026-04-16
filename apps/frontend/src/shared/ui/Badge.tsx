import { cn } from "../lib/cn";

type BadgeProps = {
  children: string;
  tone?: "neutral" | "info" | "success" | "warning";
};

const tones = {
  info: "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary dark:border-brand-secondary/30 dark:bg-brand-secondary/20 dark:text-indigo-200",
  neutral:
    "border-surface-border bg-surface-soft text-surface-text dark:border-night-border dark:bg-night-soft dark:text-night-text",
  success:
    "border-feedback-success/20 bg-feedback-successSoft text-feedback-success dark:border-feedback-success/35 dark:bg-feedback-success/15 dark:text-emerald-200",
  warning:
    "border-feedback-warning/20 bg-feedback-warningSoft text-feedback-warning dark:border-feedback-warning/35 dark:bg-feedback-warning/15 dark:text-amber-200",
} as const;

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold", tones[tone])}>
      {children}
    </span>
  );
}
