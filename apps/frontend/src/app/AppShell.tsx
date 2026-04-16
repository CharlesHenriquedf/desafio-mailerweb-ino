import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";

import { cn } from "../shared/lib/cn";
import { Button } from "../shared/ui/Button";
import { useAuth } from "./auth";
import { useTheme } from "./theme";

export function AppShell({ children }: { children: ReactNode }) {
  const { signOut, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  function handleLogout() {
    signOut();
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  return (
    <div className="page-frame">
      <header className="soft-panel sticky top-4 z-30 mb-8 px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-secondary">
                {import.meta.env.VITE_APP_TITLE ?? "MailerWeb Booking"}
              </p>
              <p className="font-heading text-xl font-extrabold text-surface-text dark:text-night-text">
                Frontend phase 10
              </p>
            </div>
            <span className="rounded-full border border-surface-border bg-white/70 px-3 py-1 text-xs font-medium text-surface-muted dark:border-night-border dark:bg-night-card/80 dark:text-night-muted">
              {location.pathname}
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-2">
            <NavLink
              className={({ isActive }) =>
                cn(
                  "rounded-full border px-4 py-2 text-sm font-semibold transition",
                  isActive
                    ? "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary dark:border-brand-secondary/30 dark:bg-brand-secondary/20 dark:text-indigo-200"
                    : "border-surface-border bg-white/75 text-surface-text hover:bg-surface-soft dark:border-night-border dark:bg-night-card/80 dark:text-night-text dark:hover:bg-night-soft",
                )
              }
              to="/rooms"
            >
              Salas
            </NavLink>
            <NavLink
              className={({ isActive }) =>
                cn(
                  "rounded-full border px-4 py-2 text-sm font-semibold transition",
                  isActive
                    ? "border-brand-secondary/20 bg-brand-secondary/10 text-brand-secondary dark:border-brand-secondary/30 dark:bg-brand-secondary/20 dark:text-indigo-200"
                    : "border-surface-border bg-white/75 text-surface-text hover:bg-surface-soft dark:border-night-border dark:bg-night-card/80 dark:text-night-text dark:hover:bg-night-soft",
                )
              }
              to="/bookings"
            >
              Reservas
            </NavLink>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <Button tone="compact" variant="ghost" onClick={toggleTheme}>
              {theme === "light" ? "Dark mode" : "Light mode"}
            </Button>
            {user ? (
              <span className="rounded-full border border-surface-border bg-white/75 px-3 py-2 text-xs font-medium text-surface-muted dark:border-night-border dark:bg-night-card/80 dark:text-night-muted">
                {user.email}
              </span>
            ) : null}
            <Button tone="compact" variant="secondary" onClick={handleLogout}>
              Logout
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
