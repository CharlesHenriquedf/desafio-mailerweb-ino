HLD + ADRs — Meeting Room Booking + Async Notification System

1. Objetivo
Definir a arquitetura da solução, os componentes principais, os fluxos de execução e as decisões técnicas para orientar a implementação.
O foco do documento é responder:
como a solução será dividida
como os componentes se relacionam
onde ficam as regras centrais
como a concorrência será tratada
como o outbox e o worker serão organizados
quais escolhas foram feitas e por quê

2. Restrições do projeto
O desenho da solução parte destas restrições:
o desafio exige backend, frontend, autenticação, reservas, prevenção de conflito, outbox, worker, testes e README técnico
o avaliador precisa conseguir rodar a solução localmente sem esforço excessivo
o valor do teste está nas regras de negócio, na consistência transacional, no tratamento de concorrência e na clareza da entrega, não em infraestrutura sofisticada
o worker precisa ser separado da API em execução, mas não precisa de arquitetura distribuída completa.

3. Arquitetura adotada
A solução será implementada como monorepo modular com três blocos principais:
backend API
frontend web
worker de notificações
Todos ficam no mesmo repositório, com separação por diretório e por responsabilidade.
Essa escolha atende melhor ao problema porque:
backend, frontend e worker compartilham o mesmo domínio
o fluxo de reserva e notificação é coeso
o prazo não justifica separar deploy, observabilidade, versionamento e contrato entre múltiplos serviços
o avaliador consegue subir a solução localmente com menos variáveis operacionais
A separação lógica continua existindo. O que não entra nesta fase é a separação operacional em múltiplos serviços independentes com contratos externos, versionamento separado e custo de integração adicional.

4. Visão de alto nível
4.1 Componentes
Frontend
login
listagem de salas
criação, edição e cancelamento de reservas
exibição de erro de conflito
feedback de sucesso, erro e loading
Backend API
autenticação
cadastro e consulta de salas
criação, edição e cancelamento de reservas
validação de regras de negócio
persistência transacional de reservas e eventos de outbox
Banco relacional
usuários
salas
reservas
outbox
Worker
leitura de eventos pendentes
processamento de notificação
controle de tentativas
marcação de sucesso ou falha
prevenção de reenvio indevido
Mail sink local
captura dos e-mails em ambiente local para demonstração e teste

5. Estrutura do repositório
/
├── apps/
│   ├── backend/
│   │   ├── app/
│   │   ├── tests/
│   │   ├── alembic/
│   │   └── Dockerfile
│   └── frontend/
│       ├── src/
│       ├── tests/
│       └── Dockerfile
├── docs/
│   ├── 01-srs.md
│   ├── 02-hld-adr.md
│   ├── 03-lld.md
│   └── 04-test-strategy-rtm.md
├── docker-compose.yml
├── .env.example
└── README.md

Observação
O worker ficará no backend como processo separado, executado por comando próprio. Isso mantém o domínio concentrado e evita duplicar código de acesso a banco, modelos e regras de payload.

6. Stack escolhida
Backend
Python 3.11
FastAPI
SQLAlchemy 2
Alembic
Pydantic v2
PostgreSQL
PyJWT
pytest
Frontend
React
TypeScript
Vite
React Router
TanStack Query
React Hook Form
Zod
Vitest + Testing Library
Execução local
Docker Compose
Mailpit ou equivalente para inspeção de e-mail local
Essa escolha segue dois critérios:
aderência à vaga, que valoriza Python backend, React, APIs REST, Docker, Git e ambiente de produção;
aderência ao desafio, que recomenda PostgreSQL, aceita React e exige worker separado e testes.

7. Componentes e responsabilidades
7.1 Frontend
Responsabilidades:
autenticar o usuário
consumir a API
renderizar salas e reservas
validar entrada básica no cliente
exibir mensagens de erro e sucesso
manter a UI responsiva durante chamadas assíncronas
O frontend não decide regra de conflito. Essa validação pertence ao backend.
7.2 Backend API
Responsabilidades:
autenticar o usuário
expor endpoints REST
validar payload
aplicar regras de negócio
controlar transação de reserva + outbox
impedir conflito de horário
expor erros consistentes para o frontend
O backend é a única fonte de verdade para:
salas
reservas
status da reserva
eventos de outbox
7.3 Banco de dados
Responsabilidades:
persistir o estado de negócio
garantir consistência transacional
suportar a estratégia de concorrência
manter histórico lógico de reservas canceladas
armazenar fila lógica de notificações pendentes
7.4 Worker
Responsabilidades:
buscar eventos pendentes
executar envio de e-mail
registrar tentativas
marcar sucesso
registrar falha sem perder rastreabilidade
evitar reenvio indevido por idempotência de processamento
O worker não altera regra de reserva. Ele só consome o resultado já consolidado na outbox.

8. Fluxos principais
8.1 Login
usuário envia credenciais
backend valida usuário
backend retorna token
frontend armazena token e segue autenticado
8.2 Criação de reserva
usuário autenticado envia payload da reserva
backend valida formato, datas e duração
backend inicia transação
backend aplica mecanismo de proteção contra concorrência para a sala
backend verifica conflito com reservas ativas
se não houver conflito:
grava a reserva
grava evento BOOKING_CREATED no outbox
backend confirma transação
frontend recebe resposta de sucesso
worker processa o evento de forma assíncrona
8.3 Edição de reserva
usuário autenticado envia alteração
backend valida existência e status da reserva
backend inicia transação
backend protege a sala relevante contra corrida concorrente
backend revalida conflito com a nova faixa de horário
se a alteração for válida:
atualiza a reserva
grava evento BOOKING_UPDATED no outbox
backend confirma transação
worker processa a notificação
8.4 Cancelamento de reserva
usuário autenticado solicita cancelamento
backend valida existência e status atual
backend inicia transação
backend atualiza status para canceled
backend grava evento BOOKING_CANCELED no outbox
backend confirma transação
worker processa a notificação
8.5 Processamento do worker
worker consulta eventos pendentes disponíveis
worker seleciona um lote pequeno
para cada evento:
valida se ainda está pendente
monta o conteúdo do e-mail
envia para o mail sink local
marca sucesso
em caso de falha:
incrementa tentativas
registra erro
agenda nova tentativa conforme política simples de retry

9. Estratégia de concorrência
Este é o ponto mais sensível da solução.
O desafio exige que duas requisições simultâneas não consigam criar reservas conflitantes para a mesma sala.
Estratégia adotada
A API vai serializar a criação e a edição de reservas por sala, dentro de transação de banco.
Em alto nível:
a operação abre transação
obtém lock na linha da sala alvo
executa a checagem de overlap já dentro da transação
se não houver conflito, persiste reserva e outbox
confirma a transação
Motivo
Essa estratégia foi escolhida porque:
é simples de explicar
é fácil de testar
resolve o problema central do desafio sem depender de infraestrutura adicional
funciona bem com PostgreSQL
evita que duas transações concorrentes validem o mesmo intervalo ao mesmo tempo para a mesma sala
O que foi descartado nesta fase
fila serial por aplicação
broker externo
arquitetura distribuída
constraint avançada com range type e exclusão como solução primária
Essas alternativas são válidas em outros cenários, mas aqui aumentariam custo de implementação e risco de erro sem aumentar proporcionalmente o valor da entrega.

10. Estratégia do outbox
Regra central
Reserva e evento de outbox devem ser gravados na mesma transação. Isso é requisito do desafio.
Implementação de alto nível
criação, edição e cancelamento de reserva sempre produzem um evento de domínio correspondente
o evento é persistido na tabela outbox_events
o worker só enxerga eventos confirmados em transação concluída
Consequência
Se a transação falhar:
nem a reserva nem o evento permanecem
Isso evita divergência entre estado de negócio e notificação assíncrona.

11. Estratégia do worker
Forma escolhida
Worker implementado como processo separado em loop simples, iniciado por comando próprio.
Motivo
O desafio aceita explicitamente processo simples em loop ou command separado. Não há exigência de Celery, RQ ou broker dedicado.
O que essa escolha entrega
execução simples
menos dependências
menos pontos de falha
menor custo de setup
boa demonstrabilidade local
Limitação
Esta abordagem não cobre escalonamento distribuído, particionamento de fila ou alta taxa de eventos. Isso é aceitável porque o teste não pede esse tipo de carga.

12. Estratégia de autenticação
Escolha
JWT simples com tabela de usuários local.
Motivo
A solução precisa ter login funcional e conceito de usuário. Token fixo reduziria demais o valor demonstrativo do fluxo full stack. JWT simples resolve o requisito sem inflar o escopo.
O que não entra
refresh token
revogação distribuída
múltiplos papéis complexos
recuperação de senha
cadastro aberto

13. Estratégia de e-mail
Escolha
Envio para mail sink local em ambiente de teste.
Motivo
O desafio exige notificação por e-mail, mas não exige entrega real em provedor externo. O objetivo aqui é demonstrar:
geração do evento
processamento assíncrono
conteúdo mínimo do e-mail
idempotência do worker
O que não entra
SMTP real
filas externas de e-mail
webhooks de entrega
reenvio baseado em bounce

14. Observabilidade desta fase
Esta fase terá observabilidade mínima, suficiente para depuração e demonstração.
Backend
logs estruturados básicos
logs de erro de validação
logs de conflito de reserva
logs de criação de evento no outbox
Worker
logs de evento processado
logs de tentativa e falha
logs de evento já processado ou ignorado por idempotência
O que fica fora
tracing distribuído
métricas Prometheus
dashboards
correlação avançada
Esses itens foram descartados porque não aumentam a nota do teste proporcionalmente ao tempo que consumiriam.

15. Segurança desta fase
A solução cobre o mínimo necessário para o desafio:
autenticação para operações de reserva
validação de entrada no backend
proteção de endpoints autenticados
hash de senha
segredos fora do código-fonte
distinção entre erro de autenticação, validação e conflito
O foco aqui é não deixar brechas básicas na API. Não entra hardening completo de produção.

16. Riscos e limites
16.1 Risco principal
A parte mais sensível é a concorrência entre reservas da mesma sala.
Se a checagem de conflito ficar fora da transação ou sem proteção por sala, a solução pode aceitar duas reservas conflitantes sob carga concorrente.
16.2 Limite principal
O worker em loop simples atende ao desafio, mas não representa um pipeline distribuído de alto volume.
16.3 Limite de autenticação
A autenticação será funcional, mas deliberadamente simples. O objetivo é sustentar o fluxo do teste, não construir um subsistema completo de identidade.
16.4 Limite de UI
A interface será suficiente para uso e validação do fluxo. Não haverá esforço de refinamento visual além do necessário para clareza e feedback.

17. Arquitetura rejeitada
17.1 Microserviços
Não foi adotada arquitetura de microserviços.
Motivo:
o domínio é pequeno
a solução precisa ser executável localmente pelo avaliador
o worker já cumpre a separação operacional relevante do desafio
separar API, auth, booking e notificação em serviços independentes aumentaria custo de integração, volume de configuração e superfície de falha sem melhorar a avaliação
17.2 SQLite como solução final
Não será usado como banco final da solução.
Motivo:
concorrência e transação são parte central do teste
PostgreSQL oferece melhor base para demonstrar esse comportamento
17.3 Broker externo
Redis, RabbitMQ ou Celery não serão adotados nesta fase.
Motivo:
o desafio não exige essa infraestrutura
um worker separado com polling resolve o problema com menos moving parts

ADR-001 — Monorepo modular
Contexto
O desafio permite monorepo ou estrutura separada. A solução precisa ser simples de rodar, revisar e testar.
Decisão
Adotar monorepo modular com:
apps/backend
apps/frontend
documentação em docs/
execução integrada via Docker Compose
Alternativas consideradas
repositórios separados para backend e frontend
monorepo com serviços distribuídos adicionais
Motivo da decisão
O problema tem domínio único e fronteira de contexto pequena. Monorepo reduz fricção de setup, facilita revisão e mantém backend, frontend e worker no mesmo ciclo de mudança.
Consequências
execução local simplificada
revisão mais fácil
menor complexidade operacional
dependência maior de disciplina estrutural dentro do repositório

ADR-002 — FastAPI no backend
Contexto
O desafio aceita framework livre em Python. A vaga valoriza Python backend, FastAPI e APIs REST.
Decisão
Usar FastAPI como framework principal da API.
Alternativas consideradas
Django
Flask
Motivo da decisão
FastAPI oferece:
boa velocidade de implementação
tipagem clara
validação com Pydantic
integração simples com documentação de API
boa aderência à vaga
Consequências
desenvolvimento rápido de endpoints e validações
menor overhead estrutural do que Django para este escopo
necessidade de definir explicitamente partes que Django já traria prontas

ADR-003 — PostgreSQL como banco principal
Contexto
O desafio permite SQLite, mas recomenda PostgreSQL. A parte mais crítica da solução envolve transação e concorrência.
Decisão
Usar PostgreSQL como banco principal em ambiente local e final do teste.
Alternativas consideradas
SQLite
MySQL
Motivo da decisão
PostgreSQL dá melhor base para:
transações consistentes
locks previsíveis
modelagem relacional limpa
demonstração de tratamento de concorrência
Consequências
setup local ligeiramente mais pesado do que SQLite
maior valor técnico para o avaliador

ADR-004 — Controle de concorrência por sala dentro da transação
Contexto
A solução não pode permitir reservas conflitantes na mesma sala em requisições simultâneas.
Decisão
Serializar a criação e edição de reservas por sala com lock transacional na sala alvo e checagem de overlap dentro da transação.
Alternativas consideradas
somente validação em aplicação sem lock
fila serial externa
constraint avançada como solução primária
Motivo da decisão
Essa abordagem é a mais direta para o tamanho do problema e reduz risco de race condition no cenário que realmente importa.
Consequências
implementação mais simples e auditável
contenção limitada à mesma sala
necessidade de documentar bem o motivo da escolha

ADR-005 — Outbox + worker simples
Contexto
O desafio exige outbox transacional e worker separado com retry e idempotência.
Decisão
Usar tabela de outbox no PostgreSQL e worker em processo separado com loop simples e polling controlado.
Alternativas consideradas
Celery
RQ
broker externo
Motivo da decisão
O padrão outbox é obrigatório, mas o meio de processamento pode ser simples. O worker em loop separado é suficiente para demonstrar:
isolamento de processamento
retry
idempotência
execução separada da API
Consequências
menos infraestrutura
menor custo de setup
sem escalonamento distribuído nesta fase

ADR-006 — JWT simples para autenticação
Contexto
O desafio exige autenticação e conceito de usuário.
Decisão
Usar autenticação por login com JWT simples e usuários seedados/localmente cadastrados.
Alternativas consideradas
token fixo
sessão em cookie
auth externa
Motivo da decisão
JWT simples demonstra fluxo real de login sem abrir escopo extra.
Consequências
frontend consegue exercitar login real
backend protege endpoints de reserva
autenticação permanece simples o bastante para o prazo

18. Definition of Done do HLD
Este documento estará concluído quando:
a arquitetura da solução estiver clara
a divisão entre frontend, backend, banco e worker estiver definida
a estratégia de concorrência estiver decidida
a estratégia de outbox estiver decidida
a estratégia de autenticação estiver decidida
as decisões principais estiverem registradas como ADRs
o LLD puder ser escrito sem reabrir decisões centrais
