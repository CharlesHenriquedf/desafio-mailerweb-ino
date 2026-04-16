import type { ReactNode } from "react";

type PageHeaderProps = {
  actions?: ReactNode;
  description: string;
  eyebrow?: string;
  title: string;
};

export function PageHeader({ actions, description, eyebrow, title }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-surface-border/80 pb-5 dark:border-night-border/80 md:flex-row md:items-end md:justify-between">
      <div className="space-y-3">
        {eyebrow ? <span className="hero-chip">{eyebrow}</span> : null}
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight text-surface-text dark:text-night-text sm:text-4xl">
            {title}
          </h1>
          <p className="max-w-3xl text-sm text-surface-muted dark:text-night-muted sm:text-base">{description}</p>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
