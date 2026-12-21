# Planejamento — Bot de WhatsApp (whatsapp-web.js) para o Clinical System

> **Status:** planejamento aprovado para implementação
> **Escopo:** backend (`backend/`) + frontend (`frontend/`) + operação
> **Data:** 21/12/2026

---

## Sumário

1. [Visão geral, escopo e premissas](#1-visão-geral-escopo-e-premissas)
2. [Arquitetura](#2-arquitetura)
3. [Estratégia anti-banimento](#3-estratégia-anti-banimento)
4. [LGPD e sigilo clínico](#4-lgpd-e-sigilo-clínico)
5. [Modelagem de dados](#5-modelagem-de-dados)
6. [Backend — estrutura de código](#6-backend--estrutura-de-código)
7. [Fluxos de negócio](#7-fluxos-de-negócio)
8. [Contrato da API](#8-contrato-da-api)
9. [Frontend](#9-frontend)
10. [Infraestrutura e operação](#10-infraestrutura-e-operação)
11. [Roadmap por fases](#11-roadmap-por-fases)
12. [Riscos e contingência](#12-riscos-e-contingência)
13. [Decisões em aberto](#13-decisões-em-aberto)

---

## 1. Visão geral, escopo e premissas

### 1.1 Objetivo

Enviar automaticamente, pelo WhatsApp da clínica, três tipos de mensagem aos pacientes cadastrados:

| Categoria | Código | Exemplo | Origem |
|---|---|---|---|
| Alertas | `alert` | Lembrete de consulta 24h antes | Automática (regras sobre `appointments`) |
| Recomendações | `recommendation` | Orientação geral pós-atendimento | Automática (após consulta concluída) ou campanha |
| Chamadas de retorno | `recall` | "Faz 6 meses desde sua última consulta…" | Campanha segmentada (sobre `patients`) |

### 1.2 Premissas confirmadas

| # | Premissa | Impacto no projeto |
|---|---|---|
| 1 | **1 número central** da clínica | Sessão única (`sessionKey = 'default'`), worker singleton, sem multi-tenant de números |
| 2 | **Até 100 disparos/dia** | Teto rígido no banco + env; nenhuma necessidade de filas distribuídas |
| 3 | **Somente disparo, sem conversa** | O bot não responde mensagens recebidas; atendimento humano fica no telefone/canal oficial da recepção |
| 4 | Clínica de médio porte | Um processo Node + um Chromium bastam; operação simples |

### 1.3 Fora do escopo

- Chatbot, menus interativos, respostas automáticas pelo bot ou confirmação de consulta por resposta.
- Envio de documentos clínicos (receitas, atestados, laudos) pelo WhatsApp.
- Múltiplos números ou números por departamento.

### 1.4 Aviso sobre o `whatsapp-web.js`

O `whatsapp-web.js` automatiza o WhatsApp Web com Chromium/Puppeteer. **Ele não é uma API oficial da Meta** e o uso de clientes não oficiais contraria os Termos de Serviço do WhatsApp. As medidas deste documento reduzem muito o risco de bloqueio, mas não o eliminam.

**Decisão arquitetural obrigatória:** todo envio passa pela interface `IWhatsAppProvider` (mesmo padrão do `IMailProvider` em `backend/src/common/infra/providers/mail.provider.ts`). Se um dia for necessário migrar para a **WhatsApp Cloud API oficial**, troca-se só o adapter, sem mexer em fila, regras, templates ou frontend.

---

## 2. Arquitetura

### 2.1 Visão de componentes

```mermaid
flowchart LR
    FE["Frontend React (TanStack Query)"] -->|"HTTPS / JSON"| API["API HTTP (src/server.ts)"]
    API -->|"lê / grava"| PG[("PostgreSQL")]
    API -.->|"wake-up opcional"| RD[("Redis Pub/Sub")]
    JOBS["Jobs de agendamento (no worker)"] -->|"enfileira"| PG
    WK["Worker WhatsApp (src/whatsapp-worker.ts)"] -->|"claim / status / heartbeat"| PG
    RD -.-> WK
    WK --> WWJS["whatsapp-web.js + Chromium"]
    WWJS -->|"LocalAuth"| VOL[("storage/wwebjs_auth")]
    WWJS --> WA["WhatsApp"]
```

### 2.2 Princípios

1. **PostgreSQL é a fonte da verdade.** Fila, estado da sessão, comandos (pausar, conectar, desconectar), QR Code e cotas ficam no banco. O Redis é só acelerador (wake-up). Isso importa porque o sistema já roda Redis em modo *fail-open* (`server.ts`): o bot **não pode** perder o controle de cota ou de pausa se o Redis cair.
2. **A API nunca fala direto com o WhatsApp.** Ela só grava intenções (`whatsapp_outbox`, `whatsapp_sessions.desired_state`). Quem executa é o worker.
3. **Processo dedicado.** O worker roda separado do `server.ts` e do `worker.ts` (e-mails):
   - o Chromium consome ~300–600 MB de RAM e pode travar quando o WhatsApp Web muda; isso não pode derrubar a API clínica;
   - o `LocalAuth` trava o perfil do Chromium no disco, então **só pode existir 1 instância**.
4. **Singleton garantido por advisory lock do PostgreSQL** (`pg_try_advisory_lock(hashtext('whatsapp-worker'))` numa conexão dedicada). Se outra instância subir, ela não adquire o lock, registra aviso e encerra. Escolhemos o advisory lock em vez de lock no Redis pela mesma razão do item 1.
5. **Entrega no máximo uma vez (*at-most-once*).** Uma mensagem duplicada no WhatsApp é pior que uma perdida (irrita o paciente e aumenta denúncias). Diferente da `mail_outbox`, um job preso em `processing` **não é reenfileirado**: vai para `dead` com motivo `interrupted_during_send`, para conferência manual.

### 2.3 Comunicação API ↔ Worker

| Necessidade | Mecanismo | Latência |
|---|---|---|
| Novo item na fila | INSERT em `whatsapp_outbox` + `PUBLISH whatsapp:wakeup` (opcional) | ≤ poll (15s) ou imediato com Redis |
| Pausar / retomar / conectar / desconectar | API grava `whatsapp_sessions.desired_state`; worker lê a cada 3s | ≤ 3s |
| QR Code | Worker grava `qr_code` + `qr_expires_at`; frontend faz polling de `GET /session` | ≤ 2s |
| Status / saúde | Worker atualiza `status` e `last_heartbeat_at` a cada 10s | ≤ 10s |

> [!NOTE]
> Para uma tela administrativa usada por 1–2 pessoas, **polling curto via TanStack Query** (2s enquanto aguarda QR, 15s no resto) é mais simples e robusto que SSE: não exige token em `EventSource`, não depende do Redis e funciona atrás de qualquer proxy. SSE (no padrão do `tv-panel.broker.ts`) fica como evolução opcional.

---

## 3. Estratégia anti-banimento

O banimento costuma vir da **combinação** de padrão robótico (velocidade, textos idênticos, horários estranhos) com **sinais negativos dos destinatários** (bloqueios e denúncias). As regras abaixo atacam os dois lados e são **implementadas no código**, não só como recomendação.

### 3.1 Cuidados específicos do modo "somente disparo"

Como o bot não conversa, o maior risco é o paciente responder, não receber retorno e clicar em **"Denunciar"** ou **"Bloquear"**. Contramedidas:

1. **Rodapé fixo e transparente** em toda mensagem (configurável em `whatsapp_sessions.footer_text`):
   > _Mensagem automática da Clínica X. Este número não recebe respostas. Para falar conosco: (11) 3333-4444._
2. **Mensagem de ausência nativa do WhatsApp Business**, configurada no celular (Ferramentas comerciais → Mensagem de ausência → "Sempre enviar"), apontando o telefone da recepção. É um recurso do próprio app e **não exige** que o bot converse.
3. **Opt-in na recepção:** a recepção pergunta se o paciente aceita receber avisos e pede que ele **salve o número** da clínica (cartaz com QR Code `wa.me` na recepção). Conversas com contatos salvos têm reputação muito melhor.
4. **Opt-out passivo (opcional, recomendado):** o worker escuta o evento `message` **apenas** para detectar palavras como `SAIR`, `PARAR`, `CANCELAR`, `STOP` e grava `whatsapp_opt_out_at` no paciente. **Nada é respondido.** Controlado pela flag `whatsapp_sessions.passive_opt_out_enabled`.

### 3.2 Chip e aquecimento (*warm-up*)

- **Chip dedicado** com **WhatsApp Business** e perfil completo (logo, nome, endereço, horário, descrição). Nunca use o número pessoal de alguém da equipe.
- O celular deve continuar **ligado e com o app aberto de vez em quando**: dispositivos vinculados são desconectados se o celular ficar ~14 dias offline.
- Rampa obrigatória, aplicada por perfil em `whatsapp_sessions.warmup_profile`:

| Período | Perfil | Teto diário | Categorias liberadas |
|---|---|---|---|
| Dias 1–7 | `manual_only` | 0 (bot desligado) | Uso humano normal: receber e responder conversas reais |
| Dias 8–14 | `warmup_week2` | 20 | Somente `alert` |
| Dias 15–21 | `warmup_week3` | 45 | `alert` + `recommendation` |
| Dias 22–28 | `warmup_week4` | 75 | Todas |
| 30+ dias | `mature` | **100** | Todas |

> [!IMPORTANT]
> O teto efetivo é sempre `min(perfil, whatsapp_sessions.daily_limit, env.WHATSAPP_MAX_DAILY_HARD_CAP)`. O env (padrão `100`) é a trava final: nem um admin consegue passar dele pela interface.

### 3.3 Orçamento diário e prioridades

Com no máximo 100 mensagens/dia, a cota é dividida por prioridade:

| Prioridade | Categoria | Sub-teto diário (padrão) | Comportamento |
|---|---|---|---|
| 1 | `alert` | sem sub-teto (pode usar 100%) | Sempre sai primeiro |
| 2 | `recommendation` | 25 | Só consome cota se sobrar |
| 3 | `recall` | 30 | Gotejamento lento; campanhas grandes se espalham por vários dias |

- **Teto horário:** 15 mensagens/hora (`hourly_limit`).
- **Contagem feita no PostgreSQL** (`count(*) WHERE sent_at >= início do dia em America/Sao_Paulo`). Com esse volume a consulta é trivial e não depende do Redis.
- Os sub-tetos garantem que pelo menos 45 mensagens/dia sobrem para alertas, mesmo com campanhas rodando.

### 3.4 Ritmo humano (*pacing*)

| Regra | Valor padrão | Configurável em |
|---|---|---|
| Concorrência | **1** (estritamente sequencial) | fixo no código |
| Intervalo entre mensagens | aleatório entre **45s e 120s** | `min_delay_seconds` / `max_delay_seconds` |
| Pausa de lote | a cada **8–12** mensagens, pausa de **8–15 min** | `batch_pause_every_*` / `batch_pause_minutes_*` |
| "Digitando…" | `chat.sendStateTyping()` por **2–5s** (proporcional ao texto) | fixo no código |
| Janela de envio | Seg–Sex 08:00–18:30, Sáb 08:00–12:30, Dom fechado | `business_hours` (JSONB) |
| Feriados | sem envio | `business_hours.holidays` (lista de datas ISO) |

Fora da janela, os itens continuam `pending` e saem na próxima abertura, por ordem de prioridade. O intervalo usa distribuição não uniforme (soma de dois aleatórios) para não criar um padrão detectável.

> [!NOTE]
> Na prática o teto de 15/hora é o limite que manda; o jitter e as pausas evitam rajadas dentro da hora. Com ~10h de janela útil (Seg–Sex), a capacidade teórica é 150/dia, acima do teto de 100, então a fila nunca precisa "correr".

### 3.5 Conteúdo e variação

- **Cada template tem de 3 a 5 variantes** de redação; o worker sorteia uma no envio e grava o índice usado (`template_variant_index`).
- **Personalização obrigatória:** ao menos uma variável (`{{primeiro_nome}}`, `{{data}}`, `{{hora}}`, `{{profissional}}`…).
- **Validador de template no backend** (bloqueia ou alerta ao salvar):

| Regra | Tipo |
|---|---|
| Menos de 3 variantes | Alerta (bloqueia ativar o template se houver menos de 2) |
| Nenhuma variável | Bloqueia |
| Encurtadores (`bit.ly`, `tinyurl`, `cutt.ly`, `t.co`…) | Bloqueia |
| Mais de 700 caracteres por variante | Bloqueia |
| Mais de 30% das letras em maiúsculas | Alerta |
| Mais de 3 emojis | Alerta |
| Termos clínicos sensíveis (`CID`, `diagnóstico`, `resultado`, `exame de`, nomes de medicamentos comuns) | Alerta (ver seção 4) |
| Variável inexistente (`{{xyz}}`) | Bloqueia |

- **Sem anexos** em `recall` e `recommendation`. Somente texto.
- Links, quando necessários, apenas com o domínio oficial da clínica, nunca encurtados.

### 3.6 Higiene da base e número brasileiro

- `patients.phone` é gravado só com dígitos (`normalizePhoneDigits` em `backend/src/modules/patients/registration/patients.schemas.ts`). O `+55` só é removido quando informado com `+`, então a base pode ter os dois formatos. O resolvedor normaliza:
  - 10–11 dígitos → prefixa `55`;
  - 12–13 dígitos começando com `55` → usa como está;
  - qualquer outro formato → `skipped` com `skip_reason = 'invalid_phone_format'`.
- **Antes do primeiro envio** a um paciente, o worker chama `client.getNumberId('55DDDNUMERO')`. Isso resolve o problema do **9º dígito** (contas antigas registradas sem o 9) e confirma que o número tem WhatsApp.
  - Sucesso → grava `wid._serialized` em `patients.whatsapp_wid` (cache).
  - `null` → grava `patients.whatsapp_invalid_number_at` e marca o job como `skipped` (`no_whatsapp_account`). **Nunca tenta de novo** enquanto o telefone não for alterado.
- **Alterar o telefone no cadastro invalida o cache** (`whatsapp_wid`, `whatsapp_wid_checked_at`, `whatsapp_invalid_number_at` voltam para `NULL`).
- Disparar para números inexistentes é um dos sinais mais fortes de spam; essa validação é obrigatória.

### 3.7 Controle de fadiga por paciente

Regras rígidas no backend, aplicadas **ao enfileirar** e **de novo no envio**:

| Regra | Valor padrão |
|---|---|
| Intervalo mínimo entre `recall` para o mesmo paciente | 45 dias |
| Intervalo mínimo entre `recommendation` para o mesmo paciente | 14 dias |
| Máximo de mensagens (qualquer categoria) por paciente por dia | 2 |
| `recall` ignorados em sequência (sem novo agendamento depois) | 2 → bloqueia novos `recall` até o paciente agendar |

O contador `whatsapp_consecutive_ignored_recalls` volta a zero quando um novo agendamento é criado para o paciente.

### 3.8 Circuit breaker e estabilidade

O worker pausa sozinho (`status = 'paused'`, `paused_reason` preenchido) quando:

- ocorrem **3 falhas consecutivas** de envio;
- dispara `auth_failure` ou `disconnected` inesperado;
- o Puppeteer trava (timeout de envio acima de 60s);
- o mesmo dia acumula mais de 10% de `no_whatsapp_account` (sinal de base ruim).

Depois de pausar, **não há loop de reconexão agressivo**: o worker tenta reinicializar no máximo 3 vezes com backoff (1 min, 5 min, 15 min) e, se não conseguir, fica parado aguardando ação humana. O evento vai para o Sentry e aparece no painel.

Outras regras de estabilidade:

- servidor com **IP fixo**;
- diretório de sessão (`storage/wwebjs_auth`) persistente entre deploys;
- **versão exata** do `whatsapp-web.js` no `package.json` (sem `^`), atualizada só depois de ler o changelog e testar com um número de homologação.

---

## 4. LGPD e sigilo clínico

### 4.1 Conteúdo permitido

Dados de saúde são **dados pessoais sensíveis** (LGPD, art. 5º, II, e art. 11). O WhatsApp é um canal fora do controle da clínica (celular compartilhado, notificações na tela bloqueada).

| Categoria | Pode conter | **Nunca** pode conter |
|---|---|---|
| `alert` | Nome da clínica, primeiro nome, data, hora, profissional, departamento | Tipo de procedimento sensível, motivo da consulta |
| `recommendation` | Orientações gerais (hidratação, chegar 15 min antes, trazer documentos) | Diagnóstico, CID, medicação, resultado de exame, trecho de evolução |
| `recall` | Lembrete cordial de acompanhamento periódico | Condição clínica que motivou o retorno |

O nome do departamento pode, sozinho, revelar algo sensível (ex.: "Psiquiatria", "Infectologia"). Por isso cada departamento ganha a flag `hide_in_external_messages`. Quando ativa, `{{departamento}}` vira o nome da clínica.

### 4.2 Base legal e opt-in

- O envio exige `patients.whatsapp_opt_in = true` e `whatsapp_opt_out_at IS NULL` **para todas as categorias**. Isso simplifica a base legal e reduz denúncias.
- A evidência do opt-in fica registrada: `whatsapp_opt_in_at`, `whatsapp_opt_in_by_id` (usuário da recepção) e `whatsapp_opt_in_source` (`reception` | `patient_form`).
- Revogação a qualquer momento: pela recepção no cadastro ou pelo opt-out passivo (seção 3.1).

> [!WARNING]
> Valide o texto de opt-in e a base legal com o encarregado de dados (DPO) ou o jurídico da clínica antes da Fase 2.

### 4.3 Minimização e criptografia

- A `whatsapp_outbox` guarda **referências** (`patient_id`, `appointment_id`, `template_id`), **não o texto**. O texto é renderizado **na hora do envio** com dados atuais. Telefone e conteúdo não ficam em claro na fila.
- Só mensagens avulsas (ex.: mensagem de teste para um número digitado) usam `encrypted_payload`, criptografado com `createAesGcmCrypto` (`backend/src/common/utils/aes-gcm.crypto.ts`) e chave própria `WHATSAPP_OUTBOX_ENCRYPTION_KEY`, no mesmo molde de `mail-payload.crypto.ts`. O payload é apagado (`NULL`) assim que o envio é confirmado.
- A interface mostra só os **4 últimos dígitos** do telefone (`recipient_phone_last4`).
- Erros gravados em `last_error` passam por `sanitizeSensitiveErrorText` (como na `mail_outbox`).
- Retenção: itens finalizados da `whatsapp_outbox` são apagados após `WHATSAPP_OUTBOX_RETENTION_DAYS` (padrão 90). O registro permanente fica na timeline do paciente, sem conteúdo.

### 4.4 Pacientes incapazes e menores

Quando `patients.is_incapable = true`, o destinatário é o **responsável legal** (`legal_guardian_phone`). O template usa as variantes de responsável (`guardian_variants`), que tratam o paciente na terceira pessoa:

> _Olá! Lembramos que a consulta de **{{primeiro_nome}}** com {{profissional}} está marcada para {{data}} às {{hora}}._

Sem telefone válido do responsável → `skipped` (`missing_guardian_phone`).

### 4.5 Nome social

`{{primeiro_nome}}` usa **o primeiro nome de `social_name` quando preenchido** e só recorre a `full_name` quando não houver nome social.

### 4.6 Auditoria e timeline

- Ações administrativas (conectar, desconectar, pausar, alterar limites, criar ou iniciar campanha, alterar opt-in) → `audit_logs`, **sem PII em `metadata`**.
- Mensagem enviada → `patient_timeline_events` com nova categoria `communication`, `visibility = 'administrative'`, título como "Lembrete de consulta enviado por WhatsApp" e **sem o texto da mensagem**.

---

## 5. Modelagem de dados

> Seguir a skill `drizzle-migration`: alterar o schema → `npm run db:generate` → revisar o SQL → `npm run db:migrate`.

### 5.1 Alterações em `patients` (`backend/src/database/schemas/patients.schema.ts`)

| Coluna (Drizzle) | Tipo SQL | Default | Uso |
|---|---|---|---|
| `whatsappOptIn` | `boolean NOT NULL` | `false` | Consentimento ativo |
| `whatsappOptInAt` | `timestamptz` | — | Evidência |
| `whatsappOptInById` | `uuid → users.id (set null)` | — | Quem registrou |
| `whatsappOptInSource` | `varchar(30)` | — | `reception` / `patient_form` |
| `whatsappOptOutAt` | `timestamptz` | — | Revogação (bloqueia tudo) |
| `whatsappWid` | `varchar(64)` | — | Cache do `getNumberId` |
| `whatsappWidCheckedAt` | `timestamptz` | — | Data da validação |
| `whatsappInvalidNumberAt` | `timestamptz` | — | Número sem WhatsApp |
| `whatsappLastRecallAt` | `timestamptz` | — | Controle de fadiga |
| `whatsappLastRecommendationAt` | `timestamptz` | — | Controle de fadiga |
| `whatsappConsecutiveIgnoredRecalls` | `integer NOT NULL` | `0` | Regra de silêncio |

Outras mudanças:

- Enum `patient_timeline_category` ganha o valor `'communication'`. `ALTER TYPE … ADD VALUE` deve ficar numa migration separada, porque o novo valor não pode ser usado na mesma transação em que é criado.
- Tabela `departments` (`access.schema.ts`) ganha `hideInExternalMessages boolean NOT NULL DEFAULT false`.
- Índice parcial para segmentação de retorno:
  `patients_whatsapp_recall_eligible_idx` em `(last_completed_appointment_at)` `WHERE whatsapp_opt_in = true AND whatsapp_opt_out_at IS NULL AND whatsapp_invalid_number_at IS NULL`.

### 5.2 Novo arquivo `backend/src/database/schemas/whatsapp.schema.ts`

Exportado em `backend/src/database/schema.ts`.

#### Enums

```ts
export const whatsappSessionStatus = pgEnum('whatsapp_session_status', [
    'disconnected', 'initializing', 'qr_ready', 'authenticated', 'ready', 'paused', 'error',
]);
export const whatsappDesiredState = pgEnum('whatsapp_desired_state', ['running', 'paused', 'logged_out']);
export const whatsappWarmupProfile = pgEnum('whatsapp_warmup_profile', [
    'manual_only', 'warmup_week2', 'warmup_week3', 'warmup_week4', 'mature',
]);
export const whatsappMessageCategory = pgEnum('whatsapp_message_category', ['alert', 'recommendation', 'recall']);
export const whatsappAutomationTrigger = pgEnum('whatsapp_automation_trigger', [
    'appointment_reminder_before', // X minutos antes de starts_at
    'appointment_completed_after', // X minutos depois de completed_at
]);
export const whatsappCampaignStatus = pgEnum('whatsapp_campaign_status', [
    'draft', 'running', 'paused', 'completed', 'cancelled',
]);
export const whatsappOutboxStatus = pgEnum('whatsapp_outbox_status', [
    'pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped',
]);
```

#### `whatsapp_sessions` (1 linha, `session_key = 'default'`)

| Coluna | Tipo | Default | Observação |
|---|---|---|---|
| `id` | uuid PK | random | |
| `session_key` | varchar(40) UNIQUE | `'default'` | |
| `status` | `whatsapp_session_status` | `disconnected` | Escrito **só pelo worker** |
| `desired_state` | `whatsapp_desired_state` | `paused` | Escrito **só pela API** (comando) |
| `qr_code` | text | — | String bruta do QR, apagada ao autenticar |
| `qr_expires_at` | timestamptz | — | |
| `connected_phone_last4` | varchar(4) | — | |
| `warmup_profile` | `whatsapp_warmup_profile` | `manual_only` | |
| `warmup_started_at` | timestamptz | — | Para sugerir a próxima etapa |
| `daily_limit` | integer | 20 | CHECK `<= 100` |
| `hourly_limit` | integer | 15 | CHECK `<= 30` |
| `daily_recommendation_limit` | integer | 25 | |
| `daily_recall_limit` | integer | 30 | |
| `min_delay_seconds` / `max_delay_seconds` | integer | 45 / 120 | CHECK `min >= 20`, `max > min` |
| `batch_pause_every_min` / `_max` | integer | 8 / 12 | |
| `batch_pause_minutes_min` / `_max` | integer | 8 / 15 | |
| `business_hours` | jsonb | ver abaixo | |
| `footer_text` | varchar(300) | — | Rodapé obrigatório |
| `clinic_display_name` | varchar(120) | — | `{{clinica_nome}}` |
| `clinic_contact_phone` | varchar(30) | — | `{{clinica_telefone}}` |
| `passive_opt_out_enabled` | boolean | `true` | |
| `paused_at` / `paused_reason` | timestamptz / varchar(300) | — | Circuit breaker |
| `consecutive_failures` | integer | 0 | |
| `last_heartbeat_at` | timestamptz | — | Worker vivo? |
| `last_ready_at` | timestamptz | — | |
| `updated_by_id` | uuid → users | — | |
| `created_at` / `updated_at` | timestamptz | now | |

Formato de `business_hours`:

```json
{
  "timezone": "America/Sao_Paulo",
  "weekly": {
    "1": [{ "start": "08:00", "end": "18:30" }],
    "2": [{ "start": "08:00", "end": "18:30" }],
    "3": [{ "start": "08:00", "end": "18:30" }],
    "4": [{ "start": "08:00", "end": "18:30" }],
    "5": [{ "start": "08:00", "end": "18:30" }],
    "6": [{ "start": "08:00", "end": "12:30" }],
    "0": []
  },
  "holidays": ["2026-12-25", "2027-01-01"]
}
```

#### `whatsapp_templates`

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | |
| `slug` | varchar(80) UNIQUE | ex.: `appointment-reminder-24h` |
| `name` | varchar(120) | |
| `category` | `whatsapp_message_category` | |
| `variants` | jsonb `string[]` | 3–5 recomendadas |
| `guardian_variants` | jsonb `string[]` | Variantes para responsável legal |
| `is_active` | boolean | |
| `is_system` | boolean | Templates semeados (não podem ser excluídos) |
| `created_by_id` / `updated_by_id` | uuid → users | |
| `created_at` / `updated_at` | timestamptz | |

#### `whatsapp_automation_rules`

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(120) | |
| `category` | `whatsapp_message_category` | `alert` ou `recommendation` |
| `trigger` | `whatsapp_automation_trigger` | |
| `offset_minutes` | integer | 1440 = 24h; 180 = 3h |
| `template_id` | uuid → templates (restrict) | |
| `department_ids` | jsonb `string[] \| null` | `null` = todos |
| `appointment_types` | jsonb `string[] \| null` | Valores de `appointment_type` |
| `is_active` | boolean | |
| `created_by_id` / `updated_by_id` | uuid → users | |
| `created_at` / `updated_at` | timestamptz | |

#### `whatsapp_campaigns`

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(120) | |
| `category` | `whatsapp_message_category` | `recommendation` ou `recall` |
| `template_id` | uuid → templates (restrict) | |
| `filters` | jsonb | ver abaixo |
| `status` | `whatsapp_campaign_status` | |
| `max_recipients` | integer | CHECK `<= 300` |
| `total_targeted`, `enqueued_count`, `sent_count`, `delivered_count`, `read_count`, `failed_count`, `skipped_count` | integer | Contadores |
| `created_by_id` / `updated_by_id` | uuid → users | |
| `started_at` / `completed_at` | timestamptz | |
| `created_at` / `updated_at` | timestamptz | |

Formato de `filters`:

```json
{
  "inactiveDaysMin": 180,
  "inactiveDaysMax": 365,
  "departmentIds": ["uuid"],
  "professionalIds": ["uuid"],
  "coverageTypes": ["particular", "convenio"],
  "excludeWithFutureAppointment": true
}
```

#### `whatsapp_outbox`

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid PK | |
| `patient_id` | uuid → patients (set null) | |
| `appointment_id` | uuid → appointments (set null) | |
| `campaign_id` | uuid → campaigns (set null) | |
| `automation_rule_id` | uuid → rules (set null) | |
| `template_id` | uuid → templates (set null) | |
| `template_variant_index` | smallint | Preenchido no envio |
| `category` | `whatsapp_message_category` | |
| `priority` | smallint | 1 = alert, 2 = recommendation, 3 = recall |
| `idempotency_key` | varchar(160) UNIQUE | ver 7.1 e 7.3 |
| `status` | `whatsapp_outbox_status` | |
| `recipient_type` | varchar(20) | `patient` / `guardian` / `adhoc` |
| `recipient_phone_last4` | varchar(4) | Preenchido no envio |
| `encrypted_payload` | text | Só mensagens avulsas; apagado após envio |
| `wa_message_id` | varchar(128) | Para ACK |
| `attempts` / `max_attempts` | integer | 0 / 3 |
| `scheduled_for` | timestamptz | |
| `expires_at` | timestamptz | Depois disso → `skipped` (`expired`) |
| `locked_at` / `locked_by` | timestamptz / varchar(120) | Fencing token |
| `last_error` | text | Sanitizado |
| `skip_reason` | varchar(60) | ver tabela 6.5 |
| `created_by_id` | uuid → users | `null` = automático |
| `sent_at` / `delivered_at` / `read_at` | timestamptz | |
| `created_at` / `updated_at` | timestamptz | |

Índices:

| Nome | Colunas | Condição |
|---|---|---|
| `whatsapp_outbox_pending_priority_idx` | `(priority, scheduled_for, created_at)` | `WHERE status = 'pending'` |
| `whatsapp_outbox_processing_locked_idx` | `(locked_at)` | `WHERE status = 'processing'` |
| `whatsapp_outbox_wa_message_id_idx` | `(wa_message_id)` | `WHERE wa_message_id IS NOT NULL` |
| `whatsapp_outbox_sent_at_idx` | `(sent_at, category)` | `WHERE sent_at IS NOT NULL` (cotas) |
| `whatsapp_outbox_patient_created_idx` | `(patient_id, created_at)` | — |
| `whatsapp_outbox_appointment_idx` | `(appointment_id)` | `WHERE status = 'pending'` (cancelamento) |
| `whatsapp_outbox_campaign_status_idx` | `(campaign_id, status)` | — |
| `whatsapp_outbox_finished_updated_idx` | `(updated_at)` | `WHERE status IN ('sent','delivered','read','failed','dead','cancelled','skipped')` (retenção) |

### 5.3 Seed

`backend/src/database/seed.service.ts` deve criar:

- a linha `whatsapp_sessions` com `session_key = 'default'`, `desired_state = 'paused'` e `warmup_profile = 'manual_only'`;
- os templates de sistema (seção 7.5);
- duas regras de automação **inativas**: lembrete 24h antes e lembrete 3h antes;
- as novas permissões (seção 6.3).

---

## 6. Backend — estrutura de código

### 6.1 Árvore de arquivos

```
backend/src/
├── whatsapp-worker.ts                          # novo entrypoint (processo dedicado)
├── database/schemas/whatsapp.schema.ts         # novo
└── modules/whatsapp/
    ├── whatsapp.routes.ts
    ├── whatsapp.controller.ts
    ├── whatsapp.schemas.ts                     # Zod: bodies, params, queries, respostas
    ├── whatsapp.composition.ts                 # injeção de dependências do módulo
    ├── whatsapp.limiters.ts                    # rate limit de rotas sensíveis
    ├── whatsapp.types.ts
    ├── providers/
    │   ├── whatsapp.provider.ts                # interface IWhatsAppProvider
    │   ├── whatsapp-webjs.provider.ts          # implementação whatsapp-web.js
    │   └── whatsapp-payload.crypto.ts          # AES-GCM para mensagens avulsas
    ├── domain/
    │   ├── business-hours.ts                   # janela de envio (puro, testável)
    │   ├── pacing.ts                           # jitter, pausas de lote (puro)
    │   ├── quota.ts                            # cálculo de cota disponível (puro)
    │   ├── phone.ts                            # normalização BR → 55DDDNUMERO
    │   ├── template-renderer.ts                # variáveis + sorteio de variante
    │   ├── template-validator.ts               # regras anti-ban e LGPD
    │   └── warmup.ts                           # limites por perfil
    ├── repositories/
    │   ├── whatsapp-sessions.repository.ts
    │   ├── whatsapp-templates.repository.ts
    │   ├── whatsapp-automation-rules.repository.ts
    │   ├── whatsapp-campaigns.repository.ts
    │   └── whatsapp-outbox.repository.ts
    ├── services/
    │   ├── whatsapp-session.service.ts         # comandos, settings, status
    │   ├── whatsapp-templates.service.ts
    │   ├── whatsapp-automation-rules.service.ts
    │   ├── whatsapp-campaigns.service.ts       # estimativa, criação, início
    │   ├── whatsapp-messages.service.ts        # histórico, cancelamento, teste
    │   ├── whatsapp-eligibility.service.ts     # opt-in, fadiga, número inválido
    │   └── whatsapp-recipient-resolver.service.ts  # paciente x responsável
    ├── worker/
    │   ├── whatsapp-outbox.worker.ts           # loop de envio
    │   ├── whatsapp-session.controller.ts      # aplica desired_state, heartbeat
    │   └── whatsapp-circuit-breaker.ts
    └── jobs/
        ├── whatsapp-automation-scheduler.job.ts  # enfileira alertas e recomendações
        ├── whatsapp-campaign-dispatcher.job.ts   # materializa campanhas em outbox
        └── whatsapp-retention.job.ts             # limpeza (90 dias)
```

Os módulos de `domain/` são **funções puras** (sem I/O), para facilitar testes caso o Lucas peça.

### 6.2 Interface do provider

```ts
export type WhatsAppConnectionEvent =
    | { type: 'qr'; qr: string }
    | { type: 'authenticated' }
    | { type: 'ready'; phoneLast4: string }
    | { type: 'auth_failure'; reason: string }
    | { type: 'disconnected'; reason: string };

export type WhatsAppAckEvent = { waMessageId: string; ack: 'server' | 'device' | 'read' | 'error' };

export type WhatsAppIncomingEvent = { fromWid: string; body: string }; // só para opt-out passivo

export interface IWhatsAppProvider {
    initialize(): Promise<void>;
    destroy(): Promise<void>;
    logout(): Promise<void>;
    isReady(): boolean;
    resolveNumberId(e164Digits: string): Promise<string | null>; // retorna wid serializado
    sendText(wid: string, text: string, opts: { typingMs: number }): Promise<{ waMessageId: string }>;
    onConnection(listener: (e: WhatsAppConnectionEvent) => void): void;
    onAck(listener: (e: WhatsAppAckEvent) => void): void;
    onIncoming(listener: (e: WhatsAppIncomingEvent) => void): void;
}
```

Notas da implementação `whatsapp-webjs.provider.ts`:

- `new Client({ authStrategy: new LocalAuth({ clientId: 'clinic-default', dataPath: env.WHATSAPP_AUTH_DATA_PATH }), puppeteer: { headless: true, executablePath: env.WHATSAPP_PUPPETEER_EXECUTABLE_PATH, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'] } })`.
- `sendText`: `getChatById(wid)` → `chat.sendStateTyping()` → espera `typingMs` → `client.sendMessage(wid, text)` → `chat.clearState()`.
- `message_ack`: mapear `ACK_SERVER` → `server`, `ACK_DEVICE` → `device` (`delivered`), `ACK_READ` / `ACK_PLAYED` → `read` (`read`), `ACK_ERROR` → `error`.
- `message`: ignorar grupos, status e mensagens próprias; repassar só `body` normalizado (trim + maiúsculas) para o detector de opt-out. **Nunca responder.**
- Timeout de 60s em `sendText` (via `Promise.race`) para detectar Chromium travado.

### 6.3 Permissões (`backend/src/common/constants/permissions.ts`)

```ts
WHATSAPP_SESSION_MANAGE: 'whatsapp:session-manage',     // conectar, desconectar, pausar, limites
WHATSAPP_TEMPLATES_MANAGE: 'whatsapp:templates-manage',
WHATSAPP_RULES_MANAGE: 'whatsapp:rules-manage',         // regras automáticas
WHATSAPP_CAMPAIGNS_MANAGE: 'whatsapp:campaigns-manage', // recall e recomendações
WHATSAPP_MESSAGES_SHOW: 'whatsapp:messages-show',       // histórico e métricas
WHATSAPP_MESSAGES_SEND: 'whatsapp:messages-send',       // mensagem de teste
```

O opt-in do paciente continua coberto por `patients:update`.

### 6.4 Variáveis de ambiente (`backend/src/env/index.ts` + `.env.example`)

| Variável | Tipo | Default | Validação em produção |
|---|---|---|---|
| `WHATSAPP_ENABLED` | `'true' \| 'false'` | `'false'` | — |
| `WHATSAPP_OUTBOX_ENCRYPTION_KEY` | string ≥ 32 | — | Obrigatória se habilitado; não pode ser placeholder; distinta de `MAIL_OUTBOX_ENCRYPTION_KEY` e `TWO_FACTOR_ENCRYPTION_KEY` |
| `WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY` | string ≥ 32 | — | Opcional (rotação) |
| `WHATSAPP_AUTH_DATA_PATH` | string | `./storage/wwebjs_auth` | — |
| `WHATSAPP_PUPPETEER_EXECUTABLE_PATH` | string | — | Opcional (Chromium do sistema) |
| `WHATSAPP_WORKER_POLL_INTERVAL_MS` | int 1000–60000 | `15000` | — |
| `WHATSAPP_MAX_DAILY_HARD_CAP` | int 1–100 | `100` | — |
| `WHATSAPP_OUTBOX_RETENTION_DAYS` | int 30–365 | `90` | — |
| `WHATSAPP_TEST_ALLOWED_NUMBERS` | lista CSV | — | Em `development`, só envia para estes números |

> [!CAUTION]
> Em `NODE_ENV=development`, o worker **só** envia para números de `WHATSAPP_TEST_ALLOWED_NUMBERS`. Os demais itens viram `skipped` (`dev_recipient_not_allowed`). Isso impede disparos acidentais para pacientes reais com uma cópia do banco de produção.

### 6.5 Motivos de `skipped`

| `skip_reason` | Quando |
|---|---|
| `no_opt_in` | Paciente sem opt-in |
| `opted_out` | Opt-out registrado |
| `no_whatsapp_account` | `getNumberId` retornou `null` |
| `invalid_phone_format` | Telefone fora do padrão |
| `missing_guardian_phone` | Incapaz sem telefone do responsável |
| `fatigue_cooldown` | Regras da seção 3.7 |
| `appointment_changed` | Consulta cancelada, remarcada ou já iniciada |
| `expired` | Passou de `expires_at` |
| `category_not_allowed_in_warmup` | Perfil de aquecimento não libera a categoria |
| `patient_deleted` | `patient_id` nulo |
| `dev_recipient_not_allowed` | Proteção de desenvolvimento |

### 6.6 Entrypoint `src/whatsapp-worker.ts`

```
1. import '@/instrument' (Sentry)
2. Se WHATSAPP_ENABLED !== 'true' → log e exit(0)
3. testDatabaseConnection()
4. Adquire advisory lock em conexão dedicada → se falhar, log warn e exit(0)
5. Conecta no Redis (fail-open, só para wake-up)
6. Recupera jobs 'processing' órfãos → 'dead' (interrupted_during_send)
7. Cria WhatsAppWebJsProvider e WhatsAppSessionController
   - aplica desired_state a cada 3s (initialize / pause / logout)
   - grava status, QR e heartbeat
8. Inicia WhatsAppOutboxWorker (loop sequencial)
9. Inicia jobs: automation-scheduler (5 min), campaign-dispatcher (10 min), retention (diário, 03:00)
10. SIGINT/SIGTERM → para o loop, espera envio em curso (máx. 60s), provider.destroy(),
    libera lock, fecha Redis e PostgreSQL
```

`backend/package.json`:

```json
"dev:whatsapp": "tsx watch src/whatsapp-worker.ts",
"start:whatsapp": "node dist/src/whatsapp-worker.js"
```

Rotas em `backend/src/routes.ts`:

```ts
routes.use('/whatsapp', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, consentsComplianceMiddleware, whatsappRoutes);
```

Dependência: `whatsapp-web.js` com **versão exata** (e `qrcode` no frontend para desenhar o QR). O `.gitignore` do backend deve incluir `storage/wwebjs_auth/` e `.wwebjs_cache/`.

---

## 7. Fluxos de negócio

### 7.1 Alertas de consulta (automáticos)

O job `whatsapp-automation-scheduler` roda **a cada 5 min** dentro do worker:

1. Carrega as regras ativas com `trigger = 'appointment_reminder_before'`.
2. Para cada regra, busca agendamentos com `status IN ('scheduled','rescheduled','confirmed')` e `starts_at` entre `now + offset - 5min` e `now + offset + 48h` (aproveita `appointments_status_starts_at_idx`), filtrando por departamento e tipo.
3. Calcula `scheduled_for = starts_at - offset`, ajustado à janela de envio:
   - se cair fora da janela, **antecipa** para o último horário permitido antes dele;
   - se não houver janela entre agora e `starts_at - 1h`, não enfileira.
4. Insere em `whatsapp_outbox` com `ON CONFLICT (idempotency_key) DO NOTHING`:
   - `idempotency_key = alert:{ruleId}:{appointmentId}:{startsAtEpoch}`;
   - incluir `starts_at` na chave faz uma **remarcação** gerar um novo alerta;
   - `expires_at = starts_at - 30min`.
5. Elegibilidade (opt-in, número inválido) é checada já aqui para não poluir a fila, e **checada de novo no envio**.

Mudanças na consulta (hook em `appointments` service):

- cancelamento, remarcação, `no_show` ou início do atendimento → `UPDATE whatsapp_outbox SET status = 'cancelled' WHERE appointment_id = ? AND status = 'pending'`;
- mesmo sem o hook, a **validação no envio** (7.4) descarta alertas desatualizados.

### 7.2 Recomendações pós-atendimento (automáticas)

Regra com `trigger = 'appointment_completed_after'` (ex.: 120 min depois de `completed_at`):

- `idempotency_key = rec:{ruleId}:{appointmentId}`;
- respeita o intervalo de 14 dias entre recomendações;
- conteúdo **genérico** por departamento, sem referência clínica individual (seção 4.1).

### 7.3 Chamadas de retorno e recomendações em massa (campanhas)

1. **Estimativa** (`POST /campaigns/estimate`): a API aplica os filtros e devolve quantos pacientes são elegíveis e quantos foram excluídos, por motivo. Nada é enfileirado.
2. **Criação** (`draft`) com `max_recipients` (máx. 300).
3. **Início** (`POST /campaigns/:id/start`): status `running`.
4. O job `whatsapp-campaign-dispatcher` (a cada 10 min) materializa a campanha **aos poucos**: enfileira no máximo `daily_recall_limit` (ou `daily_recommendation_limit`) itens por dia, para a fila não acumular milhares de linhas e para a elegibilidade ser recalculada perto do envio.
   - `idempotency_key = camp:{campaignId}:{patientId}`.
5. Pausar a campanha → itens `pending` dela ficam retidos (o claim ignora campanhas `paused`). Cancelar → itens `pending` viram `cancelled`.
6. Quando não sobra ninguém a enfileirar nem itens `pending` → `completed`.

Critérios de elegibilidade para `recall`:

```
whatsapp_opt_in = true
AND whatsapp_opt_out_at IS NULL
AND whatsapp_invalid_number_at IS NULL
AND last_completed_appointment_at BETWEEN now() - inactiveDaysMax AND now() - inactiveDaysMin
AND NOT EXISTS (agendamento futuro ativo)        -- appointments_patient_future_active_idx
AND (whatsapp_last_recall_at IS NULL OR whatsapp_last_recall_at < now() - 45 dias)
AND whatsapp_consecutive_ignored_recalls < 2
AND filtros de departamento / profissional / convênio (last_department_id, last_professional_id, coverage_type)
```

Depois do envio de um `recall`: `whatsapp_last_recall_at = now()` e `whatsapp_consecutive_ignored_recalls += 1`. Quando um novo agendamento é criado (hook em `appointments`), o contador volta a 0.

### 7.4 Loop de envio do worker

```mermaid
sequenceDiagram
    participant W as Worker
    participant DB as PostgreSQL
    participant P as Provider (wwebjs)
    participant WA as WhatsApp

    loop a cada ciclo
        W->>DB: lê whatsapp_sessions (desired_state, limites)
        alt pausado, fora da janela ou não pronto
            W->>W: dorme até o próximo ciclo
        else pode enviar
            W->>DB: calcula cota (dia, hora, categoria)
            W->>DB: claim de 1 item (FOR UPDATE SKIP LOCKED)
            W->>DB: revalida paciente, consulta e fadiga
            alt inelegível
                W->>DB: status = skipped (skip_reason)
            else elegível
                W->>P: resolveNumberId (se não houver cache)
                W->>W: renderiza template (variante aleatória + rodapé)
                W->>P: sendText (digitando 2-5s)
                P->>WA: mensagem
                W->>DB: status = sent, wa_message_id, apaga payload
                W->>DB: timeline do paciente + contadores
                W->>W: espera jitter (45-120s) e pausa de lote
            end
        end
    end
    WA-->>P: ACK (device / read)
    P-->>W: onAck
    W->>DB: delivered_at / read_at
```

Detalhes:

- **Claim:** `SELECT … WHERE status = 'pending' AND scheduled_for <= now() AND category <> ALL(:categoriasEsgotadas) AND (campaign_id IS NULL OR campanha running) ORDER BY priority, scheduled_for, created_at LIMIT 1 FOR UPDATE SKIP LOCKED`.
- **Revalidação no envio:** opt-in ativo, opt-out nulo, consulta ainda ativa com o mesmo `starts_at`, fadiga, `expires_at`, categoria liberada pelo aquecimento.
- **Erros:**
  - erro **antes** de `sendText` (cliente não pronto, falha de banco) → volta para `pending` com backoff (1 min, 5 min, 15 min), até `max_attempts`;
  - `sendText` lança erro → `failed`, conta para o circuit breaker, nova tentativa com backoff só se `attempts < max_attempts`;
  - processo morre durante `sendText` → no boot seguinte vira `dead` (`interrupted_during_send`), **sem reenvio automático**;
  - envio ok mas falha ao marcar `sent` → até 3 tentativas de update (como na `mail_outbox`); **nunca** reenviar.
- **Sucesso:** zera `consecutive_failures` da sessão.

### 7.5 Templates de sistema (seed)

Os templates abaixo já respeitam as regras de LGPD e anti-ban. O rodapé é acrescentado automaticamente.

**`appointment-reminder-24h` (alert)**

1. `Olá, {{primeiro_nome}}! Passando para lembrar da sua consulta com {{profissional}} amanhã, {{data}}, às {{hora}}.`
2. `Oi, {{primeiro_nome}}, tudo bem? Sua consulta com {{profissional}} está marcada para {{dia_semana}}, {{data}}, às {{hora}}. Até lá!`
3. `{{primeiro_nome}}, lembrete da {{clinica_nome}}: você tem consulta em {{data}} às {{hora}} com {{profissional}}. Se precisar remarcar, fale com a recepção.`
4. `Bom dia, {{primeiro_nome}}! Confirmamos seu horário com {{profissional}}: {{data}}, às {{hora}}. Chegue com 15 minutos de antecedência, por favor.`

**`appointment-reminder-3h` (alert)**

1. `{{primeiro_nome}}, sua consulta com {{profissional}} é hoje às {{hora}}. Esperamos você!`
2. `Oi, {{primeiro_nome}}! Lembrete rápido: hoje, às {{hora}}, você tem horário na {{clinica_nome}}.`
3. `Olá, {{primeiro_nome}}. Estamos aguardando você hoje às {{hora}} para a consulta com {{profissional}}.`

**`recall-periodic` (recall)**

1. `Olá, {{primeiro_nome}}! Já faz um tempo desde sua última visita à {{clinica_nome}}. Que tal agendar seu acompanhamento? É só ligar para {{clinica_telefone}}.`
2. `Oi, {{primeiro_nome}}, tudo bem? Notamos que está na hora do seu retorno. Para agendar, fale com nossa recepção: {{clinica_telefone}}.`
3. `{{primeiro_nome}}, cuidar da saúde com regularidade faz diferença. Quando quiser marcar seu retorno, ligue para {{clinica_telefone}}.`

**`post-visit-general` (recommendation)**

1. `Olá, {{primeiro_nome}}! Obrigado pela visita à {{clinica_nome}}. Em caso de dúvidas sobre as orientações recebidas, fale com a recepção: {{clinica_telefone}}.`
2. `Oi, {{primeiro_nome}}, foi um prazer atender você hoje. Lembre-se de seguir as orientações combinadas na consulta. Qualquer dúvida: {{clinica_telefone}}.`
3. `{{primeiro_nome}}, agradecemos sua confiança! Se surgir alguma dúvida após a consulta, nossa equipe atende pelo {{clinica_telefone}}.`

Variáveis disponíveis: `primeiro_nome`, `data` (dd/MM), `hora` (HH:mm), `dia_semana`, `profissional`, `departamento` (respeita `hide_in_external_messages`), `clinica_nome`, `clinica_telefone`. Datas sempre formatadas em `America/Sao_Paulo` (constante `CLINIC_TIMEZONE` já existente).

---

## 8. Contrato da API

> Fluxo conforme `.agents/rules/project-standards.md` e a skill `api-contract`: o `backend-dev` implementa e publica a mensagem de **CONTRATO**; o `frontend-dev` consome e valida com Zod na borda. Divergências voltam como **DIVERGÊNCIA**.

Prefixo: `/api/whatsapp`. Todas as rotas passam por `authMiddleware`, rate limiter autenticado, confirmação de e-mail e consentimentos.

### 8.1 Sessão e configuração

| Método | Rota | Permissão | Descrição |
|---|---|---|---|
| GET | `/session` | `whatsapp:session-manage` | Status, QR (se `qr_ready`), heartbeat, limites, uso da cota do dia e da hora |
| PATCH | `/session/settings` | `whatsapp:session-manage` | Limites, aquecimento, horário, rodapé, dados da clínica |
| POST | `/session/connect` | `whatsapp:session-manage` | `desired_state = running` (gera QR se não houver sessão) |
| POST | `/session/pause` | `whatsapp:session-manage` | Pausa de emergência (`desired_state = paused`) |
| POST | `/session/resume` | `whatsapp:session-manage` | Retoma e zera o circuit breaker |
| POST | `/session/logout` | `whatsapp:session-manage` | Desvincula o aparelho (`desired_state = logged_out`) |
| POST | `/session/test-message` | `whatsapp:messages-send` | Envia uma mensagem de teste para um número informado (respeita a janela e a cota) |

Exemplo de resposta de `GET /session`:

```json
{
  "status": "ready",
  "desiredState": "running",
  "qrCode": null,
  "qrExpiresAt": null,
  "connectedPhoneLast4": "4321",
  "workerOnline": true,
  "lastHeartbeatAt": "2026-12-21T14:20:00.000Z",
  "pausedReason": null,
  "warmupProfile": "warmup_week2",
  "warmupStartedAt": "2026-12-14T11:00:00.000Z",
  "limits": { "daily": 20, "hourly": 15, "recommendation": 25, "recall": 30, "effectiveDaily": 20 },
  "usage": { "today": 7, "thisHour": 2, "todayByCategory": { "alert": 7, "recommendation": 0, "recall": 0 } },
  "withinBusinessHours": true,
  "nextWindowStartsAt": null
}
```

`workerOnline = last_heartbeat_at > now - 30s`.

### 8.2 Templates

| Método | Rota | Permissão |
|---|---|---|
| GET | `/templates?category=` | `whatsapp:templates-manage` |
| POST | `/templates` | `whatsapp:templates-manage` |
| PATCH | `/templates/:id` | `whatsapp:templates-manage` |
| DELETE | `/templates/:id` | `whatsapp:templates-manage` (bloqueado se `is_system` ou em uso) |
| POST | `/templates/validate` | `whatsapp:templates-manage` — devolve `errors[]` e `warnings[]` sem salvar |
| POST | `/templates/:id/preview` | `whatsapp:templates-manage` — renderiza todas as variantes com dados fictícios |

### 8.3 Regras automáticas

| Método | Rota | Permissão |
|---|---|---|
| GET | `/automation-rules` | `whatsapp:rules-manage` |
| POST | `/automation-rules` | `whatsapp:rules-manage` |
| PATCH | `/automation-rules/:id` | `whatsapp:rules-manage` |
| DELETE | `/automation-rules/:id` | `whatsapp:rules-manage` |

### 8.4 Campanhas

| Método | Rota | Permissão |
|---|---|---|
| POST | `/campaigns/estimate` | `whatsapp:campaigns-manage` |
| GET | `/campaigns` | `whatsapp:campaigns-manage` |
| GET | `/campaigns/:id` | `whatsapp:campaigns-manage` |
| POST | `/campaigns` | `whatsapp:campaigns-manage` |
| PATCH | `/campaigns/:id` | `whatsapp:campaigns-manage` (só em `draft`) |
| POST | `/campaigns/:id/start` | `whatsapp:campaigns-manage` |
| POST | `/campaigns/:id/pause` | `whatsapp:campaigns-manage` |
| POST | `/campaigns/:id/cancel` | `whatsapp:campaigns-manage` |

Exemplo de resposta de `POST /campaigns/estimate`:

```json
{
  "eligible": 42,
  "excluded": {
    "noOptIn": 18,
    "optedOut": 2,
    "noWhatsappAccount": 3,
    "fatigueCooldown": 5,
    "ignoredRecallsLimit": 1,
    "hasFutureAppointment": 9
  },
  "estimatedDays": 2
}
```

### 8.5 Mensagens e métricas

| Método | Rota | Permissão | Descrição |
|---|---|---|---|
| GET | `/messages` | `whatsapp:messages-show` | Paginação + filtros (`status`, `category`, `patientId`, `campaignId`, `from`, `to`) |
| POST | `/messages/:id/cancel` | `whatsapp:messages-show` + `whatsapp:campaigns-manage` | Cancela item `pending` |
| GET | `/metrics/summary?from=&to=` | `whatsapp:messages-show` | Totais por status e categoria, taxas de entrega e leitura, skips por motivo |

### 8.6 Alterações em rotas de pacientes

- `POST /api/patients` e `PATCH /api/patients/:id` passam a aceitar `whatsappOptIn: boolean`. O backend preenche `whatsappOptInAt`, `whatsappOptInById` e `whatsappOptInSource = 'reception'`; ao desmarcar, preenche `whatsappOptOutAt`.
- `GET /api/patients/:id` devolve o bloco `whatsapp: { optIn, optInAt, optOutAt, numberStatus: 'unknown' | 'valid' | 'invalid' }`.

---

## 9. Frontend

### 9.1 Estrutura

```
frontend/src/features/whatsapp/
├── api/            # chamadas Axios + schemas Zod de resposta
├── hooks/          # useWhatsAppSession, useTemplates, useCampaigns…
├── components/
├── pages/
│   ├── WhatsAppConnectionPage.tsx
│   ├── WhatsAppTemplatesPage.tsx
│   ├── WhatsAppAutomationsPage.tsx
│   ├── WhatsAppCampaignsPage.tsx
│   └── WhatsAppMessagesPage.tsx
├── schemas/        # Zod dos formulários
└── types/
```

Rotas protegidas por `PermissionRoute` em `frontend/src/app/router/AppRoutes.tsx`, metadados em `routeMeta.ts` e item "WhatsApp" no menu, visível para quem tiver qualquer permissão `whatsapp:*`.

### 9.2 Telas

**1. Conexão e saúde** (`whatsapp:session-manage`)

- Card de status com badge (Desconectado, Aguardando QR, Conectado, Pausado, Erro) e indicador "worker online".
- QR Code desenhado com a lib `qrcode` a partir da string recebida, com contagem regressiva até expirar.
- Polling com TanStack Query: `refetchInterval` de 2s em `initializing` / `qr_ready`, 15s nos demais estados.
- Medidores de cota: dia (`7 / 20`), hora (`2 / 15`) e por categoria.
- **Botão de Pausa de Emergência** sempre visível.
- Alerta destacado quando o circuit breaker pausou o envio, com o motivo e o botão "Retomar".
- Formulário de configurações: perfil de aquecimento (com sugestão da próxima etapa a partir de `warmup_started_at`), limites, intervalos, horário de envio por dia da semana, feriados, rodapé, nome e telefone da clínica.
- Modal "Enviar mensagem de teste".

**2. Templates** (`whatsapp:templates-manage`)

- Lista por categoria.
- Editor com lista dinâmica de variantes (indicador "recomendado: 3 a 5"), aba separada para variantes de responsável legal.
- Chips clicáveis para inserir variáveis.
- Pré-visualização em balão no estilo WhatsApp, já com rodapé.
- Validação em tempo real (debounce chamando `POST /templates/validate`), exibindo erros (bloqueiam salvar) e avisos.

**3. Automações** (`whatsapp:rules-manage`)

- Lista de regras com toggle ativo/inativo.
- Formulário: gatilho, antecedência (24h, 3h ou personalizado), template, departamentos e tipos de consulta.

**4. Campanhas** (`whatsapp:campaigns-manage`)

- Assistente em 3 passos: **Segmentação** (dias sem consulta, departamento, profissional, convênio) → **Template** → **Revisão**.
- Prévia ao vivo com `POST /campaigns/estimate`: "42 elegíveis · 18 sem opt-in · 5 em período de descanso · 3 sem WhatsApp · ~2 dias para concluir".
- Lista de campanhas com barra de progresso e ações de iniciar, pausar e cancelar.

**5. Histórico e fila** (`whatsapp:messages-show`)

- Tabela com data, paciente, categoria, status (badge), final do telefone, motivo de skip e campanha ou regra de origem.
- Filtros e cancelamento de itens pendentes.
- Resumo de métricas no topo.

### 9.3 Integração com telas existentes

- **Cadastro e edição de paciente** (`features/patients`): checkbox "Aceita receber avisos por WhatsApp" com texto curto explicando a finalidade, e badge de status do número (válido / sem WhatsApp / opt-out).
- **Timeline do paciente:** suporte à categoria `communication` com ícone próprio.
- **Departamentos:** toggle "Ocultar nome em mensagens externas".

---

## 10. Infraestrutura e operação

### 10.1 Execução do worker

O backend hoje sobe Postgres e Redis via Docker e a API como processo Node. O worker segue o mesmo modelo:

- **Opção A (recomendada para começar):** processo separado no mesmo gerenciador da API (PM2 ou systemd), com `npm run start:whatsapp`, **1 instância** e restart automático.
  - Linux: instalar as dependências do Chromium (`libnss3`, `libatk-bridge2.0-0`, `libgbm1`, `libasound2`, `libxkbcommon0`, fontes) ou usar o Chromium do sistema via `WHATSAPP_PUPPETEER_EXECUTABLE_PATH`.
  - PM2: `instances: 1`, `exec_mode: 'fork'`, `max_memory_restart: '900M'`, `kill_timeout: 70000`.
- **Opção B (Docker):** serviço `whatsapp_worker` com `Dockerfile.whatsapp` (Node LTS + Chromium do SO + `PUPPETEER_SKIP_DOWNLOAD=true`), `shm_size: '512mb'`, `mem_limit: 1g`, `restart: unless-stopped`, volume `whatsapp_session_data:/app/storage/wwebjs_auth` e **nunca** mais de 1 réplica.

### 10.2 Sessão

- Diretório `storage/wwebjs_auth` com permissão `0700`, fora de qualquer pasta servida por HTTP e **fora do backup público**. Quem tiver esses arquivos tem acesso à conta do WhatsApp.
- Perdeu a sessão → basta escanear o QR de novo pelo painel; nada da fila se perde.

### 10.3 Manutenção

- Reinício controlado do worker **1x por semana de madrugada** (fora da janela de envio), para liberar memória do Chromium.
- Monitorar no Sentry: `auth_failure`, `disconnected`, circuit breaker, heartbeat parado há mais de 2 min.
- Antes de atualizar o `whatsapp-web.js`: ler o changelog e as issues abertas e testar com o número de homologação.

### 10.4 Ambientes

| Ambiente | Número | Proteções |
|---|---|---|
| Desenvolvimento | Chip de teste | `WHATSAPP_TEST_ALLOWED_NUMBERS` obrigatório |
| Produção | Chip oficial da clínica | Aquecimento + todas as travas |

> [!WARNING]
> **Nunca** conecte o número oficial da clínica em desenvolvimento: duas sessões alternando entre IPs diferentes é um forte sinal de risco para a Meta.

### 10.5 Problema encontrado no repositório

Em `backend/docker-compose.prod.yml`, linha 34, o bloco `volumes:` e o `healthcheck:` do Redis foram colados **dentro da string `command`**. Na prática o Redis de produção sobe **sem volume persistente** e com o healthcheck quebrado. Vale corrigir antes de colocar o worker em produção, porque o bot depende desse arquivo de compose.

---

## 11. Roadmap por fases

### Fase 1 — Fundação e conexão

**Backend**
- [ ] Schema `whatsapp.schema.ts` + colunas em `patients` e `departments` + migrations
- [ ] Permissões + seed (sessão, templates de sistema, regras inativas)
- [ ] Variáveis de ambiente e validações
- [ ] `IWhatsAppProvider` + `WhatsAppWebJsProvider`
- [ ] `whatsapp-worker.ts` com advisory lock, session controller, heartbeat e shutdown
- [ ] Rotas de sessão (`GET /session`, `connect`, `pause`, `resume`, `logout`, `settings`)
- [ ] Opt-in no cadastro do paciente (API)

**Frontend**
- [ ] Feature `whatsapp`, rota, menu e permissões
- [ ] Tela de Conexão (status, QR, pausa, configurações)
- [ ] Checkbox de opt-in no paciente

**Critério de pronto:** escanear o QR pelo painel, ver "Conectado", pausar e retomar, reiniciar o worker sem perder a sessão.

### Fase 2 — Motor anti-ban e alertas de consulta

**Backend**
- [ ] `domain/` (janela, pacing, cota, aquecimento, telefone, renderer, validator)
- [ ] `whatsapp-outbox.worker.ts` com claim, revalidação, `getNumberId`, digitação, jitter, pausas, cotas e circuit breaker
- [ ] ACKs (`delivered`, `read`)
- [ ] Job de automação (lembretes 24h e 3h) + hooks de cancelamento e remarcação
- [ ] Mensagem de teste
- [ ] Opt-out passivo
- [ ] Timeline `communication` + auditoria

**Frontend**
- [ ] Medidores de cota e alerta de circuit breaker
- [ ] Tela de Automações
- [ ] Modal de mensagem de teste

**Critério de pronto:** consulta criada → lembrete enfileirado → enviado dentro da janela com intervalo humano → status `delivered` / `read` visível; consulta cancelada → lembrete `cancelled`.

> [!IMPORTANT]
> Só ligar alertas em produção depois da semana 1 de aquecimento manual (`warmup_week2` em diante).

### Fase 3 — Templates, recomendações e retorno

**Backend**
- [ ] CRUD de templates com validador e preview
- [ ] Regra `appointment_completed_after`
- [ ] Campanhas: estimativa, criação, dispatcher gradual, pausa e cancelamento
- [ ] Controle de fadiga completo (45d / 14d / 2 ignorados) + reset ao agendar

**Frontend**
- [ ] Tela de Templates com editor de variantes e pré-visualização
- [ ] Assistente de Campanhas com estimativa ao vivo

**Critério de pronto:** campanha de retorno para pacientes sem consulta há 180–365 dias respeita os sub-tetos diários, pula inelegíveis com o motivo correto e conclui em vários dias.

### Fase 4 — Histórico, métricas e endurecimento

- [ ] Tela de Histórico e fila + métricas
- [ ] Job de retenção (90 dias)
- [ ] Toggle "ocultar departamento"
- [ ] Alertas no Sentry + reinício semanal
- [ ] Correção do `docker-compose.prod.yml` (seção 10.5)
- [ ] Documentação operacional: como reconectar, o que fazer se for banido

### Validação

Cada fase termina com validação ponta a ponta conforme a skill `fullstack-validation`: API real + frontend real + **chip de teste** em `WHATSAPP_TEST_ALLOWED_NUMBERS`. Conforme `.agents/rules/project-standards.md`, arquivos de teste automatizado só são escritos se o Lucas pedir. As funções de `domain/` foram desenhadas puras justamente para facilitar isso.

Roteiro mínimo de validação manual:

1. Mensagem fora da janela fica `pending` e sai na abertura.
2. Ao atingir o teto diário, nada mais sai no dia; alertas saem antes de recall.
3. Número sem WhatsApp → `skipped` e não é tentado de novo.
4. Paciente incapaz → mensagem vai para o responsável, com a variante de responsável.
5. Opt-out (cadastro e palavra `SAIR`) bloqueia envios seguintes.
6. Remarcar consulta cancela o alerta antigo e cria um novo.
7. Matar o worker durante um envio → item vira `dead`, sem duplicar.
8. Derrubar o Redis → envio e pausa continuam funcionando.
9. Subir um segundo worker → ele não pega o lock e encerra.

---

## 12. Riscos e contingência

| Risco | Sinal | Mitigação | Contingência |
|---|---|---|---|
| Banimento temporário | `disconnected`, aviso no app | Aquecimento, cotas, pacing, opt-in, rodapé | Circuit breaker pausa; aguardar 24–72h; voltar um perfil de aquecimento |
| Banimento permanente | Conta bloqueada no celular | Todas as acima | Solicitar revisão no app; novo chip com aquecimento do zero; avaliar a Cloud API oficial (só trocar o provider) |
| WhatsApp Web muda e a lib quebra | Erros em `sendText`, `ready` nunca chega | Versão fixa, changelog, número de homologação | Pausar; atualizar a lib quando houver correção; fila espera sem perda |
| Vazamento de memória do Chromium | RAM crescente | `max_memory_restart`, reinício semanal | Restart automático; jobs órfãos vão para `dead` sem duplicar |
| Perda da sessão (`wwebjs_auth`) | Status volta a `qr_ready` | Volume persistente, permissão 0700 | Reescanear o QR pelo painel |
| Redis fora do ar | Wake-up não chega | Postgres como fonte da verdade | Funciona por polling (≤ 15s) |
| Disparo para pacientes reais em dev | — | `WHATSAPP_TEST_ALLOWED_NUMBERS` | — |
| Exposição de dado sensível | Reclamação do paciente | Templates sem dado clínico, validador, ocultar departamento | Revisar o template, registrar incidente (LGPD, art. 48) |
| Muitas denúncias | Queda na taxa de entrega e leitura | Opt-in, fadiga, rodapé, mensagem de ausência | Reduzir teto e suspender `recall` |

---

## 13. Decisões em aberto

1. **Opt-in único ou separado?** O plano usa um opt-in para as três categorias. Alternativa: opt-in próprio para `recall` / `recommendation`, deixando lembretes com outra base legal. Validar com o DPO.
2. **Execução em produção:** PM2/systemd (Opção A) ou Docker (Opção B)?
3. **Opt-out passivo por palavra-chave:** manter ligado por padrão? O bot apenas lê e não responde.
4. **Pacientes já cadastrados:** começar todos com `whatsapp_opt_in = false` (recomendado) e coletar o aceite aos poucos na recepção, ou fazer uma campanha manual de coleta de aceite?
5. **Feriados:** cadastro manual na tela de configurações (proposto) ou uso de uma lista nacional automática?
