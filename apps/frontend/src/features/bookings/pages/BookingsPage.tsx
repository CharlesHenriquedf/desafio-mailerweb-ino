import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { formatDateTimeRange, formatParticipants } from "../../../shared/lib/date";
import { ApiError } from "../../../shared/lib/http/api-error";
import { readUserFacingErrorMessage } from "../../../shared/lib/http/user-message";
import { Badge } from "../../../shared/ui/Badge";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Modal } from "../../../shared/ui/Modal";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { Spinner } from "../../../shared/ui/Spinner";
import { listRooms } from "../../rooms/api";
import { cancelBooking, hydrateBookingRoomNames, listBookings, type Booking } from "../api";

// avisos da lista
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

  // nomes hidratados
  const hydratedBookings = useMemo(
    () => hydrateBookingRoomNames(bookingsQuery.data ?? [], roomsQuery.data ?? []),
    [bookingsQuery.data, roomsQuery.data],
  );

  // cancelamento remoto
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
          message: "Essa reserva já estava cancelada. Atualizamos a lista para refletir o estado atual.",
          tone: "warning",
          title: "Reserva já cancelada",
        });
      } else if (error instanceof ApiError) {
        setCancelFeedback({
          message: readUserFacingErrorMessage(error, "Não foi possível cancelar a reserva agora."),
          tone: "error",
          title: "Não foi possível cancelar a reserva",
        });
      } else {
        setCancelFeedback({
          message: "Não foi possível cancelar a reserva agora.",
          tone: "error",
          title: "Não foi possível cancelar a reserva",
        });
      }

      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });

  const listError =
    bookingsQuery.error instanceof ApiError || bookingsQuery.error instanceof Error
      ? readUserFacingErrorMessage(bookingsQuery.error, "Não foi possível carregar as reservas agora.")
      : "Não foi possível carregar as reservas agora.";

  const noticeKey = searchParams.get("notice") ?? "";
  const noticeMessage = successNotices[noticeKey];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservas"
        description="Consulte, crie, edite e cancele reservas de salas."
        actions={
          <Button onClick={() => navigate("/bookings/new")}>
            Nova reserva
          </Button>
        }
      />

      {noticeMessage ? (
        <Banner title={noticeMessage} tone="success">
          Você pode continuar gerenciando suas reservas.
        </Banner>
      ) : null}

      {cancelFeedback ? (
        <Banner title={cancelFeedback.title} tone={cancelFeedback.tone}>
          {cancelFeedback.message}
        </Banner>
      ) : null}

      {bookingsQuery.isLoading ? (
        <Card eyebrow="Reservas" title="Carregando reservas">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Buscando as reservas cadastradas.
          </div>
        </Card>
      ) : bookingsQuery.isError ? (
        <Card eyebrow="Reservas" title="Não foi possível carregar as reservas">
          <div className="space-y-4">
            <Banner title="Tente novamente" tone="warning">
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
                <div className="space-y-2">
                  <p className="text-sm font-medium text-surface-text dark:text-night-text">
                    {formatDateTimeRange(booking.startAt, booking.endAt)}
                  </p>
                  <p className="text-sm text-surface-muted dark:text-night-muted">Sala: {roomLabel}</p>
                  <p className="text-sm leading-6 text-surface-muted dark:text-night-muted">
                    Participantes: {formatParticipants(booking.participants)}
                  </p>
                  {booking.status === "canceled" ? (
                    <p className="text-sm text-surface-muted dark:text-night-muted">Esta reserva foi cancelada.</p>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card eyebrow="Reservas" title="Nenhuma reserva encontrada">
          <p className="text-sm text-surface-muted dark:text-night-muted">Você ainda não tem reservas cadastradas.</p>
        </Card>
      )}

      <Modal
        open={Boolean(bookingToCancel)}
        title="Cancelar reserva"
        description="Tem certeza que deseja cancelar esta reserva?"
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
