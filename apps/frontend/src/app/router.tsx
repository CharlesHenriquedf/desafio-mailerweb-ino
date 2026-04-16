import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { LoginPage } from "../features/auth/pages/LoginPage";
import { BookingFormPage } from "../features/bookings/pages/BookingFormPage";
import { BookingsPage } from "../features/bookings/pages/BookingsPage";
import { RoomsPage } from "../features/rooms/pages/RoomsPage";
import { Spinner } from "../shared/ui/Spinner";
import { AppShell } from "./AppShell";
import { useAuth } from "./auth";

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isReady, user } = useAuth();
  const location = useLocation();

  if (!isReady) {
    return (
      <div className="page-frame items-center justify-center">
        <div className="soft-panel flex items-center gap-3 px-5 py-4">
          <Spinner />
          <span className="text-sm font-medium text-surface-muted dark:text-night-muted">
            Carregando sessao...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  return <AppShell>{children}</AppShell>;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* rotas protegidas */}
        <Route
          path="/rooms"
          element={
            <ProtectedRoute>
              <RoomsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookings"
          element={
            <ProtectedRoute>
              <BookingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookings/new"
          element={
            <ProtectedRoute>
              <BookingFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookings/:bookingId/edit"
          element={
            <ProtectedRoute>
              <BookingFormPage />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate replace to="/rooms" />} />
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes>
    </BrowserRouter>
  );
}
