import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { formatDateTimeRange, formatParticipants } from "../../../shared/lib/date";
import { ApiError } from "../../../shared/lib/http/api-error";
import { Badge } from "../../../shared/ui/Badge";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Modal } from "../../../shared/ui/Modal";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { Spinner } from "../../../shared/ui/Spinner";
import { listRooms } from "../../rooms/api";
import { cancelBooking, hydrateBookingRoomNames, listBookings, type Booking } from "../api";

const successNotices: Record<string, string> = {
  canceled: "Reserva cancelada com sucesso.",
  created: "Reserva criada com sucesso.",
  updated: "Reserva atualizada com sucesso.",
};

type CancelFeedback = {
  message: string;
  tone: "error" | "warning";
  title: string;
};

export function BookingsPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const [cancelFeedback, setCancelFeedback] = useState<CancelFeedback | null>(null);

  const roomsQuery = useQuery({
    enabled: Boolean(token),
    queryFn: () => listRooms(token as string),
    queryKey: ["rooms"],
  });

  const bookingsQuery = useQuery({
    enabled: Boolean(token),
    queryFn: () => listBookings(token as string),
    queryKey: ["bookings"],
  });

  const hydratedBookings = useMemo(
    () => hydrateBookingRoomNames(bookingsQuery.data ?? [], roomsQuery.data ?? []),
    [bookingsQuery.data, roomsQuery.data],
  );

  const cancelMutation = useMutation({
    mutationFn: async (bookingId: string) => cancelBooking(token as string, bookingId),
    onSuccess: async () => {
      setBookingToCancel(null);
      setCancelFeedback(null);
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      navigate("/bookings?notice=canceled", { replace: true });
    },
    onError: async (error) => {
      setBookingToCancel(null);

      if (error instanceof ApiError && error.status === 422) {
        setCancelFeedback({
          message: "A reserva ja estava cancelada. A listagem foi recarregada para refletir o estado atual.",
          tone: "warning",
          title: "Reserva ja cancelada",
        });
      } else if (error instanceof ApiError) {
        setCancelFeedback({
          message: error.detail,
          tone: "error",
          title: "Falha ao cancelar",
        });
      } else {
        setCancelFeedback({
          message: "Nao foi possivel cancelar a reserva agora.",
          tone: "error",
          title: "Falha ao cancelar",
        });
      }

      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });

  const listError =
    bookingsQuery.error instanceof ApiError
      ? bookingsQuery.error.detail
      : bookingsQuery.error instanceof Error
        ? bookingsQuery.error.message
        : "Nao foi possivel carregar as reservas agora.";

  const noticeKey = searchParams.get("notice") ?? "";
  const noticeMessage = successNotices[noticeKey];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bookings"
        title="Reservas ativas e historico de cancelamento"
        description="O slice 10B usa apenas o contrato real do backend. Sem dashboards extras, sem filtros avancados e sem qualquer UI de worker ou outbox."
        actions={
          <Button onClick={() => navigate("/bookings/new")}>
            Nova reserva
          </Button>
        }
      />

      {noticeMessage ? (
        <Banner title="Feedback de sucesso" tone="success">
          {noticeMessage}
        </Banner>
      ) : null}

      {cancelFeedback ? (
        <Banner title={cancelFeedback.title} tone={cancelFeedback.tone}>
          {cancelFeedback.message}
        </Banner>
      ) : null}

      {bookingsQuery.isLoading ? (
        <Card eyebrow="Bookings" title="Carregando reservas">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Sincronizando a listagem com <code className="font-mono text-xs">GET /bookings</code>.
          </div>
        </Card>
      ) : bookingsQuery.isError ? (
        <Card eyebrow="Bookings" title="Falha ao carregar reservas">
          <div className="space-y-4">
            <Banner title="Erro generico" tone="warning">
              {listError}
            </Banner>
            <div className="flex">
              <Button type="button" variant="secondary" onClick={() => void bookingsQuery.refetch()}>
                Tentar novamente
              </Button>
            </div>
          </div>
        </Card>
      ) : hydratedBookings.length > 0 ? (
        <div className="grid gap-4">
          {hydratedBookings.map((booking) => {
            const roomLabel = booking.roomName ?? "Sala vinculada";

            return (
              <Card
                key={booking.id}
                actions={
                  <>
                    <Badge tone={booking.status === "active" ? "success" : "warning"}>
                      {booking.status === "active" ? "Ativa" : "Cancelada"}
                    </Badge>
                    {booking.status === "active" ? (
                      <>
                        <Button
                          tone="compact"
                          variant="secondary"
                          onClick={() => navigate(`/bookings/${booking.id}/edit`)}
                        >
                          Editar
                        </Button>
                        <Button
                          tone="compact"
                          variant="ghost"
                          onClick={() => setBookingToCancel(booking)}
                        >
                          Cancelar
                        </Button>
                      </>
                    ) : null}
                  </>
                }
                eyebrow={roomLabel}
                title={booking.title}
              >
                <div className="grid gap-4 md:grid-cols-[1.25fr_0.75fr]">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-surface-text dark:text-night-text">
                      {formatDateTimeRange(booking.startAt, booking.endAt)}
                    </p>
                    <p className="text-sm leading-6 text-surface-muted dark:text-night-muted">
                      Participantes: {formatParticipants(booking.participants)}
                    </p>
                    {booking.status === "canceled" ? (
                      <p className="text-sm text-surface-muted dark:text-night-muted">
                        O cancelamento permanece visivel na lista para refletir o contrato real do backend.
                      </p>
                    ) : null}
                  </div>
                  <div className="rounded-card border border-surface-border bg-surface-soft/70 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted">
                    <p className="font-semibold text-surface-text dark:text-night-text">Contrato real</p>
                    <p className="mt-2">Sala: {roomLabel}</p>
                    <p className="mt-2">
                      Room ID: <span className="font-mono text-xs">{booking.roomId}</span>
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card eyebrow="Bookings" title="Nenhuma reserva encontrada">
          <p className="text-sm text-surface-muted dark:text-night-muted">
            O backend respondeu sem itens. O slice 10B trata esse estado sem abrir telas extras nem filtros fora do escopo.
          </p>
        </Card>
      )}

      <Modal
        open={Boolean(bookingToCancel)}
        title="Cancelar reserva"
        description="O cancelamento e logico. A reserva continua visivel na listagem com status canceled."
        confirmLabel="Confirmar cancelamento"
        confirmVariant="danger"
        isBusy={cancelMutation.isPending}
        onClose={() => setBookingToCancel(null)}
        onConfirm={() => {
          if (bookingToCancel) {
            cancelMutation.mutate(bookingToCancel.id);
          }
        }}
      >
        {bookingToCancel ? (
          <div className="rounded-card border border-surface-border bg-surface-soft/70 p-4 text-sm text-surface-muted dark:border-night-border dark:bg-night-soft/80 dark:text-night-muted">
            <p className="font-semibold text-surface-text dark:text-night-text">{bookingToCancel.title}</p>
            <p className="mt-1">{bookingToCancel.roomName ?? "Sala vinculada"}</p>
            <p>{formatDateTimeRange(bookingToCancel.startAt, bookingToCancel.endAt)}</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
