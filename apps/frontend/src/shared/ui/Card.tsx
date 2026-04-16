import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "../lib/cn";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  actions?: ReactNode;
  eyebrow?: ReactNode;
  title?: ReactNode;
};

export function Card({ actions, children, className, eyebrow, title, ...props }: CardProps) {
  return (
    <section className={cn("panel-shell p-5 sm:p-6", className)} {...props}>
      {(title || eyebrow || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            {eyebrow ? (
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-surface-muted dark:text-night-muted">
                {eyebrow}
              </p>
            ) : null}
            {title ? <h2 className="text-lg font-bold text-surface-text dark:text-night-text">{title}</h2> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      )}
      {children}
    </section>
  );
}
