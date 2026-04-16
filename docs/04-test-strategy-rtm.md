Test Strategy + RTM Lite — Meeting Room Booking + Async Notification System

1. Objetivo
Definir como a solução será validada antes da submissão.
Este documento existe para:
priorizar o que precisa ser testado
ligar requisitos a casos de teste
evitar tempo gasto em cobertura que não aumenta a nota do teste
deixar claro o que precisa estar verde para entregar
O foco não é cobertura percentual por si só. O foco é provar que a solução atende os pontos que o desafio explicitamente avalia:
regras de negócio
concorrência
outbox
worker
autenticação
fluxo mínimo do frontend
documentação técnica.

2. Escopo da validação
A estratégia de testes cobre:
backend
worker
frontend
integração local entre componentes
critérios mínimos de saída para submissão
Ficam fora desta fase:
testes de carga
testes de segurança avançados
testes cross-browser extensivos
testes de acessibilidade formais
testes de chaos engineering
testes de observabilidade avançada
Esses itens não aumentam o valor da entrega no contexto do desafio e consumiriam tempo que precisa ser investido nas partes centrais.

3. Princípios da estratégia
3.1 Testar risco antes de testar volume
Os testes devem priorizar os pontos que podem reprovar a solução:
conflito de reserva
corrida concorrente
divergência entre reserva e outbox
worker reenviando evento
autenticação quebrada
frontend sem tratar erro de conflito
3.2 Testar comportamento observável
Sempre que possível, validar:
resposta da API
efeito persistido no banco
estado do outbox
efeito do worker
feedback visível no frontend
3.3 Evitar teste redundante
Não repetir o mesmo comportamento em três camadas sem ganho real.
Exemplo:
se a regra de duração já está bem coberta em backend, o frontend só precisa validar fluxo básico e exibir erro de forma consistente
3.4 Priorizar teste de integração no backend
Neste projeto, integração vale mais que unidade isolada em boa parte dos casos, porque:
reserva depende de banco
concorrência depende de transação
outbox depende de persistência atômica
worker depende de estado persistido

4. Riscos prioritários
R-01 — Reserva conflitante ser aceita
Se a solução aceitar duas reservas ativas sobrepostas na mesma sala, ela falha no requisito central do domínio.
R-02 — Corrida concorrente criar duplicidade lógica
Se duas requisições simultâneas passarem na validação e gravarem reservas conflitantes, a solução falha na parte mais técnica do desafio.
R-03 — Reserva ser gravada sem outbox
Se a reserva for persistida sem o evento correspondente, o fluxo assíncrono perde consistência.
R-04 — Worker reenviar evento
Se o worker processar o mesmo evento mais de uma vez sem controle, o requisito de idempotência falha.
R-05 — Frontend não tratar conflito de forma clara
O desafio pede exibição de erro de conflito. Se esse erro não aparecer de forma útil, a UI falha em um ponto explícito de avaliação.
R-06 — Login quebrado ou inconsistente
Sem login funcional, o fluxo protegido de reservas perde validade.

5. Camadas de teste
5.1 Backend — testes de unidade seletivos
Uso restrito para:
funções puras de validação
helpers de duração
montagem de payload de e-mail
cálculo de backoff do worker
Não será a camada principal do projeto.
5.2 Backend — testes de integração
Camada principal de validação do backend.
Vai cobrir:
API de auth
API de rooms
API de bookings
persistência do outbox
regras de conflito
cancelamento lógico
comportamento transacional
execução do worker contra banco real de teste
5.3 Frontend — testes de componente/fluxo
Cobrir:
login
criação de reserva
exibição de erro de conflito
integração com backend mockado ou ambiente controlado
tratamento básico de loading e erro
5.4 Smoke local de ponta a ponta
Validação manual curta antes da entrega:
subir stack
fazer login
criar sala
criar reserva
tentar conflito
cancelar reserva
verificar e-mails no mail sink
rodar worker

6. Estratégia por área
6.1 Auth
Objetivo
Garantir que o fluxo protegido esteja funcional.
O que validar
login com credencial válida
login com credencial inválida
acesso a endpoint protegido sem token
acesso a endpoint protegido com token válido
Critério de saída
token emitido corretamente
401 consistente para acesso sem autenticação

6.2 Rooms
Objetivo
Garantir base estável para reservas.
O que validar
criar sala válida
rejeitar nome duplicado
rejeitar capacidade inválida
listar salas
consultar sala existente
retornar erro para sala inexistente
Critério de saída
regra de unicidade e capacidade estável
endpoints básicos funcionando

6.3 Bookings — validação de domínio
Objetivo
Garantir que a reserva respeite as regras do desafio.
O que validar
start_at < end_at
duração mínima de 15 minutos
duração máxima de 8 horas
payload com timezone
reserva criada com sala existente
reserva com participantes válidos
reserva cancelada permanece persistida
Critério de saída
todos os cenários inválidos retornam erro estável
reserva válida é persistida corretamente

6.4 Bookings — conflito de horário
Objetivo
Garantir que overlap seja tratado corretamente.
O que validar
conflito quando new_start < existing_end AND new_end > existing_start
não conflito quando horários apenas encostam
reserva cancelada não entra no cálculo
edição da própria reserva não se auto-bloqueia indevidamente
Critério de saída
conflito retorna 409
horários adjacentes são aceitos

6.5 Concorrência
Objetivo
Provar que a solução não aceita duas reservas conflitantes para a mesma sala em corrida concorrente.
O que validar
disparar duas requisições quase simultâneas para a mesma sala e faixa compatível com conflito
resultado esperado:
uma reserva criada com sucesso
a outra rejeitada por conflito
Critério de saída
nunca existir duas reservas ativas conflitantes para a mesma sala após o teste
Observação
Este é um teste crítico e não opcional. O README coloca explicitamente concorrência como parte da avaliação.

6.6 Outbox transacional
Objetivo
Garantir que reserva e evento sejam persistidos de forma atômica.
O que validar
criação de reserva gera evento BOOKING_CREATED
edição gera BOOKING_UPDATED
cancelamento gera BOOKING_CANCELED
evento e alteração da reserva existem juntos após commit
em falha transacional simulada, nenhum dos dois permanece parcialmente salvo
Critério de saída
não existe estado em que a reserva foi alterada sem evento correspondente do mesmo ato de negócio

6.7 Worker
Objetivo
Garantir processamento assíncrono correto.
O que validar
worker busca eventos pendentes
worker envia e-mail
worker marca evento como processado
worker incrementa tentativas em caso de falha
worker respeita limite de tentativas
worker não envia duas vezes o mesmo evento com entrega já registrada
Critério de saída
evento sai de pending para processed quando sucesso
evento não é reenviado indevidamente
erro transitório gera retry controlado

6.8 Frontend
Objetivo
Garantir que a UI entregue o fluxo mínimo pedido.
O que validar
fluxo básico de login
tela de listagem de salas
criação de reserva
exibição de erro de conflito
loading em requisição principal
feedback de sucesso e erro
Critério de saída
o fluxo principal é executável sem intervenção manual no estado do app
conflito é mostrado ao usuário de forma clara

7. Matriz de rastreabilidade leve (RTM Lite)
7.1 Requisitos de salas
ID
Requisito
Tipo de teste
Casos
RF-ROOM-01
Criar sala válida
Integração backend
TC-BE-ROOM-01
RF-ROOM-02
Nome único
Integração backend
TC-BE-ROOM-02
RF-ROOM-03
Capacidade válida
Integração backend
TC-BE-ROOM-03
RF-ROOM-04
Listar salas
Integração backend / frontend
TC-BE-ROOM-04, TC-FE-ROOM-01
RF-ROOM-05
Visualizar detalhes
Integração backend
TC-BE-ROOM-05

7.2 Requisitos de autenticação
ID
Requisito
Tipo de teste
Casos
RF-AUTH-01
Login válido
Integração backend / frontend
TC-BE-AUTH-01, TC-FE-AUTH-01
RF-AUTH-02
Login inválido
Integração backend
TC-BE-AUTH-02
RF-AUTH-03
Endpoint protegido exige token
Integração backend
TC-BE-AUTH-03

7.3 Requisitos de reservas
ID
Requisito
Tipo de teste
Casos
RF-BOOK-01
Criar reserva válida
Integração backend / frontend
TC-BE-BOOK-01, TC-FE-BOOK-01
RF-BOOK-02
start_at < end_at
Integração backend
TC-BE-BOOK-02
RF-BOOK-03
Duração mínima 15 min
Integração backend
TC-BE-BOOK-03
RF-BOOK-04
Duração máxima 8 h
Integração backend
TC-BE-BOOK-04
RF-BOOK-05
Timezone obrigatório
Integração backend
TC-BE-BOOK-05
RF-BOOK-06
Sem overlap ativo
Integração backend
TC-BE-BOOK-06
RF-BOOK-07
Horários encostados permitidos
Integração backend
TC-BE-BOOK-07
RF-BOOK-08
Editar reserva
Integração backend / frontend
TC-BE-BOOK-08, TC-FE-BOOK-02
RF-BOOK-09
Cancelar reserva logicamente
Integração backend / frontend
TC-BE-BOOK-09, TC-FE-BOOK-03
RF-BOOK-10
Reserva cancelada não conta para conflito
Integração backend
TC-BE-BOOK-10

7.4 Concorrência
ID
Requisito
Tipo de teste
Casos
RF-CONC-01
Duas requisições simultâneas não criam reservas conflitantes
Integração backend concorrente
TC-BE-CONC-01

7.5 Outbox e worker
ID
Requisito
Tipo de teste
Casos
RF-OUTBOX-01
Criação grava outbox
Integração backend
TC-BE-OUTBOX-01
RF-OUTBOX-02
Edição grava outbox
Integração backend
TC-BE-OUTBOX-02
RF-OUTBOX-03
Cancelamento grava outbox
Integração backend
TC-BE-OUTBOX-03
RF-OUTBOX-04
Reserva + outbox na mesma transação
Integração backend
TC-BE-OUTBOX-04
RF-WORKER-01
Worker processa evento pendente
Integração backend/worker
TC-BE-WORKER-01
RF-WORKER-02
Worker faz retry
Integração backend/worker
TC-BE-WORKER-02
RF-WORKER-03
Worker evita envio duplicado
Integração backend/worker
TC-BE-WORKER-03

7.6 Frontend mínimo
ID
Requisito
Tipo de teste
Casos
RF-FE-01
Login
Frontend
TC-FE-AUTH-01
RF-FE-02
Criar reserva
Frontend
TC-FE-BOOK-01
RF-FE-03
Exibir erro de conflito
Frontend
TC-FE-BOOK-04
RF-FE-04
Integração com backend
Frontend
TC-FE-INT-01
RF-FE-05
Loading e erro
Frontend
TC-FE-UI-01


8. Catálogo de casos de teste
8.1 Backend — Auth
TC-BE-AUTH-01
Objetivo: login com credencial válida
Entrada: e-mail e senha corretos
Esperado: 200, token bearer e usuário retornado
TC-BE-AUTH-02
Objetivo: login com credencial inválida
Entrada: senha incorreta
Esperado: 401 e código de erro estável
TC-BE-AUTH-03
Objetivo: endpoint protegido sem token
Entrada: chamada para criação de reserva sem auth
Esperado: 401

8.2 Backend — Rooms
TC-BE-ROOM-01
Objetivo: criar sala válida
Esperado: 201 e sala persistida
TC-BE-ROOM-02
Objetivo: rejeitar nome duplicado
Pré-condição: sala com mesmo nome já existente
Esperado: 409
TC-BE-ROOM-03
Objetivo: rejeitar capacidade inválida
Entrada: capacidade zero ou negativa
Esperado: 422
TC-BE-ROOM-04
Objetivo: listar salas
Esperado: 200 com coleção contendo as salas persistidas
TC-BE-ROOM-05
Objetivo: consultar sala existente
Esperado: 200 para id válido e 404 para id inexistente

8.3 Backend — Bookings
TC-BE-BOOK-01
Objetivo: criar reserva válida
Esperado: 201, reserva persistida, status active
TC-BE-BOOK-02
Objetivo: rejeitar intervalo invertido
Entrada: start_at >= end_at
Esperado: 422
TC-BE-BOOK-03
Objetivo: rejeitar duração menor que 15 minutos
Esperado: 422
TC-BE-BOOK-04
Objetivo: rejeitar duração maior que 8 horas
Esperado: 422
TC-BE-BOOK-05
Objetivo: rejeitar data sem timezone
Esperado: 422
TC-BE-BOOK-06
Objetivo: rejeitar conflito de horário
Pré-condição: reserva ativa existente na mesma sala
Esperado: 409
TC-BE-BOOK-07
Objetivo: aceitar horários adjacentes
Pré-condição: reserva de 10:00 a 11:00
Entrada: nova reserva 11:00 a 12:00
Esperado: 201
TC-BE-BOOK-08
Objetivo: editar reserva válida
Esperado: 200, reserva atualizada e evento de update criado
TC-BE-BOOK-09
Objetivo: cancelar reserva logicamente
Esperado: 200, status = canceled, linha permanece no banco
TC-BE-BOOK-10
Objetivo: reserva cancelada não entra no conflito
Pré-condição: reserva anterior cancelada
Esperado: nova reserva sobre a mesma faixa é aceita

8.4 Backend — Concorrência
TC-BE-CONC-01
Objetivo: impedir criação concorrente conflitante
Cenário: duas requisições simultâneas para a mesma sala e intervalo sobreposto
Esperado: uma transação conclui com sucesso e a outra falha por conflito; banco termina com apenas uma reserva ativa compatível
Observação de implementação
Este teste deve rodar contra banco real de teste e não contra repositório mockado.

8.5 Backend — Outbox
TC-BE-OUTBOX-01
Objetivo: criação de reserva gera BOOKING_CREATED
Esperado: existe linha correspondente em outbox_events
TC-BE-OUTBOX-02
Objetivo: edição gera BOOKING_UPDATED
Esperado: evento persistido após update
TC-BE-OUTBOX-03
Objetivo: cancelamento gera BOOKING_CANCELED
Esperado: evento persistido após cancelamento
TC-BE-OUTBOX-04
Objetivo: alteração da reserva e outbox na mesma transação
Estratégia: simular falha entre persistência lógica e commit
Esperado: sem commit parcial

8.6 Backend — Worker
TC-BE-WORKER-01
Objetivo: worker processa evento pendente
Pré-condição: evento pending no outbox
Esperado: evento marcado como processed e entrega registrada
TC-BE-WORKER-02
Objetivo: worker incrementa tentativas em falha
Estratégia: simular falha de envio no mail service
Esperado: attempts incrementado, available_at atualizado, status permanece pending ou vira failed conforme tentativa
TC-BE-WORKER-03
Objetivo: worker evita envio duplicado
Pré-condição: email_deliveries já contém entrega do evento
Esperado: nenhuma nova entrega, evento não é reenviado

8.7 Frontend
TC-FE-AUTH-01
Objetivo: fluxo básico de login
Entrada: credenciais válidas
Esperado: token salvo, navegação para área autenticada
TC-FE-ROOM-01
Objetivo: listar salas
Esperado: loading inicial, renderização da lista e tratamento de erro
TC-FE-BOOK-01
Objetivo: criar reserva com sucesso
Esperado: formulário envia payload, mostra feedback de sucesso e atualiza tela
TC-FE-BOOK-02
Objetivo: editar reserva
Esperado: formulário pré-carregado, envio bem-sucedido e atualização de tela
TC-FE-BOOK-03
Objetivo: cancelar reserva
Esperado: confirmação, chamada à API e feedback de sucesso
TC-FE-BOOK-04
Objetivo: exibir erro de conflito
Estratégia: mockar resposta 409 BOOKING_CONFLICT
Esperado: mensagem clara ao usuário
TC-FE-INT-01
Objetivo: integração básica com backend
Esperado: fluxo principal usa cliente HTTP real ou stub compatível com contrato
TC-FE-UI-01
Objetivo: tratamento de loading e erro
Esperado: estados visíveis e sem travamento da tela

9. Dados de teste
9.1 Usuário
user@example.com
senha conhecida em ambiente local
9.2 Salas
Sala 01, capacidade 10
Sala 02, capacidade 6
9.3 Reservas de referência
reserva A: 2026-04-15T10:00:00Z até 2026-04-15T11:00:00Z
reserva B adjacente: 2026-04-15T11:00:00Z até 2026-04-15T12:00:00Z
reserva C conflitante: 2026-04-15T10:30:00Z até 2026-04-15T11:30:00Z
Esses dados devem ser reutilizados para reduzir inconsistência entre testes.

10. Ambiente de teste
10.1 Backend
pytest
banco de teste PostgreSQL isolado
aplicação FastAPI inicializada em contexto de teste
serviço de e-mail substituível por fake/spied adapter nos testes específicos
10.2 Frontend
Vitest
Testing Library
mock de API por handler local ou cliente interceptado
rotas reais do app para fluxo de login e reserva
10.3 Integração local final
Docker Compose
banco
backend
frontend
mail sink
worker

11. Evidências esperadas
Antes da entrega, o repositório deve conter evidências mínimas de que os testes foram pensados para o risco real do problema.
Backend
casos cobrindo conflito, concorrência, outbox e worker
testes de autenticação e validação de data
resultado executável por comando claro
Frontend
casos cobrindo login, criação de reserva e erro de conflito
resultado executável por comando claro
README
como rodar testes
quais decisões técnicas afetam o comportamento testado

12. Critérios de saída
A solução só deve ser considerada pronta para submissão quando os itens abaixo estiverem atendidos.
Obrigatórios
testes de backend passando para:
datas
conflito
permissões
outbox
worker
idempotência
testes de frontend passando para:
login
criar reserva
erro de conflito
integração básica
smoke local concluído com:
login
criação de sala
criação de reserva
tentativa de conflito
cancelamento
processamento do worker
visualização do e-mail no mail sink
Não obrigatórios para submissão
cobertura percentual alta
suíte extensa de componentes visuais
testes de performance

13. Ordem de execução recomendada
Fase 1 — backend crítico
auth
rooms
bookings sem concorrência
conflito
concorrência
outbox
worker
Fase 2 — frontend mínimo
login
listagem de salas
criação de reserva
edição/cancelamento
erro de conflito
Fase 3 — fechamento
smoke local
revisão de README
revisão dos comandos de teste
conferência final dos critérios de saída

14. Limitações assumidas
14.1 Teste concorrente
O teste de concorrência vai validar o cenário mais importante do desafio, não uma matriz completa de interleavings.
14.2 Worker
A estratégia de teste do worker cobre retry e idempotência lógica da aplicação. Não cobre garantia de entrega “exactly once” contra um provedor real externo.
14.3 Frontend
Os testes do frontend serão orientados a fluxo e comportamento, não a cobertura visual detalhada.

15. Definition of Done do documento
Este documento está concluído quando:
cada requisito central do desafio tiver ao menos um teste associado
os riscos principais estiverem refletidos na priorização
existir critério de saída claro para submissão
a implementação puder seguir sem discussão adicional sobre “o que testar primeiro”

