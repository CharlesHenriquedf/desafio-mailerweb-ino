import { cn } from "../lib/cn";

type BadgeProps = {
  children: string;
  tone?: "neutral" | "info";
};

const tones = {
  info: "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary dark:border-brand-secondary/30 dark:bg-brand-secondary/20 dark:text-indigo-200",
  neutral:
    "border-surface-border bg-surface-soft text-surface-text dark:border-night-border dark:bg-night-soft dark:text-night-text",
} as const;

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold", tones[tone])}>
      {children}
    </span>
  );
}
