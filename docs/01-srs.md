SRS — Meeting Room Booking + Async Notification System

1. Objetivo
Definir o escopo funcional e os critérios mínimos de aceitação da solução do teste técnico.
O documento existe para evitar desvio de escopo no processo de implementação e para servir de base para:
arquitetura
detalhamento técnico
testes
README final
Ele não trata de roadmap, estratégia de produto ou evolução futura. Foquei apenas na entrega do desafio dentro do prazo e com rastreabilidade suficiente para revisão técnica.

2. Escopo desta fase
A solução deve entregar uma aplicação full stack para reserva de salas com notificações assíncronas por e-mail.
O escopo obrigatório inclui:
autenticação
cadastro e consulta de salas
criação, edição e cancelamento de reservas
prevenção de conflito de horário para reservas ativas da mesma sala
persistência de eventos em outbox na mesma transação da alteração da reserva
worker separado para processar notificações pendentes
testes mínimos de backend e frontend
README com instruções de execução e decisões técnicas.

3. Fora de escopo
Nesta fase, a solução não cobre:
recorrência de reservas
calendário com visão por dia, semana ou mês
convites reais por SMTP/serviço externo em ambiente produtivo
fila distribuída com broker dedicado
múltiplos perfis de usuário com regras mais complexas de autorização
histórico de alterações completo por auditoria de negócio
paginação, busca avançada ou filtros complexos de salas e reservas
internacionalização
notificação por SMS, WhatsApp ou push
microserviços
escalonamento distribuído do worker

4. Entidades principais
4.1 Room
Representa uma sala reservável.
Campos mínimos:
id
name
capacity
created_at
updated_at
Regras:
name deve ser único
capacity deve ser inteiro positivo
4.2 User
Representa o usuário autenticado que opera a aplicação.
Campos mínimos:
id
email
password_hash
created_at
Observação:
Foquei em um modelo simples com autenticação funcional pois para o teste não é necessário implementar gestão administrativa de usuários
4.3 Booking
Representa uma reserva de sala.
Campos mínimos:
id
title
room_id
user_id
start_at
end_at
status
participants
created_at
updated_at
Regras:
status vai permitir active e canceled
reservas canceladas permanecem  persistidas
4.4 OutboxEvent
Representa um evento pendente de notificação.
Campos mínimos:
id
aggregate_type
aggregate_id
event_type
payload
status
attempts
available_at
processed_at
dedupe_key
last_error
created_at
updated_at
Função:
desacoplar alteração de reserva do envio assíncrono do e-mail

5. Requisitos funcionais
RF-01 — Autenticação
A aplicação deve exigir autenticação para operações de reserva.
Critérios:
deve existir endpoint ou fluxo de login
a autenticação simples e funcional para o teste.
usuários autenticados podem criar, editar e cancelar reservas
usuários não autenticados não podem executar essas operações.
RF-02 — Criar sala
A API deve permitir criar uma sala com nome e capacidade.
Critérios:
nome duplicado deve retornar erro de validação
capacidade inválida deve retornar erro de validação.
RF-03 — Listar salas
A API deve permitir listar salas cadastradas.
Critério:
a listagem deve retornar ao menos id, nome e capacidade
RF-04 — Visualizar detalhes da sala
A API deve permitir consultar uma sala específica.
Critério:
consulta a id inexistente deve retornar erro consistente
RF-05 — Criar reserva
A API deve permitir criar uma reserva para uma sala.
Campos obrigatórios:
title
room_id
start_at
end_at
participants
Regras:
datas devem estar em ISO 8601 com timezone
start_at deve ser menor que end_at
duração mínima: 15 minutos
duração máxima: 8 horas
não pode existir sobreposição com reserva ativa da mesma sala
reservas que apenas encostam no horário são válidas.
RF-06 — Editar reserva
A API deve permitir alterar título, horários, participantes ou sala de uma reserva ativa.
Regras:
a reserva alterada continua sujeita às mesmas validações de conflito e duração
alteração deve gerar evento de outbox
reserva cancelada não deve ser editável
RF-07 — Cancelar reserva
A API deve permitir cancelar uma reserva.
Regras:
cancelamento deve ser lógico
a reserva continua persistida com status canceled
cancelamento deve gerar evento de outbox.
RF-08 — Regra de conflito
A API deve rejeitar criação ou edição de reserva quando houver sobreposição com reserva ativa da mesma sala.
A condição de conflito é:
new_start < existing_end AND new_end > existing_start
Critérios:
se não houver conflito, a reserva pode ser criada
se apenas encostar no horário anterior ou posterior, a reserva deve ser aceita.
RF-09 — Concorrência
A aplicação deve impedir que duas requisições simultâneas criem reservas conflitantes para a mesma sala.
Critérios:
a estratégia deve ser documentada
o sistema deve garantir consistência mesmo com duas tentativas quase simultâneas de reserva para a mesma faixa de horário.
RF-10 — Outbox transacional
Ao criar, editar ou cancelar uma reserva, a aplicação deve:
persistir a alteração da reserva
persistir um evento na tabela de outbox
garantir que ambos ocorram na mesma transação.
RF-11 — Worker de notificações
Deve existir um processo separado responsável por ler eventos pendentes do outbox e processar envio de e-mail.
Critérios:
buscar eventos pendentes
enviar notificação
marcar como processado
controlar tentativas
suportar retry
evitar envio duplicado.
RF-12 — Conteúdo mínimo do e-mail
A notificação deve conter ao menos:
título da reunião
sala
horário
tipo de evento: criada, alterada ou cancelada.
RF-13 — Frontend mínimo
O frontend deve permitir:
login
listar salas
criar reserva
editar reserva
cancelar reserva
A interface deve tratar:
loading
erro
feedback de sucesso ou falha.

6. Requisitos não funcionais mínimos
RNF-01 — Execução local
A solução deve ser executável localmente por avaliador com instruções claras.
RNF-02 — Clareza estrutural
O repositório deve separar backend, frontend e worker de forma que o avaliador consiga localizar rapidamente:
código da API
código da interface
testes
documentação de execução
RNF-03 — Persistência confiável
A solução final deve usar banco relacional que suporte bem transação e concorrência. PostgreSQL será adotado como baseline de implementação.
RNF-04 — Testabilidade
As regras principais devem ser cobertas por testes automatizados de backend e frontend.

7. Regras de negócio consolidadas
RB-01
Toda reserva deve referenciar uma sala existente.
RB-02
Toda reserva deve ser criada por usuário autenticado.
RB-03
start_at deve ser anterior a end_at.
RB-04
A duração da reserva deve estar entre 15 minutos e 8 horas.
RB-05
Não pode existir conflito com outra reserva ativa da mesma sala.
RB-06
Reservas canceladas não participam da checagem de conflito.
RB-07
Reservas canceladas não devem ser excluídas fisicamente.
RB-08
Cada criação, edição ou cancelamento de reserva deve gerar um evento correspondente no outbox.
RB-09
A gravação da reserva e do evento de outbox deve ser atômica.
RB-10
O worker não deve reenviar duas vezes o mesmo evento com sucesso já registrado.

8. Casos de erro esperados
A aplicação deve tratar de forma explícita, ao menos, os cenários abaixo:
tentativa de login com credenciais inválidas
criação de sala com nome duplicado
criação de sala com capacidade inválida
criação de reserva com data inválida
criação de reserva com duração menor que 15 minutos
criação de reserva com duração maior que 8 horas
criação ou edição de reserva com conflito de horário
edição de reserva inexistente
cancelamento de reserva inexistente
operação protegida sem autenticação
falha temporária no processamento do worker
reprocessamento de evento já concluído

9. Critérios de aceite
Para estar de acordo com o planejado, a solução será considerada pronta para submissão quando os itens abaixo estiverem atendidos.
CA-01 — Salas
criar sala funciona
listar salas funciona
consultar sala funciona
nome duplicado é rejeitado
capacidade inválida é rejeitada
CA-02 — Reservas
criar reserva válida funciona
editar reserva válida funciona
cancelar reserva funciona
reservas canceladas permanecem persistidas
conflito de horário é rejeitado
reserva que apenas encosta em outra é aceita
CA-03 — Concorrência
duas tentativas simultâneas de reserva conflitante para a mesma sala não podem resultar em duas reservas ativas válidas
CA-04 — Autenticação
usuário autenticado consegue criar, editar e cancelar reservas
usuário não autenticado recebe erro consistente
CA-05 — Outbox
criação de reserva gera evento BOOKING_CREATED
edição de reserva gera evento BOOKING_UPDATED
cancelamento gera evento BOOKING_CANCELED
evento é persistido na mesma transação da alteração da reserva.
CA-06 — Worker
worker processa eventos pendentes
worker marca sucesso
worker incrementa tentativas em caso de falha
worker evita reenvio duplicado
CA-07 — Frontend
login funciona
listagem de salas funciona
criação de reserva funciona
erro de conflito é exibido ao usuário
loading e erro são tratados nas telas mínimas.
CA-08 — Entrega
repositório contém backend, frontend, testes e README
README explica como rodar backend, frontend e worker
README lista variáveis de ambiente e decisões técnicas.

10. Riscos principais desta fase
R-01 — Conflito concorrente
Risco de duas requisições simultâneas criarem reservas conflitantes para a mesma sala.
Impacto:
quebra da regra central do domínio
reprovação técnica provável
Tratamento:
Vericficar resolução feita na arquitetura detalhada no HLD/ADR
R-02 — Divergência entre reserva e outbox
Risco de persistir a reserva sem persistir o evento, ou o contrário.
Impacto:
estado inconsistente
notificação ausente ou indevida
Tratamento:
alteração da reserva e gravação do evento ocorrerão na mesma transação
R-03 — Worker reenviar evento
Risco de envio duplicado por falha intermediária ou reprocessamento indevido.
Impacto:
duplicidade de notificação
perda de confiança no fluxo assíncrono
Tratamento:
modelo de outbox com dedupe e controle de tentativas
R-04 — Escopo crescer
Risco de adicionar refinamentos de UX, autenticação ou infraestrutura que não aumentam a nota do teste.
Impacto:
atraso
menos tempo para testes e regra central
Tratamento:
manter o escopo preso a este documento

11. Definition of Done desta etapa
O SRS estará aprovado quando:
todos os requisitos obrigatórios do README estiverem refletidos aqui
existir delimitação clara de escopo e fora de escopo
as regras puderem ser transformadas em arquitetura e testes sem interpretação ambígua
não houver dependência de decisões técnicas ainda não formalizadas no HLD
