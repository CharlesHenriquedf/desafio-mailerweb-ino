import { useEffect, type ReactNode } from "react";

import { Button } from "./Button";

type ModalProps = {
  children?: ReactNode;
  confirmLabel: string;
  confirmVariant?: "primary" | "secondary" | "ghost" | "danger";
  description: string;
  isBusy?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  open: boolean;
  title: string;
  cancelLabel?: string;
};

export function Modal({
  children,
  confirmLabel,
  confirmVariant = "primary",
  description,
  isBusy = false,
  onClose,
  onConfirm,
  open,
  title,
  cancelLabel = "Voltar",
}: ModalProps) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isBusy, onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-night-card/55 px-4 py-6 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-modal border border-surface-border bg-surface-card p-6 shadow-soft dark:border-night-border dark:bg-night-card">
        <div className="space-y-3">
          <span className="hero-chip">Confirmacao</span>
          <div>
            <h2 className="text-2xl font-bold text-surface-text dark:text-night-text">{title}</h2>
            <p className="mt-2 text-sm text-surface-muted dark:text-night-muted">{description}</p>
          </div>
          {children}
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose} disabled={isBusy}>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} disabled={isBusy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
