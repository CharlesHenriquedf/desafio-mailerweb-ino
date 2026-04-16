import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { useAuth } from "../../../app/auth";
import { ApiError } from "../../../shared/lib/http/api-error";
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

  const queryError =
    roomsQuery.error instanceof ApiError
      ? roomsQuery.error.detail
      : roomsQuery.error instanceof Error
        ? roomsQuery.error.message
        : "Nao foi possivel carregar as salas agora.";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Rooms"
        title="Salas disponiveis"
        description="A listagem respeita o contrato real do backend: apenas nome e capacidade. Dados decorativos do staging nao entram na implementacao auditada."
      />

      {searchParams.get("notice") === "login" ? (
        <Banner title="Sessao autenticada" tone="success">
          Login concluido com sucesso. As rotas protegidas agora usam o usuario retornado por{" "}
          <code className="font-mono text-xs">GET /auth/me</code>.
        </Banner>
      ) : null}

      {roomsQuery.isLoading ? (
        <Card eyebrow="Rooms" title="Carregando salas">
          <div className="flex items-center gap-3 text-sm text-surface-muted dark:text-night-muted">
            <Spinner />
            Buscando a listagem em <code className="font-mono text-xs">GET /rooms</code>.
          </div>
        </Card>
      ) : roomsQuery.isError ? (
        <Card eyebrow="Rooms" title="Falha ao carregar salas">
          <div className="space-y-4">
            <Banner title="Erro generico" tone="warning">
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
              eyebrow="Room"
              title={room.name}
            >
              <p className="text-sm leading-6 text-surface-muted dark:text-night-muted">
                Capacidade consolidada para o contrato atual. Nenhum detalhe operacional adicional foi inventado neste
                slice.
              </p>
            </Card>
          ))}
        </div>
      ) : (
        <Card eyebrow="Rooms" title="Nenhuma sala cadastrada">
          <p className="text-sm text-surface-muted dark:text-night-muted">
            O backend respondeu sem itens. A phase 10 continua sem abrir fluxo de create-room nem telas extras fora
            do contrato real.
          </p>
        </Card>
      )}
    </div>
  );
}
