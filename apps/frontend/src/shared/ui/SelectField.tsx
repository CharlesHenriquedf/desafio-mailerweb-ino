import { forwardRef, type SelectHTMLAttributes } from "react";

import { cn } from "../lib/cn";

type Option = {
  label: string;
  value: string;
};

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  error?: string;
  hint?: string;
  label: string;
  options: Option[];
};

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { className, error, hint, label, options, ...props },
  ref,
) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-semibold text-surface-text dark:text-night-text">{label}</span>
      <select
        ref={ref}
        className={cn(
          "w-full rounded-input border bg-white px-4 py-3 text-sm text-surface-text outline-none transition focus:border-brand-secondary focus:ring-2 focus:ring-brand-secondary/20 dark:bg-night-card dark:text-night-text",
          error
            ? "border-feedback-error focus:border-feedback-error focus:ring-feedback-error/20 dark:border-feedback-error"
            : "border-surface-border dark:border-night-border",
          className,
        )}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <span className="text-sm font-medium text-feedback-error dark:text-rose-200">{error}</span>
      ) : hint ? (
        <span className="text-sm text-surface-muted dark:text-night-muted">{hint}</span>
      ) : null}
    </label>
  );
});
