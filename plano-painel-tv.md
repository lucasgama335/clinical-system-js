# Plano de Implementação — Painel de Chamada para TV (Senhas e Salas/Guichês)

## 1. Visão Geral

Implementação de um **Painel de Chamada em Tempo Real para TV** integrado ao fluxo atual de agendamentos e sala de espera (`waiting_room`) do sistema clínico, com suporte estrutural também para senhas avulsas de recepção/triagem.

A solução é composta por **4 pilares**:

1. **Salas / Guichês (`service_locations`)**: cadastro físico dos locais de atendimento (ex.: *Consultório 01*, *Consultório 02*, *Guichê 01*, *Sala de Exames*), separado de `departments` (que representa especialidades).
2. **Senhas e Chamadas (`queue_tickets` + `queue_call_events`)**: geração atômica de senha diária (ex.: `N-001`, `P-001`, `U-001`) integrada ao check-in do agendamento, com separação clara entre **chamar/rechamar na TV** e **iniciar atendimento**.
3. **Painéis de TV Pareados (`tv_displays` + `tv_display_devices`)**: autenticação dedicada de dispositivo em modo *kiosk* (sem manter sessão de usuário logada na TV).
4. **Atualização em Tempo Real (SSE + Redis Pub/Sub)**: entrega instantânea de chamadas na TV sem necessidade de WebSocket/Socket.io, mantendo o padrão *fail-open* do Redis já existente no projeto.

---

## 2. Arquitetura e Decisões Técnicas

### 2.1. Fluxo Geral

```mermaid
flowchart LR
    R["Recepção / Profissional"] -->|"Check-in (waiting_room)"| API["Backend Express 5"]
    R -->|"Chamar / Rechamar (locationId)"| API
    API --> PG[("PostgreSQL / Drizzle")]
    API -->|"Publish evento"| REDIS[("Redis Pub/Sub\n(fail-open local)")]
    REDIS -->|"SSE stream"| TV["TV /painel (Kiosk)"]
    API -->|"GET /snapshot (reconciliação)"| TV
```

### 2.2. Tempo Real: Server-Sent Events (SSE) + Redis Pub/Sub

- **Justificativa:** a comunicação da TV é unidirecional (servidor → TV). SSE utiliza HTTP nativo (`EventSource`), reconecta automaticamente, funciona de forma estável atrás de proxies/HTTPS e não adiciona novas dependências no backend ou frontend.
- **Escalabilidade e Fail-open:** reutiliza o `ioredis` existente (`backend/src/common/infra/redis-client.provider.ts`) com uma conexão dedicada (`redisClient.duplicate()`) para `SUBSCRIBE`. Caso o Redis fique indisponível, o broker degrada para `EventEmitter` local e a TV executa ressincronização periódica via `GET /api/tv-panel/snapshot`.
- **Cuidados de infraestrutura no projeto atual:**
  - Registrar conexões SSE ativas e encerrá-las no `gracefulShutdown` em `backend/src/server.ts` para não bloquear o `server.close()`.
  - Configurar `res.setTimeout(0)`, headers `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, `X-Accel-Buffering: no`, e heartbeat (`: ping\n\n`) a cada 25s.
  - Criar rate limiter dedicado para endpoints da TV (evitando bloqueio pelo `globalApiLimiter` durante reconexões).

### 2.3. Autenticação Dedicada da TV (Modo Kiosk Pareado)

Manter uma TV logada com conta de recepcionista/administrador expõe dados clínicos e causa interrupções por expiração de sessão ou 2FA. O pareamento recomendado funciona assim:

1. A TV abre a rota pública isolada `/painel` (fora do `DashboardLayout`).
2. Sem dispositivo pareado, a TV solicita um código curto temporário (ex.: `482-915`, TTL de 10 min no Redis) e exibe o código + QR Code (reutilizando `qrcode.react` já instalado no frontend).
3. Um usuário autorizado acessa `/app/painel-tv`, escolhe o painel desejado (ex.: *"TV Recepção Térreo"*) e aprova o código.
4. O backend persiste o dispositivo em `tv_display_devices` armazenando apenas o **hash HMAC/SHA-256 do token** (mesmo padrão de `trusted_devices` em `backend/src/database/schemas/auth.schema.ts`) e entrega um cookie `httpOnly` de longa duração escopado exclusivamente para leitura daquele painel.
5. Ao reiniciar ou recarregar, a TV reconecta automaticamente. Em caso de troca/perda, o administrador revoga o dispositivo no painel (com registro em `audit_logs`), desconectando o stream imediatamente.

### 2.4. Privacidade e LGPD

Cada registro em `tv_displays` define seu `patientDisplayMode`:

- `ticket_only` *(padrão recomendado)*: exibe somente a senha (ex.: **`P-004` → `Consultório 03`**).
- `initials`: senha + iniciais (ex.: `N-012 · M. S. O.`).
- `first_name_initial`: primeiro nome + inicial do sobrenome (ex.: `N-012 · Maria S.`).
- `full_name`: nome completo (opt-in explícito por painel).

O payload retornado à TV **nunca** inclui `patientId`, CPF, telefone, observações clínicas ou tipo de procedimento sensível — apenas o DTO sanitizado de exibição.

### 2.5. Ciclo de Vida da Senha vs. Status do Agendamento

Separar **chamar na TV** de **iniciar atendimento** reflete a rotina real da clínica (o paciente leva tempo para se deslocar até a sala e pode precisar ser rechamado):

| Status da Senha (`queue_tickets`) | Origem / Transição | Efeito na TV |
|---|---|---|
| `waiting` | Criada ao mudar agendamento para `waiting_room` (ou emissão avulsa) | Entra na fila de próximos (se habilitada no painel) |
| `called` | Ação **Chamar** ou **Rechamar** (com `locationId`) | Vai para destaque principal + alerta sonoro/voz (debounce de ~5s para rechamada) |
| `in_service` | Sincronizada quando agendamento vai para `in_progress` | Sai do destaque principal e permanece nas últimas chamadas |
| `completed` | Sincronizada quando agendamento vai para `completed` | Encerrada |
| `no_show` / `cancelled` | Sincronizada com `no_show` / `cancelled` ou ação manual | Removida da fila ativa |

---

## 3. Modelagem de Banco de Dados (Drizzle ORM / PostgreSQL)

Criar `backend/src/database/schemas/queue.schema.ts`, exportar em `backend/src/database/schema.ts` e gerar migration com `npm run db:generate` / `npm run db:migrate`.

### 3.1. Tabelas

1. **`service_locations`** (Salas, consultórios e guichês)
   - `id` (`uuid`, PK)
   - `name` (`varchar(100)`, not null) — ex.: `"Consultório 03"`, `"Guichê 01"`
   - `code` (`varchar(30)`, unique case-insensitive, nullable) — ex.: `"CONS-03"`
   - `kind` (`pgEnum`: `'office' | 'counter' | 'exam_room' | 'triage' | 'procedure_room'`)
   - `departmentId` (`uuid`, FK → `departments.id`, `onDelete: 'set null'`, nullable)
   - `isActive` (`boolean`, default `true`)
   - `displayOrder` (`integer`, default `0`)
   - `createdById`, `updatedById`, `createdAt`, `updatedAt`

2. **`tv_displays`** (Configuração dos painéis de TV)
   - `id` (`uuid`, PK)
   - `name` (`varchar(100)`, unique case-insensitive, not null)
   - `description` (`varchar(300)`, nullable)
   - `patientDisplayMode` (`pgEnum`: `'ticket_only' | 'initials' | 'first_name_initial' | 'full_name'`, default `'ticket_only'`)
   - `showProfessionalName` (`boolean`, default `false`)
   - `showUpcomingQueue` (`boolean`, default `true`)
   - `soundEnabled` (`boolean`, default `true`)
   - `ttsEnabled` (`boolean`, default `false`)
   - `theme` (`pgEnum`: `'light' | 'dark'`, default `'dark'`)
   - `footerMessage` (`varchar(240)`, nullable)
   - `isActive` (`boolean`, default `true`)
   - `createdById`, `updatedById`, `createdAt`, `updatedAt`
   - Tabelas pivô opcionais para filtro por painel:
     - `tv_display_departments` (`tvDisplayId`, `departmentId`) — vazio = exibe todos os departamentos
     - `tv_display_locations` (`tvDisplayId`, `locationId`) — vazio = exibe todas as salas

3. **`tv_display_devices`** (Dispositivos pareados)
   - `id` (`uuid`, PK)
   - `tvDisplayId` (`uuid`, FK → `tv_displays.id`, `onDelete: 'cascade'`)
   - `tokenHash` (`varchar(255)`, unique, not null)
   - `label` (`varchar(100)`, nullable)
   - `ipAddress` (`inet`, nullable)
   - `userAgent` (`text`, nullable)
   - `lastSeenAt` (`timestamp with timezone`, nullable)
   - `revokedAt` (`timestamp with timezone`, nullable)
   - `pairedById` (`uuid`, FK → `users.id`, `onDelete: 'set null'`)
   - `createdAt` (`timestamp with timezone`, defaultNow)

4. **`queue_daily_counters`** (Contador diário atômico no fuso `CLINIC_TIMEZONE`)
   - `clinicDate` (`date`, not null)
   - `prefix` (`varchar(10)`, not null — ex.: `'N'`, `'P'`, `'U'`)
   - `lastNumber` (`integer`, not null, default `0`)
   - PK composta `(clinicDate, prefix)`
   - Incremento atômico via `INSERT ... ON CONFLICT (clinic_date, prefix) DO UPDATE SET last_number = queue_daily_counters.last_number + 1 RETURNING last_number`

5. **`queue_tickets`** (Senhas do dia)
   - `id` (`uuid`, PK)
   - `clinicDate` (`date`, not null)
   - `prefix` (`varchar(10)`, not null)
   - `sequenceNumber` (`integer`, not null)
   - `ticketCode` (`varchar(20)`, not null) — ex.: `"N-001"`, `"P-004"`
   - `priority` (`pgEnum`: `'normal' | 'priority' | 'urgent'`, default `'normal'`)
   - `status` (`pgEnum`: `'waiting' | 'called' | 'in_service' | 'completed' | 'no_show' | 'cancelled'`, default `'waiting'`)
   - `appointmentId` (`uuid`, FK → `appointments.id`, `onDelete: 'set null'`, nullable)
   - `patientId` (`uuid`, FK → `patients.id`, `onDelete: 'set null'`, nullable)
   - `patientNameSnapshot` (`varchar(180)`, nullable)
   - `professionalId` (`uuid`, FK → `users.id`, `onDelete: 'set null'`, nullable)
   - `professionalNameSnapshot` (`varchar(200)`, nullable)
   - `departmentId` (`uuid`, FK → `departments.id`, `onDelete: 'set null'`, nullable)
   - `departmentNameSnapshot` (`varchar(100)`, nullable)
   - `locationId` (`uuid`, FK → `service_locations.id`, `onDelete: 'set null'`, nullable)
   - `locationNameSnapshot` (`varchar(100)`, nullable)
   - `callCount` (`integer`, not null, default `0`)
   - `calledAt`, `lastCalledAt`, `inServiceAt`, `finishedAt` (`timestamp with timezone`, nullable)
   - `lastCalledById` (`uuid`, FK → `users.id`, `onDelete: 'set null'`, nullable)
   - `createdById`, `updatedById`, `createdAt`, `updatedAt`
   - Índices:
     - `UNIQUE (clinic_date, prefix, sequence_number)`
     - Índice parcial para garantir no máximo 1 ticket ativo por `appointment_id`
     - `(clinic_date, status, priority, created_at)` para ordenação da fila
     - `(clinic_date, last_called_at DESC)` para histórico da TV

6. **`queue_call_events`** (Histórico de chamadas/rechamadas)
   - `id` (`uuid`, PK)
   - `ticketId` (`uuid`, FK → `queue_tickets.id`, `onDelete: 'cascade'`)
   - `clinicDate` (`date`, not null)
   - `ticketCode` (`varchar(20)`, not null)
   - `locationId` (`uuid`, FK → `service_locations.id`, `onDelete: 'set null'`)
   - `locationName` (`varchar(100)`, not null)
   - `calledById` (`uuid`, FK → `users.id`, `onDelete: 'set null'`)
   - `callNumber` (`integer`, not null)
   - `calledAt` (`timestamp with timezone`, defaultNow)

7. **Preferência de sala do profissional (opcional/recomendado)**
   - Coluna `defaultLocationId` (`uuid`, FK → `service_locations.id`, `onDelete: 'set null'`, nullable) em `users` (ou tabela de preferência), evitando que o profissional precise selecionar sua sala a cada chamada.

---

## 4. Permissões e Auditoria (LGPD)

### 4.1. Permissões (`backend/src/common/constants/permissions.ts`, `backend/src/database/seed.service.ts` e `frontend/src/shared/constants/permissions.ts`)

- `queue:show` — Visualizar filas, senhas do dia e salas de atendimento.
- `queue:manage` — Emitir senhas, alterar prioridade e chamar/rechamar pacientes para salas ou guichês.
- `tv-displays:manage` — Cadastrar salas/guichês, configurar painéis de TV, parear e revogar dispositivos.
- *Regra assistencial:* profissionais com `appointments:update` podem chamar/rechamar pacientes dos próprios agendamentos em `waiting_room`, mesmo sem `queue:manage` global.

### 4.2. Ações de Auditoria (`backend/src/modules/audit-logs/types/audit-logs.types.ts`)

- `service_location.created` / `service_location.updated` / `service_location.deleted`
- `tv_display.created` / `tv_display.updated` / `tv_display.deleted`
- `tv_display.device_paired` / `tv_display.device_revoked`
- `queue_ticket.created` / `queue_ticket.called` / `queue_ticket.recalled` / `queue_ticket.status_changed`

---

## 5. Contrato de API (Backend)

Novo módulo em `backend/src/modules/queue-panel/` montado em `backend/src/routes.ts`.

### 5.1. Rotas Autenticadas (Dashboard / Operação)

| Método | Rota | Permissão | Descrição |
|---|---|---|---|
| `GET` | `/api/service-locations` | `queue:show` ou `appointments:show` | Lista salas/guichês (filtro `onlyActive`) |
| `POST` | `/api/service-locations` | `tv-displays:manage` | Cria sala/guichê |
| `PATCH` | `/api/service-locations/:id` | `tv-displays:manage` | Atualiza sala/guichê |
| `DELETE` | `/api/service-locations/:id` | `tv-displays:manage` | Desativa ou remove sala/guichê |
| `GET` | `/api/tv-displays` | `tv-displays:manage` | Lista painéis de TV cadastrados |
| `POST` | `/api/tv-displays` | `tv-displays:manage` | Cria painel de TV |
| `PATCH` | `/api/tv-displays/:id` | `tv-displays:manage` | Atualiza configurações/filtros (emite `panel.config_changed`) |
| `DELETE` | `/api/tv-displays/:id` | `tv-displays:manage` | Remove painel e revoga dispositivos |
| `POST` | `/api/tv-displays/:id/pair` | `tv-displays:manage` | Aprova código curto de pareamento exibido na TV |
| `GET` | `/api/tv-displays/:id/devices` | `tv-displays:manage` | Lista dispositivos pareados e `lastSeenAt` |
| `DELETE` | `/api/tv-displays/:id/devices/:deviceId` | `tv-displays:manage` | Revoga dispositivo (emite `panel.revoked`) |
| `GET` | `/api/queue/tickets` | `queue:show` | Lista senhas do dia (filtros: `status`, `departmentId`, `professionalId`) |
| `POST` | `/api/queue/tickets` | `queue:manage` | Emite senha avulsa ou vinculada a agendamento |
| `POST` | `/api/queue/tickets/:id/call` | `queue:manage` ou dono do agendamento | Chama/rechama senha informando `{ locationId }` |
| `PATCH` | `/api/queue/tickets/:id/status` | `queue:manage` ou dono do agendamento | Atualiza status (`in_service`, `completed`, `no_show`, `cancelled`) ou prioridade |

### 5.2. Rotas do Dispositivo da TV (Kiosk — sem `authMiddleware` de usuário)

| Método | Rota | Autenticação | Descrição |
|---|---|---|---|
| `POST` | `/api/tv-panel/pairing/request` | Pública (rate-limited por IP) | Gera `pairingId` + `pairingCode` (TTL 10 min) |
| `GET` | `/api/tv-panel/pairing/:pairingId/status` | Pública (rate-limited por IP) | Verifica aprovação; ao aprovar, grava cookie `httpOnly` `tvDeviceToken` |
| `GET` | `/api/tv-panel/snapshot` | Cookie `tvDeviceToken` | Retorna config do painel, chamada atual, últimas chamadas, fila opcional e `serverTime` |
| `GET` | `/api/tv-panel/stream` | Cookie `tvDeviceToken` | Stream SSE com eventos `panel.called`, `panel.updated`, `panel.config_changed`, `panel.revoked` |

---

## 6. Interface no Frontend

Nova feature em `frontend/src/features/queue-panel/` + integração em `frontend/src/features/appointments/`.

### 6.1. Área Operacional (`/app/painel-tv` + Agenda + Fila de Espera)

- **Navegação (`dashboardNav.ts` / `AppRoutes.tsx` / `routeMeta.ts`):**
  - Item **"Painel TV"** no menu lateral (visível conforme `queue:show`, `queue:manage` ou `tv-displays:manage`).
  - Página com abas:
    1. **Senhas do Dia**: emissão rápida de senha (Normal / Preferencial / Urgente), fila ativa, histórico e botão de chamar/rechamar.
    2. **Salas e Guichês**: CRUD de consultórios/guichês e ordenação.
    3. **Painéis de TV**: CRUD de painéis, escolha do modo LGPD, filtros por departamento/sala, modal **"Parear nova TV"** (input do código de 6 dígitos), gestão de dispositivos conectados e revogação.
- **Integração com `WaitingQueueWidget.tsx` e `SchedulePage.tsx`:**
  - Exibir badge da senha (`N-004` / `P-001`) junto ao paciente na fila de espera.
  - No check-in para `waiting_room`, permitir indicar prioridade (Normal padrão / Preferencial) e exibir a senha gerada (com ação opcional de impressão térmica/navegador).
  - Seletor rápido da **sala atual do profissional** (persistido automaticamente) + botão **"Chamar na TV"** / **"Rechamar"** ao lado de **"Iniciar"**.

### 6.2. Tela Pública da TV (`/painel`)

- **Rota isolada** em `AppRoutes.tsx` (sem `ProtectedRoute` e sem `DashboardLayout`).
- **Estado não pareado:** exibe código de pareamento em fonte grande + QR Code (`qrcode.react`) + instruções curtas para o administrador.
- **Estado pareado (layout widescreen 16:9 para 1080p/4K):**
  - **Coluna principal (~65%):** senha chamada em tipografia gigante (`tabular-nums`), badge de prioridade, nome/iniciais conforme modo LGPD, **Sala / Guichê em destaque máximo**, profissional (se habilitado) e indicador de *"Rechamada"* quando `callCount > 1`.
  - **Coluna lateral (~35%):** últimas 4–6 senhas chamadas (senha, sala e horário).
  - **Barra superior/rodapé:** identificação da clínica, relógio sincronizado com `CLINIC_TIMEZONE`, fila de próximos (opcional), mensagem de rodapé configurável e badge discreto de conexão (`Online` / `Reconectando...`).
- **Áudio, Animações e Operação 24/7:**
  - Alerta sonoro (*ding-dong*) sintetizado via **Web Audio API** (zero arquivos externos).
  - Leitura por voz opcional via **`window.speechSynthesis`** (`pt-BR`), com **fila de anúncios** no cliente para evitar sobreposição quando duas salas chamam simultaneamente.
  - Botão inicial **"Ativar som e tela cheia"** (exigência de autoplay dos navegadores) + **Fullscreen API** + **Screen Wake Lock API** (evita descanso de tela).
  - Animação de destaque com `motion` respeitando `prefers-reduced-motion`.
  - Virada automática de dia (reset visual à meia-noite no fuso da clínica) e ressincronização automática após reconexão SSE.

---

## 7. Fases de Entrega

| Fase | Escopo | Entregáveis Principais |
|---|---|---|
| **Fase 1** | Fundação e Banco (Backend) | `queue.schema.ts`, migration Drizzle, permissões, audit actions, seed, CRUD de `service_locations` e `tv_displays` |
| **Fase 2** | Motor de Filas e Agenda (Backend) | `queue_daily_counters`, geração automática no check-in (`waiting_room`), endpoints de chamar/rechamar/status, sincronização com `AppointmentsService.updateStatus` |
| **Fase 3** | Pareamento Kiosk e SSE/Redis (Backend) | Fluxo de pareamento, cookie `tvDeviceToken`, middleware de dispositivo, broker SSE + Redis Pub/Sub (fail-open), heartbeat e shutdown gracioso em `server.ts` |
| **Fase 4** | Operação no Dashboard (Frontend) | Feature `queue-panel` (gestão de senhas, salas e painéis) + integração no `WaitingQueueWidget` e `SchedulePage` |
| **Fase 5** | Tela da TV `/painel` (Frontend) | Tela de pareamento (código + QR), layout widescreen, `EventSource` resiliente, fila de áudio/TTS, Fullscreen e Wake Lock |
| **Fase 6** | Validação Ponta a Ponta | Testes manuais multi-aba (recepção + profissional + TV): check-in, chamada/rechamada, simultaneidade, queda/reconexão de rede, modos LGPD e revogação de dispositivo |

---

## 8. Decisões em Aberto Antes de Iniciar

1. **Escopo da primeira entrega:** incluir senhas avulsas de recepção/triagem desde o início ou focar primeiro apenas em agendamentos (mantendo o schema já preparado para avulsas)?
2. **Padrão de privacidade LGPD:** definir `ticket_only` (somente senha) ou `first_name_initial` (primeiro nome + inicial) como padrão ao criar um novo painel?
3. **Áudio na TV:** entregar campainha + voz falada (TTS `pt-BR`) já na v1 ou somente campainha inicialmente?
4. **Impressão de comprovante:** incluir layout de impressão rápida de senha (térmica 80mm / diálogo de impressão) no check-in?
