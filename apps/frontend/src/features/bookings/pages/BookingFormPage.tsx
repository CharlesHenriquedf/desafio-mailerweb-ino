import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { isoToLocalInputValue } from "../../../shared/lib/date";
import { ApiError } from "../../../shared/lib/http/api-error";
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

function readApiErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    return error.detail;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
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
      if (error instanceof ApiError && error.status === 409 && error.code === "BOOKING_CONFLICT") {
        setConflictMessage("Ja existe uma reserva ativa nesta sala para o intervalo informado.");
        setServerError(null);
        return;
      }

      setConflictMessage(null);

      if (error instanceof ApiError && error.status === 404 && mode === "edit") {
        setServerError("A reserva nao existe mais. Volte para a lista e recarregue o contexto.");
        return;
      }

      setServerError(readApiErrorMessage(error, "Nao foi possivel salvar a reserva agora."));
    },
  });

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
      setServerError(readApiErrorMessage(error, "Nao foi possivel cancelar a reserva agora."));
    },
  });

  const roomsError = readApiErrorMessage(roomsQuery.error, "Nao foi possivel carregar as salas agora.");
  const bookingLoadError =
    bookingQuery.error instanceof ApiError
      ? bookingQuery.error
      : bookingQuery.error instanceof Error
        ? bookingQuery.error
        : null;

  const showLoading = roomsQuery.isLoading || (mode === "edit" && bookingQuery.isLoading);
  const showNotFound = mode === "edit" && bookingQuery.error instanceof ApiError && bookingQuery.error.status === 404;
  const showGenericLoadError = roomsQuery.isError || (mode === "edit" && bookingQuery.isError && !showNotFound);
  const canCancel = mode === "edit" && hydratedBooking?.status === "active";
  const isReadOnly = hydratedBooking?.status === "canceled";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={mode === "create" ? "Booking create" : "Booking edit"}
        title={mode === "create" ? "Nova reserva" : "Editar reserva"}
        description="O create e o edit compartilham a mesma fundacao. O submit usa o backend real para create, update, cancel e tratamento de conflito 409."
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
        <Card eyebrow="Bookings" title="Carregando formulario">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Preparando salas e dados da reserva para o formulario.
          </div>
        </Card>
      ) : showNotFound ? (
        <Card eyebrow="Bookings" title="Reserva nao encontrada">
          <div className="space-y-4">
            <Banner title="Recurso ausente" tone="warning">
              A reserva solicitada nao foi encontrada no backend real.
            </Banner>
            <div className="flex">
              <Button type="button" variant="secondary" onClick={() => navigate("/bookings")}>
                Voltar para a listagem
              </Button>
            </div>
          </div>
        </Card>
      ) : showGenericLoadError ? (
        <Card eyebrow="Bookings" title="Falha ao carregar formulario">
          <div className="space-y-4">
            <Banner title="Erro generico" tone="warning">
              {roomsQuery.isError ? roomsError : readApiErrorMessage(bookingLoadError, "Falha ao carregar a reserva.")}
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
        <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
          <Card
            eyebrow={mode === "create" ? "Formulario" : hydratedBooking?.roomName ?? "Formulario"}
            title={mode === "create" ? "Criar reserva" : "Atualizar reserva"}
          >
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

          <div className="space-y-4">
            <Card eyebrow="Flow" title="Estados obrigatorios">
              <ul className="space-y-3 text-sm leading-6 text-surface-muted dark:text-night-muted">
                <li>409 permanece na pagina e aparece como banner visivel acima do formulario.</li>
                <li>404 no edit abre um estado de recurso ausente, sem falha silenciosa.</li>
                <li>422 e falhas genericas retornam como feedback de formulario, nao como redirect.</li>
              </ul>
            </Card>

            <Card eyebrow="Payload" title="Transformacoes antes do submit">
              <ul className="space-y-3 text-sm leading-6 text-surface-muted dark:text-night-muted">
                <li>participants sao separados por virgula, trimados, lowercased e deduplicados.</li>
                <li>start_at e end_at saem de datetime-local para ISO 8601 com timezone.</li>
                <li>room_id e isolado na camada de API para nao contaminar a pagina.</li>
              </ul>
            </Card>

            {hydratedBooking ? (
              <Card eyebrow="Current booking" title={hydratedBooking.title}>
                <div className="space-y-2 text-sm text-surface-muted dark:text-night-muted">
                  <p className="font-semibold text-surface-text dark:text-night-text">
                    {hydratedBooking.roomName ?? "Sala vinculada"}
                  </p>
                  <p>
                    Status atual:{" "}
                    <span className="font-semibold text-surface-text dark:text-night-text">
                      {hydratedBooking.status === "active" ? "ativa" : "cancelada"}
                    </span>
                  </p>
                  <p>Participantes persistidos: {hydratedBooking.participants.length}</p>
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      <Modal
        open={cancelOpen}
        title="Cancelar esta reserva?"
        description="O cancelamento continua logico. A reserva permanece na listagem com status canceled."
        confirmLabel="Cancelar reserva"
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
