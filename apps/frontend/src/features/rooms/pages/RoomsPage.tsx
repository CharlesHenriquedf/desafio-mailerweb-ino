import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { ApiError } from "../../../shared/lib/http/api-error";
import { readUserFacingErrorMessage } from "../../../shared/lib/http/user-message";
import { Badge } from "../../../shared/ui/Badge";
import { Banner } from "../../../shared/ui/Banner";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { Spinner } from "../../../shared/ui/Spinner";
import { listRooms } from "../api";

export function RoomsPage() {
  const { token } = useAuth();
  const [searchParams] = useSearchParams();
  const roomsQuery = useQuery({
    enabled: Boolean(token),
    queryFn: () => listRooms(token as string),
    queryKey: ["rooms"],
  });

  // erro legivel
  const queryError =
    roomsQuery.error instanceof ApiError || roomsQuery.error instanceof Error
      ? readUserFacingErrorMessage(roomsQuery.error, "Não foi possível carregar as salas agora.")
      : "Não foi possível carregar as salas agora.";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Salas"
        title="Salas disponíveis"
        description="Consulte as salas disponíveis para organizar suas reservas."
      />

      {searchParams.get("notice") === "login" ? (
        <Banner title="Acesso liberado" tone="success">
          Você já pode consultar as salas e seguir para as reservas.
        </Banner>
      ) : null}

      {roomsQuery.isLoading ? (
        <Card eyebrow="Salas" title="Carregando salas">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Carregando as salas disponíveis.
          </div>
        </Card>
      ) : roomsQuery.isError ? (
        <Card eyebrow="Salas" title="Não foi possível carregar as salas">
          <div className="space-y-4">
            <Banner title="Tente novamente" tone="warning">
              {queryError}
            </Banner>
            <div className="flex">
              <Button type="button" variant="secondary" onClick={() => void roomsQuery.refetch()}>
                Tentar novamente
              </Button>
            </div>
          </div>
        </Card>
      ) : roomsQuery.data && roomsQuery.data.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {roomsQuery.data.map((room) => (
            <Card
              key={room.id}
              actions={<Badge tone="info">{`${room.capacity} lugares`}</Badge>}
              eyebrow="Sala"
              title={room.name}
            >
              <p className="text-sm leading-6 text-surface-muted dark:text-night-muted">Sala disponível para reserva.</p>
            </Card>
          ))}
        </div>
      ) : (
        <Card eyebrow="Salas" title="Nenhuma sala cadastrada">
          <p className="text-sm text-surface-muted dark:text-night-muted">Ainda não há salas disponíveis no momento.</p>
        </Card>
      )}
    </div>
  );
}
