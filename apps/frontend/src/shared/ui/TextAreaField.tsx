import { forwardRef, type TextareaHTMLAttributes } from "react";

import { cn } from "../lib/cn";

type TextAreaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  error?: string;
  hint?: string;
  label: string;
};

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(function TextAreaField(
  { className, error, hint, label, rows = 4, ...props },
  ref,
) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-semibold text-surface-text dark:text-night-text">{label}</span>
      <textarea
        {...props}
        ref={ref}
        rows={rows}
        className={cn(
          "w-full rounded-input border bg-white px-4 py-3 text-sm text-surface-text outline-none transition placeholder:text-surface-muted focus:border-brand-secondary focus:ring-2 focus:ring-brand-secondary/20 dark:bg-night-card dark:text-night-text dark:placeholder:text-night-muted",
          error
            ? "border-feedback-error focus:border-feedback-error focus:ring-feedback-error/20 dark:border-feedback-error"
            : "border-surface-border dark:border-night-border",
          className,
        )}
      />
      {error ? (
        <span className="text-sm font-medium text-feedback-error dark:text-rose-200">{error}</span>
      ) : hint ? (
        <span className="text-sm text-surface-muted dark:text-night-muted">{hint}</span>
      ) : null}
    </label>
  );
});
