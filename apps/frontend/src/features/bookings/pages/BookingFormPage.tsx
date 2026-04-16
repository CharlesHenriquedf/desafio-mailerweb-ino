import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { formatDateTimeRange, isoToLocalInputValue } from "../../../shared/lib/date";
import { ApiError } from "../../../shared/lib/http/api-error";
import { readUserFacingErrorMessage } from "../../../shared/lib/http/user-message";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Modal } from "../../../shared/ui/Modal";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { Spinner } from "../../../shared/ui/Spinner";
import { listRooms } from "../../rooms/api";
import {
  cancelBooking,
  createBooking,
  getBooking,
  hydrateBookingRoomNames,
  updateBooking,
  type BookingDraft,
} from "../api";
import { BookingForm } from "../components/BookingForm";

function readBookingSaveErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 422) {
    if (/email|participant|u\+000a|valid email address/i.test(error.detail)) {
      return "Informe um ou mais e-mails válidos. Você pode separar os participantes por vírgula ou linha.";
    }

    return "Não foi possível salvar a reserva. Revise os dados e tente novamente.";
  }

  return readUserFacingErrorMessage(error, "Não foi possível salvar a reserva. Revise os dados e tente novamente.");
}

export function BookingFormPage() {
  const { bookingId } = useParams();
  const mode = bookingId ? "edit" : "create";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token, user } = useAuth();
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const roomsQuery = useQuery({
    enabled: Boolean(token),
    queryFn: () => listRooms(token as string),
    queryKey: ["rooms"],
  });

  // detalhe da reserva
  const bookingQuery = useQuery({
    enabled: Boolean(token && bookingId),
    queryFn: () => getBooking(token as string, bookingId as string),
    queryKey: ["booking", bookingId],
  });

  const hydratedBooking = useMemo(() => {
    if (!bookingQuery.data) {
      return null;
    }

    return hydrateBookingRoomNames([bookingQuery.data], roomsQuery.data ?? [])[0];
  }, [bookingQuery.data, roomsQuery.data]);

  const defaultValues = useMemo(() => {
    if (mode === "edit" && hydratedBooking) {
      return {
        endAtLocal: isoToLocalInputValue(hydratedBooking.endAt),
        participantsText: hydratedBooking.participants.join(", "),
        roomId: hydratedBooking.roomId,
        startAtLocal: isoToLocalInputValue(hydratedBooking.startAt),
        title: hydratedBooking.title,
      };
    }

    return {
      participantsText: user?.email ?? "",
    };
  }, [hydratedBooking, mode, user?.email]);

  const saveMutation = useMutation({
    mutationFn: async (draft: BookingDraft) => {
      if (mode === "edit" && bookingId) {
        return updateBooking(token as string, bookingId, draft);
      }

      return createBooking(token as string, draft);
    },
    onSuccess: async (_, draft) => {
      setConflictMessage(null);
      setServerError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        bookingId ? queryClient.invalidateQueries({ queryKey: ["booking", bookingId] }) : Promise.resolve(),
      ]);

      navigate(`/bookings?notice=${mode === "create" ? "created" : "updated"}`, {
        replace: true,
        state: { bookingDraft: draft },
      });
    },
    onError: (error) => {
      // conflito inline
      if (error instanceof ApiError && error.status === 409 && error.code === "BOOKING_CONFLICT") {
        setConflictMessage("Já existe uma reserva nesta sala para esse horário.");
        setServerError(null);
        return;
      }

      setConflictMessage(null);

      if (error instanceof ApiError && error.status === 404 && mode === "edit") {
        setServerError("A reserva que você tentou acessar não foi encontrada.");
        return;
      }

      setServerError(readBookingSaveErrorMessage(error));
    },
  });

  // cancelamento da reserva
  const cancelMutation = useMutation({
    mutationFn: async () => cancelBooking(token as string, bookingId as string),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["booking", bookingId] }),
      ]);
      navigate("/bookings?notice=canceled", { replace: true });
    },
    onError: (error) => {
      setCancelOpen(false);
      setServerError(readUserFacingErrorMessage(error, "Não foi possível cancelar a reserva agora."));
    },
  });

  const roomsError = readUserFacingErrorMessage(roomsQuery.error, "Não foi possível carregar as salas agora.");
  const bookingLoadError =
    bookingQuery.error instanceof ApiError
      ? bookingQuery.error
      : bookingQuery.error instanceof Error
        ? bookingQuery.error
        : null;

  // estados da tela
  const showLoading = roomsQuery.isLoading || (mode === "edit" && bookingQuery.isLoading);
  const showNotFound = mode === "edit" && bookingQuery.error instanceof ApiError && bookingQuery.error.status === 404;
  const showGenericLoadError = roomsQuery.isError || (mode === "edit" && bookingQuery.isError && !showNotFound);
  const canCancel = mode === "edit" && hydratedBooking?.status === "active";
  const isReadOnly = hydratedBooking?.status === "canceled";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reservas"
        title={mode === "create" ? "Nova reserva" : "Editar reserva"}
        description={
          mode === "create"
            ? "Preencha os dados para criar uma reserva de sala."
            : "Atualize as informações da reserva."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/bookings")}>
              Voltar para reservas
            </Button>
            {canCancel ? (
              <Button type="button" variant="danger" onClick={() => setCancelOpen(true)}>
                Cancelar reserva
              </Button>
            ) : null}
          </div>
        }
      />

      {showLoading ? (
        <Card eyebrow="Reservas" title="Carregando formulário">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Preparando os dados da reserva.
          </div>
        </Card>
      ) : showNotFound ? (
        <Card eyebrow="Reservas" title="Reserva não encontrada">
          <div className="space-y-4">
            <p className="text-sm text-surface-muted dark:text-night-muted">
              A reserva que você tentou acessar não existe ou não está mais disponível.
            </p>
            <div className="flex">
              <Button type="button" variant="secondary" onClick={() => navigate("/bookings")}>
                Voltar para reservas
              </Button>
            </div>
          </div>
        </Card>
      ) : showGenericLoadError ? (
        <Card eyebrow="Reservas" title="Não foi possível carregar o formulário">
          <div className="space-y-4">
            <Banner title="Tente novamente" tone="warning">
              {roomsQuery.isError
                ? roomsError
                : readUserFacingErrorMessage(bookingLoadError, "Não foi possível carregar a reserva agora.")}
            </Banner>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => void roomsQuery.refetch()}>
                Recarregar salas
              </Button>
              {mode === "edit" ? (
                <Button type="button" variant="ghost" onClick={() => void bookingQuery.refetch()}>
                  Recarregar reserva
                </Button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : roomsQuery.data ? (
        <div className={`grid gap-6 ${hydratedBooking ? "xl:grid-cols-[1.35fr_0.65fr]" : ""}`}>
          <Card title={mode === "create" ? "Criar reserva" : "Atualizar reserva"}>
            <BookingForm
              conflictMessage={conflictMessage}
              defaultValues={defaultValues}
              isReadOnly={Boolean(isReadOnly)}
              isSubmitting={saveMutation.isPending}
              mode={mode}
              onCancel={() => navigate("/bookings")}
              onSubmit={async (draft) => {
                setConflictMessage(null);
                setServerError(null);
                await saveMutation.mutateAsync(draft);
              }}
              rooms={roomsQuery.data}
              serverError={serverError}
            />
          </Card>

          {hydratedBooking ? (
            <Card eyebrow="Resumo" title={hydratedBooking.title}>
              <div className="space-y-2 text-sm text-surface-muted dark:text-night-muted">
                <p className="font-semibold text-surface-text dark:text-night-text">
                  {hydratedBooking.roomName ?? "Sala vinculada"}
                </p>
                <p>{formatDateTimeRange(hydratedBooking.startAt, hydratedBooking.endAt)}</p>
                <p>
                  {hydratedBooking.participants.length}{" "}
                  {hydratedBooking.participants.length === 1 ? "participante" : "participantes"}
                </p>
                <p>{hydratedBooking.status === "active" ? "Reserva ativa." : "Reserva cancelada."}</p>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      <Modal
        open={cancelOpen}
        title="Cancelar reserva"
        description="Tem certeza que deseja cancelar esta reserva?"
        confirmLabel="Confirmar cancelamento"
        confirmVariant="danger"
        isBusy={cancelMutation.isPending}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => void cancelMutation.mutateAsync()}
      >
        {hydratedBooking ? (
          <div className="rounded-card border border-surface-border bg-surface-soft/70 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted">
            <p className="font-semibold text-surface-text dark:text-night-text">{hydratedBooking.title}</p>
            <p className="mt-1">{hydratedBooking.roomName ?? "Sala vinculada"}</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
