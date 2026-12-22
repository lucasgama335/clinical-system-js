# Planejamento — FollowUp Odontológico

## 1. Objetivo

Criar um quadro kanban para acompanhar o fluxo dos procedimentos odontológicos (serviços odontológicos do catálogo clínico) por paciente, desde a preparação até a realização, com:

- cadastro de um novo serviço (paciente, profissional, serviço odontológico, descrição);
- acompanhamento pelas 5 etapas: **Pré-laboratório → Envio → Laboratório → Agenda → Realizado**;
- movimentação entre etapas arrastando e soltando os cards;
- filtros por **nome do paciente**, **tratamento** e **laboratório**;
- painel de edição completo do serviço, com rótulo, múltiplos dentes e regiões, cor, laboratório, instruções, anotações e histórico de operações;
- integração com **Agendamento** (botão na etapa Agenda que abre o modal de agendamento na própria página) e com o **Financeiro** (aba na etapa Realizado para criar/abrir o registro financeiro);
- gestão de **rótulos e laboratórios** dentro da página (criar, editar e excluir).

---

## 2. Escopo funcional (MVP)

### 2.1 Quadro (Kanban)

- Colunas fixas, nesta ordem:
  1. **Pré-laboratório** (`pre_lab`)
  2. **Envio** (`sent`)
  3. **Laboratório** (`lab`)
  4. **Agenda** (`scheduled`)
  5. **Realizado** (`done`)
- Não haverá etapa de cancelamento/arquivamento no MVP — somente as 5 etapas.
- Cada coluna exibe título, contador e os cards filtrados.
- Card mostra, de forma enxuta:
  - nome do paciente;
  - nome do serviço/tratamento;
  - profissional responsável;
  - rótulo (bolinha + nome, quando houver);
  - laboratório responsável (quando houver);
  - resumo de dentes/regiões (quando houver);
  - faixa/barra lateral na cor definida no serviço (quando houver);
  - indicador discreto de consulta agendada / registro financeiro criado (quando houver);
  - data da última atualização.
- **Arrastar e soltar** entre colunas atualiza a etapa imediatamente (atualização otimista com rollback em erro).
- Pode voltar para qualquer etapa (ex.: Realizado → Pré-laboratório), sempre registrando no histórico quem moveu, de qual etapa para qual e quando.
- Sem ordenação manual dentro da coluna no MVP: ordem por `updated_at DESC`.
- Alternativa de acessibilidade/toque: seletor de etapa dentro do painel de edição (o arrastar continua sendo a interação principal no quadro).

### 2.2 Filtros

Barra de filtros no topo do quadro, aplicados no servidor:

- **Paciente**: busca textual pelo nome do paciente.
- **Tratamento**: busca textual pelo nome do serviço e/ou descrição do serviço.
- **Laboratório**: busca textual pelo nome do laboratório.
- Debounce de ~300ms, botão "Limpar filtros", contadores por coluna refletindo o resultado filtrado.
- Filtros combináveis (AND entre campos).

### 2.3 Criar novo serviço

Botão **Novo serviço** abre modal com:

- **Paciente** (obrigatório): busca assíncrona reutilizando o padrão de busca de pacientes já existente.
- **Profissional** (obrigatório): select com profissionais ativos.
- **Serviço** (obrigatório): select pesquisável com **serviços odontológicos ativos** do catálogo clínico.
  - Classificação adotada: serviços com tipo de serviço **Odontologia** no catálogo clínico (`clinical_services.service_type`). O `GET /options` retorna apenas serviços ativos do tipo `odontologia` e o backend valida essa regra ao criar/alterar o serviço do card.
  - Se não houver serviço odontológico ativo, exibir orientação para classificar os serviços com o tipo Odontologia no catálogo clínico.
- **Descrição do serviço** (obrigatório): textarea.
- Ao salvar: o card é criado em **Pré-laboratório**, o histórico registra a criação e o painel de edição do novo card é aberto em seguida para o usuário complementar rótulo, dentes, regiões, laboratório etc.

### 2.4 Painel de edição (drawer lateral)

Abre ao clicar em um card. No mobile ocupa a tela inteira; no desktop é um drawer à direita. Conteúdo organizado em abas/seções para não poluir:

#### Cabeçalho
- Nome do paciente, serviço e etapa atual (badge).
- Seletor de etapa (fallback de arrastar) e botão fechar.

#### Aba "Serviço"
- Dados principais editáveis: paciente, profissional, serviço (odontológico), descrição.
- **Rótulo**:
  - select com rótulos cadastrados;
  - opção **Criar novo rótulo**: nome + cor com seletor de cor (`<input type="color">`) + preview;
  - após criar, o novo rótulo já fica selecionado no card.
- **Dentes / Regiões**:
  - seletor compacto de dentes no padrão FDI, com dentição permanente e decídua, permitindo **vários dentes** (ex.: 16, 17); chips dos selecionados;
  - seleção de **várias regiões** (Arcada superior, Arcada inferior, Hemiarcada direita, Hemiarcada esquerda, Região anterior, Região posterior, Boca toda) com múltipla seleção + opção "Outra" para adicionar regiões personalizadas (também em múltipla seleção);
  - resumo exibido no card (ex.: "Dentes 16, 17 · Arcada superior").
- **Cor**: input de texto (ex.: `#F59E0B`) com validação de hexadecimal e preview da cor; opcional (vazio = sem cor).
- **Laboratório responsável**:
  - select com laboratórios cadastrados;
  - opção **Cadastrar laboratório**: nome + WhatsApp (máscara/validação brasileira);
  - após criar, o laboratório já fica selecionado;
  - opcional: link "Abrir WhatsApp do laboratório" usando `wa.me`.
- **Instruções para o laboratório**: textarea.
- Botão **Salvar alterações** para os campos de detalhes.

#### Etapa "Agenda" — agendamento na própria página
- Quando o card está em **Agenda**, o cabeçalho/aba Serviço exibe a seção **Agendamento**:
  - se ainda não há consulta vinculada: botão **Agendar consulta**, que abre o modal/drawer de agendamento existente já preenchido com paciente, profissional, serviço (como serviço planejado) e tipo sugerido "Procedimento";
  - o modal reutiliza o fluxo atual de criação de agendamento (conflitos, duração, observações, serviços planejados), sem sair da página de FollowUp;
  - ao salvar, o `appointmentId` é vinculado ao card e registrado no histórico ("Consulta agendada");
  - se já houver consulta vinculada: exibir resumo (data/hora, profissional, situação) e ações para abrir o modal em edição/ver na agenda (respeitando permissões de Agenda);
  - botão disponível somente com `dental-followups:manage` **e** `appointments:create` (ou permissão equivalente de edição para consulta já vinculada).

#### Etapa "Realizado" — aba "Financeiro"
- Quando o card está em **Realizado**, o painel exibe a aba **Financeiro**:
  - se ainda não há lançamento vinculado: botão **Criar registro financeiro**, que abre o modal financeiro existente (`FinancialCheckoutModal`) já com paciente, profissional, item do serviço do card (preço/condições do catálogo) e demais campos padrão; o usuário completa pagamentos/valores e salva sem sair da página;
  - ao salvar, o `financialOrderId` é vinculado ao card e registrado no histórico ("Registro financeiro criado");
  - se já houver lançamento vinculado: exibir resumo (status, total, pago) e botão para abrir a comanda financeira existente (edição/pagamentos conforme permissões financeiras atuais);
  - a aba/ações só aparecem/ficam habilitadas conforme `dental-followups:manage` **e** as permissões financeiras existentes (`financial:create`, `financial:update`, `financial:show`, `financial:show-all`), que continuam sendo validadas pela API financeira.
  - Em etapas anteriores, a aba Financeiro não é exibida (pode aparecer desabilitada com aviso "Disponível ao mover para Realizado", se preferir orientar o usuário).

#### Aba "Anotações"
- Campo para escrever nova anotação + botão **Adicionar anotação**.
- Histórico de anotações em ordem mais recente primeiro, exibindo autor, data/hora e texto completo.
- Anotações são append-only (cada envio cria um novo item).

#### Aba "Histórico"
- Linha do tempo das operações do serviço, mais recente primeiro:
  - criação do serviço;
  - mudança de etapa: "Alterado de Realizado para Pré-laboratório" (com badges das etapas, autor e data/hora);
  - edição de detalhes: resumo das alterações feitas (ex.: "Laboratório: Lab A → Lab B", "Dentes: 16 → 16, 17", "Regiões atualizadas", "Instruções do laboratório atualizadas");
  - consulta agendada (vinculação de agendamento);
  - registro financeiro criado (vinculação de comanda);
  - remoção de rótulo/laboratório excluído do catálogo (quando o card for afetado).

### 2.5 Gestão de rótulos e laboratórios na página

Na página do FollowUp, botão **Rótulos e laboratórios** abre um modal de gestão com duas abas/seções:

- **Rótulos**: lista com preview de cor, nome, editar (nome/cor com seletor de cor) e excluir; criar novo.
- **Laboratórios**: lista com nome, WhatsApp (mascarado) e link `wa.me`, editar (nome/WhatsApp) e excluir; criar novo.
- Exclusão com confirmação informando quantos serviços usam o item. Ao excluir:
  - rótulo: `label_id` dos cards afetados fica `null`; histórico dos cards afetados registra a remoção;
  - laboratório: `laboratory_id` e `laboratory_name` dos cards afetados ficam `null`; histórico dos cards afetados registra a remoção;
  - a operação é transacional e auditada.
- Edição de laboratório atualiza o snapshot `laboratory_name` nos cards vinculados.
- Criação inline dentro do painel do card continua disponível e compartilha os mesmos endpoints.

---

## 3. Fora do escopo inicial

- Anexos de fotos, radiografias ou arquivos.
- Prazos/SLA, alertas de atraso ou notificações automáticas.
- Envio automático de mensagens/instruções ao laboratório pelo WhatsApp (cadastro do WhatsApp e link `wa.me` são incluídos).
- Etapa de cancelamento/arquivamento ou exclusão de cards.
- Relatórios/métricas específicas de follow-up.
- Criação automática de agendamento/lançamento financeiro ao mover a etapa (as ações são iniciadas manualmente pelos botões/abas descritos; agendamento e financeiro só são vinculados após o usuário salvar o modal correspondente).

---

## 4. Modelo de dados

Novo arquivo `backend/src/database/schemas/dental-followups.schema.ts`, exportado em `schema.ts`. Migration via Drizzle Kit (`0041_add_dental_followups.sql`).

### 4.1 Enums

- `dental_followup_stage`: `pre_lab`, `sent`, `lab`, `scheduled`, `done`.
- `dental_followup_history_action`: `created`, `stage_changed`, `details_updated`, `appointment_linked`, `financial_order_linked`.

### 4.2 `dental_laboratories`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `name` | varchar(120) | obrigatório; único por `lower(name)` |
| `whatsapp_phone` | varchar(20) | obrigatório; dígitos brasileiros com DDD (10 ou 11) |
| `is_active` | boolean | default `true` |
| `created_by_id` / `updated_by_id` | uuid | FK users `set null` |
| `created_at` / `updated_at` | timestamptz | padrão do sistema |

Índice único em `lower(name)` e índice de busca textual (`trgm`) em `name`.

### 4.3 `dental_labels`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `name` | varchar(60) | obrigatório; único por `lower(name)` |
| `color` | varchar(7) | obrigatório; hexadecimal `#RRGGBB` |
| `is_active` | boolean | default `true` |
| `created_by_id` / `updated_by_id` | uuid | FK users `set null` |
| `created_at` / `updated_at` | timestamptz | padrão do sistema |

Índice único em `lower(name)`.

### 4.4 `dental_followups`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `patient_id` | uuid | FK patients `set null` |
| `patient_name` | varchar(180) | snapshot obrigatório |
| `professional_id` | uuid | FK users `set null` |
| `professional_name` | varchar(180) | snapshot obrigatório |
| `service_id` | uuid | FK `clinical_services` `set null` |
| `service_name` | varchar(180) | snapshot obrigatório |
| `description` | text | obrigatório |
| `stage` | enum | default `pre_lab` |
| `label_id` | uuid | FK `dental_labels` `set null`, opcional |
| `tooth_codes` | jsonb `string[]` | default `[]`; códigos FDI válidos (múltiplos) |
| `regions` | jsonb `string[]` | default `[]`; regiões selecionadas/personalizadas (múltiplas) |
| `color` | varchar(7) | opcional; hexadecimal `#RRGGBB` |
| `laboratory_id` | uuid | FK `dental_laboratories` `set null`, opcional |
| `laboratory_name` | varchar(120) | snapshot opcional |
| `lab_instructions` | text | opcional |
| `appointment_id` | uuid | FK `appointments` `set null`, opcional; consulta criada/vinculada na etapa Agenda |
| `financial_order_id` | uuid | FK `financial_orders` `set null`, opcional; comanda criada/vinculada na etapa Realizado |
| `created_by_id` / `updated_by_id` | uuid | FK users `set null` |
| `created_at` / `updated_at` | timestamptz | padrão do sistema |

Índices:
- `stage` e `updated_at` para o quadro;
- `patient_id`, `service_id`, `laboratory_id`, `label_id`, `appointment_id`, `financial_order_id`;
- índices `trgm` em `patient_name`, `service_name`, `laboratory_name` (fallback de filtro quando o cadastro original for removido).

Observações:
- Seguir o padrão de `appointments`: snapshots de nomes preservam o histórico se paciente/profissional/serviço/laboratório forem removidos ou renomeados.
- Nas consultas, exibir/filtrar preferencialmente o nome atual via join (`COALESCE(atual, snapshot)`) e usar o snapshot como fallback.
- Ao trocar paciente/profissional/serviço/laboratório no PATCH, atualizar o respectivo snapshot.
- Serviços elegíveis: ativos e com tipo de serviço `odontologia`.

### 4.5 `dental_followup_notes`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `followup_id` | uuid | FK `dental_followups` `onDelete: cascade` |
| `author_id` | uuid | FK users `set null` |
| `author_name` | varchar(180) | snapshot obrigatório |
| `content` | text | obrigatório |
| `created_at` | timestamptz | default now |

Índice em `(followup_id, created_at)`.

### 4.6 `dental_followup_history`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `followup_id` | uuid | FK `dental_followups` `onDelete: cascade` |
| `actor_id` | uuid | FK users `set null` |
| `actor_name` | varchar(180) | snapshot obrigatório |
| `action` | enum | `created`, `stage_changed`, `details_updated`, `appointment_linked`, `financial_order_linked` |
| `from_stage` | enum | nullable; usado em `stage_changed` |
| `to_stage` | enum | nullable; usado em `stage_changed` |
| `metadata` | jsonb | ex.: `{ changes: [{ field, label, from, to }] }` |
| `created_at` | timestamptz | default now |

Índice em `(followup_id, created_at)`.

Registro das operações:
- criar card → `created` com etapa inicial `pre_lab`;
- mudar etapa (arrastando ou pelo seletor) → `stage_changed` com `from_stage` e `to_stage`;
- salvar detalhes → um único `details_updated` com a lista de campos realmente alterados e valores antigo/novo legíveis (incluindo rótulo/laboratório/regiões/dentes/instruções);
- vincular agendamento → `appointment_linked` com dados da consulta no metadata;
- vincular comanda financeira → `financial_order_linked` com dados da comanda no metadata;
- exclusão de rótulo/laboratório → `details_updated` nos cards afetados registrando a remoção;
- anotações não geram linha no histórico de operações (ficam no histórico de anotações);
- toda operação também grava auditoria global (`audit_logs`) com ação específica.

---

## 5. Permissões e navegação

### 5.1 Novas permissões

Adicionar em `backend/src/common/constants/permissions.ts`, `seed.service.ts` (`REQUIRED_PERMISSIONS`) e `frontend/src/shared/constants/permissions.ts`:

- `dental-followups:show` — visualizar quadro, filtros, cards, anotações e histórico.
- `dental-followups:manage` — criar/editar cards, mover etapas, adicionar anotações, cadastrar/editar/excluir rótulos e laboratórios, vincular agendamento/comanda.

Regras:
- GETs: `show` **ou** `manage`.
- Mutações do FollowUp: `manage`.
- Ações de **Agendamento** e **Financeiro** usam os endpoints existentes e continuam exigindo as permissões atuais:
  - agendamento: `appointments:create` (e regras de acesso/agenda do profissional) / `appointments:update` para editar consulta vinculada;
  - financeiro: `financial:create` para criar, `financial:update`/`financial:show`/`financial:show-all` conforme a ação (o próprio modal financeiro já aplica essas regras).
- A página só exibe botões/abas de agendamento/financeiro quando o usuário possui `dental-followups:manage` e a permissão correspondente.
- Sem escopo por profissional no MVP: o quadro é da clínica.
- Após implementar, rodar `npm run db:seed` para inserir as permissões no banco; conceder aos perfis desejados em Controle de acesso.

### 5.2 Rota e menu

- Rota: `APP_ROUTES.dentalFollowUp = `${APP_ROUTE_ROOT}/followup-odontologico``.
- Rota lazy em `AppRoutes.tsx`, protegida por `PermissionRoute` com `mode="any"` (`show`, `manage`).
- Item no menu lateral (grupo geral): **FollowUp Odontológico**, com ícone odontológico/quadro (ex.: `ClipboardList` ou `Stethoscope`), visível por `permissionsAny`.
- Breadcrumb: `FollowUp Odontológico`; título da página no padrão atual.

---

## 6. Contrato da API (backend é dono do contrato)

Base: `/api/dental-followups` — todas as rotas autenticadas, com `authMiddleware`, verificação de e-mail/consentimentos e limiters por usuário (`readUser`/`writeUser`, padrão dos módulos existentes).

### 6.1 `GET /api/dental-followups`

Query (Zod):
- `patient?: string` (máx. 120)
- `treatment?: string` (máx. 120)
- `laboratory?: string` (máx. 120)

Resposta `200`:
```json
{
  "cases": [
    {
      "id": "uuid",
      "patientId": "uuid | null",
      "patientName": "string",
      "professionalId": "uuid | null",
      "professionalName": "string",
      "serviceId": "uuid | null",
      "serviceName": "string",
      "description": "string",
      "stage": "pre_lab | sent | lab | scheduled | done",
      "label": { "id": "uuid", "name": "string", "color": "#RRGGBB" },
      "toothCodes": ["16", "17"],
      "regions": ["Arcada superior", "Região anterior"],
      "color": "#RRGGBB | null",
      "laboratory": { "id": "uuid", "name": "string", "whatsappPhone": "string" },
      "hasAppointment": true,
      "hasFinancialOrder": false,
      "createdAt": "ISO",
      "updatedAt": "ISO"
    }
  ]
}
```
`label` e `laboratory` podem ser `null`. Lista ordenada por `updatedAt DESC`; o frontend agrupa por `stage`.

### 6.2 `GET /api/dental-followups/options`

Resposta `200`:
```json
{
  "professionals": [{ "id": "uuid", "name": "string" }],
  "services": [{
    "id": "uuid",
    "name": "string",
    "category": "consultation|exam|procedure|session",
    "cashPriceCents": 0,
    "installmentPriceCents": 0,
    "defaultMaterialCostCents": 0,
    "defaultDurationMinutes": 60
  }],
  "laboratories": [{ "id": "uuid", "name": "string", "whatsappPhone": "string", "usageCount": 0 }],
  "labels": [{ "id": "uuid", "name": "string", "color": "#RRGGBB", "usageCount": 0 }]
}
```
- `professionals`: usuários ativos.
- `services`: somente serviços ativos com tipo de serviço Odontologia; preços permitem pré-preencher agendamento e comanda financeira.
- `laboratories`/`labels`: itens ativos com contagem de cards vinculados (para o modal de gestão).

### 6.3 `POST /api/dental-followups`

Request:
```json
{
  "patientId": "uuid",
  "professionalId": "uuid",
  "serviceId": "uuid",
  "description": "string (2..5000)"
}
```
- Valida existência de paciente, profissional e serviço; profissional/serviço precisam estar ativos e o serviço classificado com o tipo Odontologia.
- Cria com etapa `pre_lab`, snapshots dos nomes e histórico `created`.
- Resposta `201 { "case": DentalFollowUpDetail }`.

### 6.4 `GET /api/dental-followups/:id`

Resposta `200`:
```json
{
  "case": {
    "...campos do resumo...",
    "labInstructions": "string | null",
    "appointment": {
      "id": "uuid",
      "date": "YYYY-MM-DD",
      "startTime": "HH:mm",
      "endTime": "HH:mm",
      "status": "string",
      "professionalName": "string"
    },
    "financialOrder": {
      "id": "uuid",
      "status": "pending|partial|paid|cancelled",
      "totalCents": 0,
      "totalPaidCents": 0
    },
    "notes": [{ "id": "uuid", "authorId": "uuid | null", "authorName": "string", "content": "string", "createdAt": "ISO" }],
    "history": [{
      "id": "uuid",
      "actorId": "uuid | null",
      "actorName": "string",
      "action": "created | stage_changed | details_updated | appointment_linked | financial_order_linked",
      "fromStage": "pre_lab | ... | null",
      "toStage": "pre_lab | ... | null",
      "metadata": { "changes": [] },
      "createdAt": "ISO"
    }]
  }
}
```
- `appointment`/`financialOrder` são `null` quando não vinculados; dados mínimos respeitando as permissões (se o usuário não tiver permissão financeira/agenda, retornar apenas `id`/`null` ou omitir e a UI orienta; detalhes completos são obtidos pelos endpoints próprios desses módulos).
- `notes` e `history` em ordem mais recente primeiro. Erros: `404` quando não existe.

### 6.5 `PATCH /api/dental-followups/:id`

Request (todos opcionais, ao menos um):
```json
{
  "patientId": "uuid",
  "professionalId": "uuid",
  "serviceId": "uuid",
  "description": "string (2..5000)",
  "labelId": "uuid | null",
  "toothCodes": ["16", "17"],
  "regions": ["Arcada superior", "Região anterior"],
  "color": "#RRGGBB | null",
  "laboratoryId": "uuid | null",
  "labInstructions": "string | null (máx. 5000)",
  "expectedUpdatedAt": "ISO (opcional)"
}
```
- Valida referências e campos; `labelId`/`laboratoryId` devem estar ativos ao serem definidos; `serviceId` deve ser serviço odontológico ativo.
- `toothCodes`: array único de códigos FDI válidos (máx. 52).
- `regions`: array único de strings (trim, 1..120 chars, máx. 20).
- `expectedUpdatedAt`: se informado e diferente de `updated_at`, responder `409` ("Este serviço foi alterado por outro usuário. Atualize o quadro antes de salvar.").
- Atualiza snapshots quando paciente/profissional/serviço/laboratório mudarem.
- Se nada mudou, responde `200` sem criar histórico.
- Registra `details_updated` com mudanças legíveis e auditoria.
- Resposta `200 { "case": DentalFollowUpDetail }`.

### 6.6 `PATCH /api/dental-followups/:id/stage`

Request:
```json
{
  "stage": "pre_lab | sent | lab | scheduled | done",
  "expectedUpdatedAt": "ISO (opcional)"
}
```
- Move livremente entre as 5 etapas.
- Se a etapa for igual à atual, responde `200` sem criar histórico.
- Caso contrário, atualiza `stage`/`updated_at`, registra `stage_changed` (`fromStage`/`toStage`) e auditoria.
- `409` em conflito de `expectedUpdatedAt`; resposta `200 { "case": DentalFollowUpSummary }`.

### 6.7 `PATCH /api/dental-followups/:id/links`

Request:
```json
{
  "appointmentId": "uuid | null",
  "financialOrderId": "uuid | null"
}
```
- Vincula/desvincula consulta criada pela própria página e/ou comanda financeira criada pela aba Financeiro.
- Valida existência da consulta/comanda e vínculo com o mesmo paciente do card.
- Ao vincular: registra `appointment_linked` ou `financial_order_linked` com resumo no metadata e auditoria; ao desvincular (null) registra `details_updated`.
- Resposta `200 { "case": DentalFollowUpDetail }`.

### 6.8 `POST /api/dental-followups/:id/notes`

Request:
```json
{ "content": "string (1..5000)" }
```
- Cria anotação com autor atual (nome snapshot), resposta `201 { "note": {...} }`; registra auditoria.
- Não altera `updated_at` do follow-up para evitar conflitos desnecessários de edição.

### 6.9 Rótulos

- `POST /api/dental-followups/labels` — `{ name: "2..60", color: "#RRGGBB" }` → `201 { "label": { "id", "name", "color" } }`; nome único (409 se duplicado).
- `PATCH /api/dental-followups/labels/:id` — `{ name?, color? }` → `200 { "label": ... }`; nome único.
- `DELETE /api/dental-followups/labels/:id` — em transação: remove o vínculo (`label_id = null`) dos cards que usam o rótulo, registra `details_updated` nesses cards e exclui o rótulo; resposta `204`; auditoria. Erros `404`.

### 6.10 Laboratórios

- `POST /api/dental-followups/laboratories` — `{ name: "2..120", whatsappPhone: "string" }` → `201 { "laboratory": { "id", "name", "whatsappPhone" } }`; nome único (409); WhatsApp brasileiro válido (10/11 dígitos com DDD, aceitar entrada mascarada e armazenar normalizado).
- `PATCH /api/dental-followups/laboratories/:id` — `{ name?, whatsappPhone? }` → `200 { "laboratory": ... }`; nome único; ao renomear, atualizar snapshot `laboratory_name` nos cards vinculados.
- `DELETE /api/dental-followups/laboratories/:id` — em transação: limpa `laboratory_id` e `laboratory_name` dos cards vinculados, registra `details_updated` nesses cards e exclui o laboratório; resposta `204`; auditoria. Erros `404`.

### 6.11 Erros

Padrão global da API (`AppError`):
- `400` validação de campos/regra de negócio;
- `401` não autenticado;
- `403` sem permissão;
- `404` card/rótulo/laboratório não encontrado ou referência inválida;
- `409` nome duplicado de rótulo/laboratório ou conflito de `expectedUpdatedAt`.

---

## 7. Regras de negócio e validações

- **Serviços odontológicos**: somente serviços ativos com tipo de serviço Odontologia podem ser escolhidos ao criar/editar o card. Cards antigos cujo serviço seja desativado ou tenha o tipo alterado continuam visíveis com o snapshot e continuam editáveis nos demais campos.
- **Etapas**: somente as 5 etapas; qualquer transição é permitida, inclusive voltar etapas; toda mudança gera histórico.
- **Dentes**: lista única de códigos FDI válidos — permanentes (`11–18, 21–28, 31–38, 41–48`) e decíduos (`51–55, 61–65, 71–75, 81–85`). Reutilizar constantes do odontograma (`PERMANENT_QUADRANTS` / `DECIDUOUS_QUADRANTS` e `getToothAnatomicalName`) no frontend e validar no backend.
- **Regiões**: múltiplas por card; sugestões predefinidas + regiões personalizadas; array único, trim, máx. 20 itens de até 120 caracteres. Pode coexistir com dentes.
- **Cor do serviço**: texto hexadecimal `#RGB`/`#RRGGBB` (normalizar para `#RRGGBB` maiúsculo) ou vazio (`null`). Input de texto no painel com preview; cor do rótulo usa seletor de cor e também é validada como hexadecimal.
- **Laboratório**: cadastro reutilizável entre serviços; WhatsApp obrigatório, validado e normalizado; nome único.
- **Rótulo**: cadastro reutilizável; nome único; cor obrigatória; criado inline no painel e selecionado automaticamente.
- **Agendamento**: criado pelo modal existente usando as APIs/permissões de Agenda; vinculado ao card via `PATCH /:id/links`. Não cria agendamento automaticamente ao arrastar para Agenda.
- **Financeiro**: comanda criada pelo modal existente (`POST /api/financial/orders` com `appointmentId: null`, paciente do card, item do serviço/profissional do card) e vinculada via `PATCH /:id/links`. Não cria lançamento automaticamente ao mover para Realizado.
- **Histórico**: legível e imutável; nunca apagar entradas.
- **Exclusão de paciente/profissional/serviço/laboratório**: FKs com `set null` + snapshots preservam o card e o histórico. Exclusão de rótulo/laboratório pelo catálogo limpa os vínculos e registra nos cards afetados.
- **Concorrência**: edições e movimentações enviam `expectedUpdatedAt` para evitar sobrescrita silenciosa entre usuários.
- **Auditoria**: registrar criação, edição, mudança de etapa, anotação, criação/edição/exclusão de rótulo e laboratório, vínculo de consulta e vínculo de comanda em `audit_logs`.

---

## 8. Arquitetura de implementação

### 8.1 Backend

Novo módulo `backend/src/modules/dental-followups/` seguindo o padrão dos módulos atuais:

```
dental-followups/
├── dental-followups.routes.ts
├── dental-followups.controller.ts
├── dental-followups.composition.ts
├── dental-followups.limiters.ts
├── dental-followups.schemas.ts
├── dental-followups.types.ts
├── dental-followups.service.ts
├── domain/
│   ├── dental-followups.constants.ts   # etapas, regiões, validação FDI/hex
│   └── dental-followups.helpers.ts     # diffs e descrições de histórico
├── repositories/
│   ├── dental-followups.repository.ts
│   ├── dental-labels.repository.ts
│   └── dental-laboratories.repository.ts
└── tests/ (somente se solicitado)
```

- Schema em `backend/src/database/schemas/dental-followups.schema.ts`, exportado em `schema.ts`.
- Repositórios instanciados em `backend/src/database/repositories.ts`.
- Rotas montadas em `backend/src/routes.ts`:
  `routes.use('/dental-followups', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, dentalFollowupsRoutes)`.
- `audit-logs.types.ts`: novas ações `DENTAL_FOLLOWUP_*`, `DENTAL_LABEL_CREATED/UPDATED/DELETED`, `DENTAL_LABORATORY_CREATED/UPDATED/DELETED`.
- Migration `0041_add_dental_followups.sql` gerada com `drizzle-kit generate` e revisada antes de aplicar.
- `seed.service.ts`: incluir as duas permissões novas em `REQUIRED_PERMISSIONS`.
- Reaproveitar repositórios/serviços existentes para: pacientes, usuários/profissionais, catálogo de serviços (com tipo de serviço Odontologia), agendamentos e comandas financeiras (validação de vínculo no `PATCH /links`).

### 8.2 Frontend

Novo módulo `frontend/src/features/dental-followups/`:

```
dental-followups/
├── api/
│   ├── dentalFollowupsApi.ts
│   └── dentalFollowupsKeys.ts
├── schemas/
│   └── dentalFollowupsSchemas.ts       # espelho Zod do contrato
├── types.ts
├── constants.ts                        # etapas, rótulos, regiões e FDI
├── pages/
│   └── DentalFollowUpPage.tsx          # header, filtros, quadro, modais/drawer
└── components/
    ├── FollowUpFilters.tsx
    ├── FollowUpBoard.tsx               # drag & drop e colunas
    ├── FollowUpColumn.tsx
    ├── FollowUpCard.tsx
    ├── CreateFollowUpModal.tsx
    ├── FollowUpDetailDrawer.tsx
    ├── FollowUpToothRegionPicker.tsx   # múltiplos dentes + múltiplas regiões
    ├── FollowUpLabelField.tsx          # seleção + criação inline
    ├── FollowUpLaboratoryField.tsx     # seleção + cadastro inline
    ├── FollowUpCatalogsModal.tsx       # gestão de rótulos e laboratórios
    ├── FollowUpAppointmentSection.tsx  # etapa Agenda: abrir modal de agendamento
    ├── FollowUpFinancialTab.tsx        # etapa Realizado: criar/abrir comanda
    ├── FollowUpNotesSection.tsx
    └── FollowUpHistorySection.tsx
```

- Query keys: board (com filtros), options, detail.
- Invalidação após mutações: board + detail + options (quando cria/edita/exclui rótulo/laboratório e quando cria agendamento/comanda).
- Drag & drop: HTML5 nativo (`draggable`, `onDragStart`, `onDragOver`, `onDrop`) com estado visual de coluna alvo; atualização otimista do cache do board e rollback + toast em erro. Sem dependência nova; fallback de etapa no drawer para mobile/teclado.
- **Reutilização do agendamento**: estender `AppointmentFormDrawer` com props opcionais de pré-preenchimento (paciente, profissional, serviço planejado, tipo sugerido) e callback com a consulta criada, sem alterar o comportamento atual da Agenda. O drawer do FollowUp renderiza esse componente quando o usuário clica em "Agendar consulta" na etapa Agenda e depois chama `PATCH /dental-followups/:id/links`.
- **Reutilização do financeiro**: estender `FinancialCheckoutModal` com props opcionais de pré-preenchimento (paciente inicial, profissional inicial, item inicial do serviço) e callback com a comanda criada, sem alterar o comportamento atual do Caixa. A aba Financeiro do FollowUp renderiza esse modal e depois chama `PATCH /dental-followups/:id/links`; com comanda já vinculada, abre o modal existente em modo edição/comanda.
- Respeitar permissões de Agenda/Financeiro para exibir/abrir ações e ocultar dados que o usuário não pode ver.
- Reutilizar componentes/utilitários existentes:
  - `AsyncSearchCombobox`/busca de pacientes;
  - `PERMANENT_QUADRANTS`, `DECIDUOUS_QUADRANTS`, `getToothAnatomicalName` do odontograma;
  - `formatPhoneMask`/`normalizeDigits`, `Button`, `Modal`, `Switch`, `Input`, `Select`, `Textarea`, `ConfirmDialog`, `EmptyState`, toasts e `getApiErrorMessage`.
- Layout responsivo: quadro com scroll horizontal suave e colunas com largura mínima; no mobile o drawer vira tela cheia.
- Cores no padrão visual atual (claro/escuro), sem excesso de informação: cards enxutos e detalhes sob demanda no drawer.

---

## 9. Plano de execução (etapas)

1. **Banco e permissões**
   - Criar schema Drizzle, gerar e aplicar migration `0041`.
   - Adicionar permissões `dental-followups:show` e `dental-followups:manage` no backend/frontend e no seed.
2. **Backend — repositórios e serviço**
   - Repositórios de follow-ups, notas, histórico, rótulos e laboratórios.
   - Serviço com validações (serviço odontológico, FDI, regiões, cores, telefone), snapshots, diff/histórico, vínculos, auditoria, concorrência.
3. **Backend — API**
   - Schemas Zod, controller, rotas, limiters, composição, montagem em `routes.ts`.
4. **Frontend — base**
   - Schemas Zod, API hooks/keys, rota, item de menu, breadcrumbs, constantes de etapas/dentes/regiões.
5. **Frontend — quadro e criação**
   - Página com filtros, colunas, cards, estados de carregamento/erro/vazio, modal de criação.
6. **Frontend — drag & drop**
   - Arrastar entre colunas com atualização otimista, rollback e seletor de etapa no drawer.
7. **Frontend — painel de edição**
   - Detalhes, rótulo inline, múltiplos dentes/regiões, cor, laboratório inline, instruções, anotações e histórico.
8. **Frontend — catálogos**
   - Modal de gestão de rótulos e laboratórios com criar/editar/excluir e contagem de uso.
9. **Integrações na página**
   - Estender `AppointmentFormDrawer` e `FinancialCheckoutModal` com pré-preenchimento/callbacks; seção Agenda (agendamento) e aba Financeiro em Realizado; vínculos e histórico.
10. **Acabamento e validação**
    - Responsividade, acessibilidade, confirmação de alterações não salvas, mensagens de erro, smoke manual ponta a ponta.

---

## 10. Validação

- Backend: `tsc --noEmit`, ESLint, Prettier, `drizzle-kit check`, `npm test`, `npm run build`.
- Frontend: `tsc --noEmit`, ESLint, Prettier, `npm test`, `npm run build`.
- Smoke manual com API e navegador:
  - criar card, filtros, mover entre todas as etapas (incluindo voltar de Realizado para Pré-laboratório), conferir histórico;
  - criar/editar/excluir rótulo e laboratório na página (inclusive em uso) e conferir atualização dos cards/histórico;
  - selecionar múltiplos dentes e regiões, cor, instruções, anotações;
  - na etapa Agenda: abrir modal de agendamento pré-preenchido, salvar, conferir consulta criada e vínculo no card;
  - na etapa Realizado: abrir aba Financeiro, criar comanda pré-preenchida, conferir comanda vinculada e abertura em modo comanda;
  - verificar permissões (só leitura × gestor × gestor sem permissão de agenda/financeiro);
  - testar conflito de edição (409) e fallback mobile.
- Novos arquivos de teste automatizados somente se solicitado (regra atual do projeto).

---

## 11. Decisões confirmadas

- **Serviços odontológicos**: restringir o FollowUp a serviços odontológicos (confirmado: serviços com tipo de serviço **Odontologia** no catálogo clínico).
- **Etapas**: somente as 5 informadas (Pré-laboratório, Envio, Laboratório, Agenda, Realizado), sem cancelamento/arquivamento.
- **Agenda**: botão/abertura do modal de agendamento dentro do painel do card quando estiver em Agenda, sem sair da página.
- **Financeiro**: aba no painel do card quando estiver em Realizado para criar/abrir o registro financeiro.
- **Dentes/regiões**: múltiplos dentes e múltiplas regiões por serviço.
- **Permissões**: área protegida por permissões próprias (`dental-followups:show`/`manage`) + permissões existentes de Agenda/Financeiro nas ações integradas.
- **Rótulos e laboratórios**: criar, editar e excluir dentro da página do MVP.
- **Anexos, prazos e alertas**: ficam para uma segunda fase.
