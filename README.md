
# MailerWeb Booking Challenge

## Visão geral do projeto

Aplicação full stack para reserva de salas com autenticação, prevenção de conflito de horário e notificações assíncronas por e-mail.

No estado entregue, o sistema permite:

- autenticar um usuário seedado por JWT
- listar salas existentes
- listar reservas existentes
- criar, editar e cancelar reservas
- rejeitar conflitos de agenda com `409 BOOKING_CONFLICT`
- persistir evento de outbox na mesma transação da alteração da reserva
- processar notificações por um worker separado
- inspecionar os e-mails locais pelo Mailpit

## Escopo implementado

- Backend REST com `auth`, `rooms`, `bookings`, `outbox` e `worker`.
- Frontend web com login, listagem de salas, listagem de reservas e formulário de criação/edição/cancelamento.
- Tratamento de loading, erro genérico, `404` no edit e `409 BOOKING_CONFLICT` inline no formulário de reserva.
- Testes de integração no backend para auth, rooms, bookings, concorrência, outbox e worker.
- Checkpoint reproduzível do frontend com build + smoke/headless em [scripts/run_phase11_frontend_checkpoint.sh](scripts/run_phase11_frontend_checkpoint.sh).

Importante: a UI entregue não inclui tela de criação de salas. O endpoint existe na API e deve ser usado para cadastrar a primeira sala antes de operar reservas pelo frontend.

## Arquitetura resumida

- `apps/backend`: API FastAPI, regras de negócio, transações, outbox, seed e worker.
- `apps/frontend`: aplicação React/Vite consumindo a API REST.
- `postgres`: banco relacional usado como fonte de verdade para usuários, salas, reservas, outbox e entregas de e-mail.
- `mailpit`: sink SMTP/HTTP para inspeção local de notificações.
- `worker`: processo separado (`python -m app.worker.main`) que lê eventos pendentes, envia e-mail e registra retry/idempotência.

Fluxo principal:

1. O usuário faz login no frontend.
2. O frontend chama a API para criar, editar ou cancelar uma reserva.
3. O backend valida payload, duração e conflito, bloqueando a sala alvo dentro da transação.
4. A alteração da reserva e o evento de outbox são persistidos no mesmo commit.
5. O worker processa o outbox e envia o e-mail para o Mailpit.

## Stack

Backend:

- Python 3.12
- FastAPI
- SQLAlchemy 2
- Alembic
- PostgreSQL 16
- PyJWT
- pytest

Frontend:

- React 18
- TypeScript
- Vite
- React Router
- TanStack Query
- React Hook Form
- Zod
- Tailwind CSS
- Playwright

Infra local:

- Docker Compose
- Mailpit

## Estrutura principal do repositório

```text
.
├── apps/
│   ├── backend/
│   │   ├── alembic/
│   │   ├── app/
│   │   └── tests/
│   └── frontend/
│       ├── src/
│       └── tests/
├── docs/
├── scripts/
├── docker-compose.yml
├── Makefile
└── README.md
```

## Pre-requisitos

- Docker Engine + Docker Compose Plugin
- Node.js 20+ e `npm` para rodar o frontend fora do container
- Python 3.12+ e `pip` para rodar backend/worker fora do container
- Google Chrome disponível em `/usr/bin/google-chrome` para usar o checkpoint da phase 11 sem ajustes

## Como subir o ambiente

O caminho recomendado para avaliação é subir a stack completa pelo Compose.

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Portas e endereços padrão:

- frontend: `http://localhost:5173`
- backend health: `http://localhost:8000/health`
- documentação da API: `http://localhost:8000/docs`
- Mailpit: `http://localhost:8025`

Credenciais seedadas:

- e-mail: `user@example.com`
- senha: `secret`

Observações operacionais:

- O arquivo `.env` na raiz controla portas e nome do projeto do Compose.
- O Compose injeta `apps/backend/.env.example` e `apps/frontend/.env.example` nos serviços correspondentes.
- O seed automático cria o usuário padrão, mas não cria salas.

Para derrubar o ambiente:

```bash
docker compose down --remove-orphans
```

Para limpar também o volume do Postgres:

```bash
docker compose down -v --remove-orphans
```

## Como rodar o frontend

Pelo Compose, o frontend já sobe em modo dev com hot reload:

```bash
docker compose up -d --build frontend
```

Para rodar fora do container:

```bash
cd apps/frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

Build e preview local do bundle:

```bash
cd apps/frontend
npm run build
npm run preview
```

O frontend usa `VITE_API_BASE_URL`, que por padrão aponta para `http://localhost:8000`.

## Como rodar o backend

Pelo Compose:

```bash
docker compose up -d --build postgres mailpit backend worker
```

Para rodar a API fora do container, primeiro suba apenas a infraestrutura:

```bash
docker compose up -d postgres mailpit
```

Depois execute a API no host:

```bash
cd apps/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

export DATABASE_URL=postgresql+psycopg://mailerweb:mailerweb@localhost:5432/mailerweb_booking
export CORS_ORIGINS=http://localhost:5173
export MAIL_HOST=127.0.0.1
export MAIL_PORT=1025
export JWT_SECRET=change-me-in-real-environments
export SEED_USER_EMAIL=user@example.com
export SEED_USER_PASSWORD=secret

alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

O backend não carrega `.env` automaticamente no modo host. Os `export`s acima são necessários ou equivalentes devem ser fornecidos pelo shell.

Para rodar o worker fora do container:

```bash
cd apps/backend
source .venv/bin/activate

export DATABASE_URL=postgresql+psycopg://mailerweb:mailerweb@localhost:5432/mailerweb_booking
export MAIL_HOST=127.0.0.1
export MAIL_PORT=1025
export JWT_SECRET=change-me-in-real-environments
export SEED_USER_EMAIL=user@example.com
export SEED_USER_PASSWORD=secret

python -m app.worker.main
```

Para processar só um lote e sair:

```bash
cd apps/backend
source .venv/bin/activate
python -m app.worker.main --once
```

## Como rodar os testes e checkpoints

Testes de integração do backend:

```bash
docker compose up -d postgres mailpit backend
docker compose exec backend pytest tests/integration
```

Build do frontend:

```bash
cd apps/frontend
npm install
npm run build
```

Checkpoint recomendado do frontend:

```bash
./scripts/run_phase11_frontend_checkpoint.sh
```

O script acima:

- sobe `postgres`, `mailpit` e `backend`
- faz build do frontend
- serve o bundle via `vite preview` em `http://localhost:5173`
- roda a suíte completa Playwright
- roda o subconjunto `@smoke`
- grava os resultados em `/tmp/mailerweb_phase11_frontend_checkpoint_<timestamp>`
- derruba a stack ao final

Suítes de frontend isoladas, para quando a stack já estiver pronta:

```bash
cd apps/frontend
npm run test:e2e
npm run test:e2e:smoke
```

Esses comandos assumem backend em `http://localhost:8000` e frontend em `http://localhost:5173`.

## Fluxos principais implementados

Fluxos web já implementados e validados no frontend:

- redirect de rota protegida para `/login`
- login inválido
- erro genérico de login
- login válido
- listagem de salas com backend real
- loading e erro genérico na tela de salas
- listagem de reservas com backend real
- criação de reserva
- edição de reserva
- cancelamento com modal de confirmação
- feedback de sucesso em create, update e cancel
- estado visível de `404` no edit
- `409 BOOKING_CONFLICT` inline sem perder o contexto visual da página

Fluxos de backend entregues:

- `POST /auth/login` e `GET /auth/me`
- `POST /rooms`, `GET /rooms` e `GET /rooms/{room_id}`
- `POST /bookings`, `GET /bookings`, `GET /bookings/{booking_id}`, `PUT /bookings/{booking_id}` e `POST /bookings/{booking_id}/cancel`
- geração de `BOOKING_CREATED`, `BOOKING_UPDATED` e `BOOKING_CANCELED` no outbox
- processamento assíncrono e idempotente das notificações

Como criar a primeira sala para testar a UI:

1. Abra `http://localhost:8000/docs`.
2. Execute `POST /auth/login` com `user@example.com` e `secret`.
3. Copie o `access_token` retornado e use o botão `Authorize`.
4. Execute `POST /rooms` com um payload como `{"name":"Sala 01","capacity":10}`.
5. Volte ao frontend em `http://localhost:5173` e siga com a criação da reserva.

## Decisões técnicas relevantes

- Monorepo modular para manter backend, frontend e worker próximos ao mesmo domínio.
- Concorrência tratada no backend com serialização por sala dentro da transação, evitando duas reservas ativas conflitantes para a mesma faixa.
- Outbox transacional para garantir que reserva e evento sejam persistidos juntos.
- Worker separado do processo da API, mas compartilhando o mesmo código de domínio e acesso a banco.
- Participantes armazenados como JSONB porque o desafio não exige gestão individual de convidados e isso reduz custo estrutural.
- O frontend delega validação de conflito ao backend e traduz `409 BOOKING_CONFLICT` para um estado inline explícito no formulário.

## Limitações e fora de escopo

- Não há tela de criação de salas no frontend; a criação de salas ficou exposta na API.
- Não há cadastro de usuário, múltiplos perfis, recuperação de senha ou administração.
- Não há recorrência, visão calendário, paginação, filtros avançados ou analytics.
- Não há integração com SMTP externo, fila distribuída, observabilidade avançada ou hardening para produção.
- O checkpoint do frontend assume Chrome disponível em `/usr/bin/google-chrome`.
- O repositório foi fechado para o escopo do desafio; não há escopo adicional aberto além dos fluxos já listados.

## Resumo rápido para avaliação

Se o objetivo for validar a entrega com o menor caminho:

1. Rode `cp .env.example .env && docker compose up -d --build`.
2. Faça login em `http://localhost:5173` com `user@example.com` / `secret`.
3. Se não houver salas, crie a primeira em `http://localhost:8000/docs` usando `POST /rooms`.
4. Valide rooms e bookings pela UI.
5. Abra `http://localhost:8025` para inspecionar os e-mails gerados pelo worker.
6. Rode `./scripts/run_phase11_frontend_checkpoint.sh` para a validação automatizada recomendada do frontend.

Esse README descreve o estado real entregue do repositório, sem adicionar fluxo ou feature fora do escopo implementado.

---

# 🖥️ Frontend

Deve permitir:

- Login
- Listar salas
- Criar reserva
- Editar/cancelar reserva

UX deve tratar:

- Loading
- Erros
- Feedback ao usuário

---

# 📦 Entrega

Seu repositório deve conter:

- Backend
- Frontend
- Testes
- README com:
  - Como rodar backend
  - Como rodar frontend
  - Como rodar worker
  - Variáveis de ambiente
  - Decisões técnicas

Boa sorte 🚀
