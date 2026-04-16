LLD — Meeting Room Booking + Async Notification System

1. Objetivo
Descrever a implementação da solução no nível necessário para desenvolvimento, revisão e teste.
Este documento fecha:
modelo de dados
contratos de API
validações
sequência transacional das operações principais
comportamento do worker
estrutura mínima do frontend
erros esperados
Este documento não substitui o README. O README vai explicar como executar. Aqui o foco é implementação.

2. Premissas desta fase
A implementação parte destas premissas:
backend em Python com FastAPI
PostgreSQL como banco final
frontend em React
autenticação simples com JWT
worker separado em processo próprio
notificações por e-mail em ambiente local via mail sink
monorepo modular
regra de concorrência resolvida no banco e documentada no código
As exigências de negócio que motivam esse desenho são:
impedir conflito de reservas ativas da mesma sala
manter reservas canceladas
gravar alteração de reserva e evento de outbox na mesma transação
processar notificações de forma assíncrona com retry e idempotência.

3. Estrutura lógica da implementação
3.1 Backend
apps/backend/
├── app/
│   ├── api/
│   │   ├── auth.py
│   │   ├── rooms.py
│   │   └── bookings.py
│   ├── core/
│   │   ├── config.py
│   │   ├── security.py
│   │   └── db.py
│   ├── models/
│   │   ├── user.py
│   │   ├── room.py
│   │   ├── booking.py
│   │   ├── outbox_event.py
│   │   └── email_delivery.py
│   ├── schemas/
│   │   ├── auth.py
│   │   ├── room.py
│   │   ├── booking.py
│   │   └── outbox.py
│   ├── services/
│   │   ├── auth_service.py
│   │   ├── room_service.py
│   │   ├── booking_service.py
│   │   ├── outbox_service.py
│   │   └── mail_service.py
│   ├── repositories/
│   │   ├── room_repository.py
│   │   ├── booking_repository.py
│   │   ├── outbox_repository.py
│   │   └── email_delivery_repository.py
│   ├── worker/
│   │   ├── main.py
│   │   └── processor.py
│   └── main.py
├── alembic/
└── tests/

Observação
A separação entre service e repository aqui não é “camada por moda”. Ela existe para isolar:
regra de negócio e transação
acesso ao banco
execução do worker
testes de unidade e integração

4. Modelo de dados
4.1 Tabela users
Objetivo
Representar o usuário autenticado que cria, edita e cancela reservas.
Campos
id UUID PK
email varchar unique not null
password_hash varchar not null
created_at timestamptz not null
updated_at timestamptz not null
Índices
unique index em email
Observações
não haverá cadastro aberto nesta fase
a aplicação pode subir com usuário seedado por script ou migration

4.2 Tabela rooms
Objetivo
Representar a sala reservável.
Campos
id UUID PK
name varchar not null
capacity integer not null
created_at timestamptz not null
updated_at timestamptz not null
Índices
unique index em name
Regras
capacity > 0
name não pode repetir

4.3 Tabela bookings
Objetivo
Persistir reservas e seu estado atual.
Campos
id UUID PK
title varchar not null
room_id UUID FK -> rooms.id not null
user_id UUID FK -> users.id not null
start_at timestamptz not null
end_at timestamptz not null
status varchar not null
participants jsonb not null
created_at timestamptz not null
updated_at timestamptz not null
canceled_at timestamptz null
Formato de participants
Lista JSON de e-mails já normalizados, por exemplo:
["ana@empresa.com", "bruno@empresa.com"]

Motivo da escolha
Foi descartada tabela relacional de participantes porque:
o desafio não exige operações individuais sobre participante
o valor do teste está em reserva, conflito, outbox e worker
JSONB reduz volume de código sem perder clareza
Regras
status permitido: active, canceled
start_at < end_at
duração entre 15 minutos e 8 horas
reserva cancelada não é removida
Índices
index em (room_id, status)
index em (room_id, start_at, end_at)
index em status

4.4 Tabela outbox_events
Objetivo
Registrar eventos pendentes de notificação.
Campos
id UUID PK
aggregate_type varchar not null
aggregate_id UUID not null
event_type varchar not null
payload jsonb not null
status varchar not null
attempts integer not null default 0
max_attempts integer not null default 5
available_at timestamptz not null
processed_at timestamptz null
last_error text null
dedupe_key varchar not null
created_at timestamptz not null
updated_at timestamptz not null
Valores previstos
aggregate_type: booking
event_type: BOOKING_CREATED, BOOKING_UPDATED, BOOKING_CANCELED
status: pending, processed, failed
Índices
unique index em dedupe_key
index em (status, available_at)
index em aggregate_id
Exemplo de dedupe_key
booking:{booking_id}:BOOKING_CREATED:{updated_at_iso}
booking:{booking_id}:BOOKING_UPDATED:{updated_at_iso}
booking:{booking_id}:BOOKING_CANCELED:{updated_at_iso}

4.5 Tabela email_deliveries
Objetivo
Registrar entregas processadas para evitar reenvio indevido do mesmo evento.
Campos
id UUID PK
outbox_event_id UUID FK -> outbox_events.id not null
delivery_key varchar not null
sent_at timestamptz not null
provider varchar not null
created_at timestamptz not null
Índices
unique index em outbox_event_id
unique index em delivery_key
Motivo da tabela
A idempotência do worker não deve depender apenas de processed_at. A tabela de entregas permite:
afirmar que o evento já gerou notificação
proteger contra reprocessamento lógico
facilitar teste de idempotência

5. Contratos de API
5.1 Auth
POST /auth/login
Request
{
  "email": "user@example.com",
  "password": "secret"
}

Response 200
{
  "access_token": "jwt-token",
  "token_type": "bearer",
  "user": {
    "id": "uuid",
    "email": "user@example.com"
  }
}

Erros
401 credencial inválida
422 payload inválido
GET /auth/me
Objetivo
Retornar usuário autenticado a partir do token.
Response 200
{
  "id": "uuid",
  "email": "user@example.com"
}

Erros
401 token ausente ou inválido

5.2 Rooms
POST /rooms
Request
{
  "name": "Sala 01",
  "capacity": 10
}

Response 201
{
  "id": "uuid",
  "name": "Sala 01",
  "capacity": 10,
  "created_at": "2026-04-14T10:00:00Z",
  "updated_at": "2026-04-14T10:00:00Z"
}

Erros
409 nome duplicado
422 capacidade inválida
GET /rooms
Response 200
[
  {
    "id": "uuid",
    "name": "Sala 01",
    "capacity": 10
  }
]

GET /rooms/{room_id}
Response 200
{
  "id": "uuid",
  "name": "Sala 01",
  "capacity": 10,
  "created_at": "2026-04-14T10:00:00Z",
  "updated_at": "2026-04-14T10:00:00Z"
}

Erros
404 sala inexistente

5.3 Bookings
POST /bookings
Request
{
  "title": "Reunião de Produto",
  "room_id": "uuid",
  "start_at": "2026-04-15T14:00:00Z",
  "end_at": "2026-04-15T15:00:00Z",
  "participants": ["ana@empresa.com", "bruno@empresa.com"]
}

Response 201
{
  "id": "uuid",
  "title": "Reunião de Produto",
  "room_id": "uuid",
  "user_id": "uuid",
  "status": "active",
  "start_at": "2026-04-15T14:00:00Z",
  "end_at": "2026-04-15T15:00:00Z",
  "participants": ["ana@empresa.com", "bruno@empresa.com"],
  "created_at": "2026-04-14T10:00:00Z",
  "updated_at": "2026-04-14T10:00:00Z"
}

Erros
401 sem autenticação
404 sala inexistente
409 conflito de horário
422 payload inválido ou regra de duração quebrada
GET /bookings
Objetivo
Listar reservas para a UI.
Query params opcionais
room_id
status
date_from
date_to
Response 200
Lista de reservas com dados mínimos de exibição.
GET /bookings/{booking_id}
Objetivo
Carregar uma reserva para tela de edição.
Erros
404 reserva inexistente
PUT /bookings/{booking_id}
Request
Mesmo formato de criação.
Response 200
Reserva atualizada.
Erros
401 sem autenticação
404 reserva inexistente
409 conflito de horário
422 reserva cancelada ou payload inválido
POST /bookings/{booking_id}/cancel
Response 200
{
  "id": "uuid",
  "status": "canceled",
  "canceled_at": "2026-04-14T12:00:00Z"
}

Erros
401 sem autenticação
404 reserva inexistente
422 reserva já cancelada

6. Regras de validação
6.1 Salas
name obrigatório
name sem espaços laterais após normalização
capacity inteiro positivo
capacity maior que zero
nome duplicado retorna 409
6.2 Reservas
title obrigatório
room_id obrigatório
participants obrigatório e não vazio
cada participante deve ser e-mail válido
e-mails duplicados devem ser removidos por normalização antes de salvar
start_at e end_at obrigatórios
ambos devem ter timezone
start_at < end_at
duração mínima de 15 minutos
duração máxima de 8 horas
conflito com reserva ativa da mesma sala retorna 409
reserva cancelada não entra no cálculo de conflito
Essas regras vêm diretamente do README do desafio e precisam estar cobertas por testes.

7. Modelo de erro da API
A API deve responder com estrutura estável.
Formato
{
  "code": "BOOKING_CONFLICT",
  "message": "Já existe uma reserva ativa para esta sala no intervalo informado.",
  "details": {
    "room_id": "uuid"
  }
}

Códigos previstos
INVALID_CREDENTIALS
UNAUTHORIZED
ROOM_NOT_FOUND
ROOM_NAME_CONFLICT
BOOKING_NOT_FOUND
BOOKING_CONFLICT
BOOKING_ALREADY_CANCELED
INVALID_BOOKING_RANGE
INVALID_BOOKING_DURATION
VALIDATION_ERROR
INTERNAL_ERROR
Motivo
O frontend precisa exibir erro de conflito de forma clara. Um payload de erro estável reduz lógica condicional espalhada na UI. O desafio pede explicitamente exibição desse erro no frontend.

8. Fluxos transacionais
8.1 Criação de reserva
Passos
validar payload
abrir transação
confirmar existência da sala
obter lock da sala com SELECT ... FOR UPDATE
consultar conflito com reservas ativas da sala:
new_start < existing_end
new_end > existing_start
se houver conflito, abortar transação e retornar 409
inserir reserva
montar payload do evento
inserir evento BOOKING_CREATED em outbox_events
confirmar transação
retornar resposta 201
Observação
A verificação de conflito e a gravação da reserva ocorrem sob a mesma transação. Isso evita duas reservas conflitantes aceitas ao mesmo tempo para a mesma sala. O desafio exige exatamente esse cuidado com concorrência.

8.2 Edição de reserva
Passos
validar payload
abrir transação
carregar reserva existente
rejeitar se não existir
rejeitar se estiver cancelada
identificar sala antiga e sala nova
se a sala mudar:
obter lock das duas salas em ordem determinística por id
se a sala não mudar:
obter lock da sala atual
verificar conflito excluindo a própria reserva
se houver conflito, abortar e retornar 409
atualizar reserva
inserir evento BOOKING_UPDATED
confirmar transação
retornar 200
Motivo da ordem determinística
Se duas edições concorrentes tentarem trocar reservas entre duas salas, a ordem fixa de lock evita deadlock trivial.

8.3 Cancelamento de reserva
Passos
abrir transação
carregar reserva
rejeitar se não existir
rejeitar se já estiver cancelada
atualizar status = canceled e canceled_at
inserir evento BOOKING_CANCELED
confirmar transação
retornar 200
Observação
Cancelamento é lógico. A reserva permanece no banco, conforme exigência do desafio.

9. Payload do outbox
9.1 Estrutura base
{
  "booking_id": "uuid",
  "event_type": "BOOKING_CREATED",
  "title": "Reunião de Produto",
  "room": {
    "id": "uuid",
    "name": "Sala 01"
  },
  "start_at": "2026-04-15T14:00:00Z",
  "end_at": "2026-04-15T15:00:00Z",
  "participants": ["ana@empresa.com", "bruno@empresa.com"],
  "triggered_by": {
    "user_id": "uuid",
    "email": "user@example.com"
  }
}

Motivo
O worker não deve reconstruir regra de negócio consultando múltiplas tabelas para montar e-mail. O payload já carrega as informações mínimas necessárias para notificação.

10. Fluxo do worker
10.1 Política de polling
intervalo de polling configurável, por exemplo 5s
lote pequeno, por exemplo 10 eventos por ciclo
só processar eventos com status = pending e available_at <= now
10.2 Claim de evento
abrir transação
selecionar lote com FOR UPDATE SKIP LOCKED
manter apenas eventos pendentes aptos para execução
confirmar claim lógico no mesmo ciclo
encerrar transação
Observação
Mesmo com um único worker, SKIP LOCKED deixa o fluxo preparado para execução concorrente sem retrabalho estrutural.
10.3 Processamento
Para cada evento:
verificar se já existe email_deliveries para outbox_event_id
se existir:
marcar evento como processed se necessário
seguir para o próximo
montar corpo do e-mail
enviar e-mail para o mail sink
abrir transação
inserir email_deliveries
atualizar outbox_events.status = processed
preencher processed_at
confirmar transação
10.4 Falha
Se o envio falhar:
abrir transação
incrementar attempts
atualizar last_error
se attempts >= max_attempts:
status = failed
senão:
status = pending
available_at = now + backoff
confirmar transação
10.5 Backoff
Backoff simples por tentativa:
tentativa 1: +30s
tentativa 2: +60s
tentativa 3: +120s
tentativa 4+: +300s
Motivo
É suficiente para o teste e fácil de validar.

11. Idempotência do worker
A idempotência será tratada por duas camadas:
Camada 1 — dedupe lógico no outbox
Cada evento tem dedupe_key único.
Camada 2 — dedupe de entrega
A tabela email_deliveries possui chave única por outbox_event_id.
Efeito prático
Se o worker reprocessar um evento já entregue:
a entrega já existente é detectada
o envio não é repetido
o evento é marcado como concluído ou ignorado
Limite conhecido
Este desenho evita reenvio lógico na aplicação. Não resolve “exactly once” contra provedor externo em caso de crash entre envio real e persistência da entrega. Para este teste, essa limitação é aceitável e será documentada no README.

12. Frontend
12.1 Estrutura proposta
apps/frontend/src/
├── app/
│   ├── routes.tsx
│   └── providers.tsx
├── api/
│   ├── client.ts
│   ├── auth.ts
│   ├── rooms.ts
│   └── bookings.ts
├── features/
│   ├── auth/
│   ├── rooms/
│   └── bookings/
├── components/
│   ├── form/
│   ├── feedback/
│   └── layout/
├── pages/
│   ├── LoginPage.tsx
│   ├── RoomsPage.tsx
│   ├── BookingsPage.tsx
│   └── BookingFormPage.tsx
└── tests/

12.2 Rotas
/login
/rooms
/bookings
/bookings/new
/bookings/:id/edit
12.3 Estado
autenticação via Context
dados remotos via TanStack Query
formulários via React Hook Form + Zod
Motivo
Context resolve autenticação global. TanStack Query reduz código manual para loading, cache e erro. React Hook Form + Zod acelera validação de formulário.

13. Fluxos do frontend
13.1 Login
usuário informa e-mail e senha
frontend chama /auth/login
salva token em memória + storage simples
carrega /auth/me
navega para /rooms ou /bookings
13.2 Listagem de salas
frontend chama /rooms
exibe loading
renderiza lista
trata erro com mensagem simples
13.3 Criação de reserva
usuário abre formulário
frontend carrega salas
usuário preenche título, sala, intervalo e participantes
frontend valida formato básico
converte datas para ISO 8601 com timezone
chama POST /bookings
em sucesso:
mostra feedback
invalida queries relacionadas
em conflito:
exibe mensagem específica
em erro genérico:
exibe mensagem padrão
13.4 Edição de reserva
frontend carrega reserva por id
preenche formulário
chama PUT /bookings/{id}
trata conflito e sucesso da mesma forma que criação
13.5 Cancelamento
usuário aciona cancelar
frontend pede confirmação
chama POST /bookings/{id}/cancel
atualiza lista e feedback

14. Estratégia de datas no frontend
O backend exige ISO 8601 com timezone. O formulário no cliente não deve enviar strings “soltas”.
Regra
o formulário coleta data/hora local
o frontend converte para Date
o frontend envia toISOString()
Consequência
O backend sempre recebe UTC em formato ISO com timezone explícito.
Limite
A UI não vai implementar conversão avançada de timezone por usuário. A solução assume o fuso local do navegador no momento da edição.

15. Segurança e autenticação
15.1 Backend
hash de senha com algoritmo seguro
JWT assinado com secret de ambiente
dependência de autenticação em endpoints protegidos
validação de entrada por schema
distinção clara entre 401, 404, 409 e 422
15.2 Frontend
token incluído no header Authorization: Bearer
logout local simples
rotas protegidas por verificação de contexto de autenticação

16. Variáveis de ambiente
16.1 Backend
APP_ENV
DATABASE_URL
JWT_SECRET
JWT_EXPIRES_MINUTES
MAIL_HOST
MAIL_PORT
MAIL_FROM
WORKER_POLL_SECONDS
WORKER_BATCH_SIZE
WORKER_MAX_ATTEMPTS
16.2 Frontend
VITE_API_BASE_URL

17. Casos de falha esperados na implementação
17.1 Backend
payload sem timezone
intervalo inválido
duração fora do limite
sala inexistente
conflito de reserva
cancelamento repetido
token inválido
17.2 Worker
evento sem payload válido
falha temporária no envio
evento já entregue
evento excedeu tentativas máximas
17.3 Frontend
token expirado
backend indisponível
erro de validação
conflito de reserva
falha no carregamento das salas

18. Pontos de teste que derivam deste LLD
Este documento alimenta diretamente os testes abaixo:
Backend
validação de datas
duração mínima e máxima
nome único da sala
conflito de reserva
não conflito quando horários só encostam
cancelamento lógico
criação do evento no outbox
transação de reserva + outbox
retry do worker
idempotência do worker
Frontend
login
criação de reserva
exibição de erro de conflito
integração com backend
tratamento de loading e erro
Esses itens estão explicitamente alinhados com o README do desafio.

19. Definition of Done do LLD
O LLD estará concluído quando:
o modelo de dados estiver fechado
os endpoints estiverem definidos
os fluxos transacionais estiverem definidos
a estratégia do worker estiver fechada
a estrutura mínima do frontend estiver definida
os principais erros esperados estiverem mapeados
a implementação puder começar sem reabrir decisões centrais do HLD


