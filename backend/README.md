# 🧠 Clinical System — Backend

> ⚙️ **O motor do Clinical System:** API REST, regras de negócio, banco, filas, workers e jobs — tudo em TypeScript.

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle-ORM-C5F74F?logo=drizzle&logoColor=black)
![Vitest](https://img.shields.io/badge/Testes-Vitest-6E9F18?logo=vitest&logoColor=white)

A API do **Clinical System** é responsável por autenticação, regras de negócio, persistência, auditoria, jobs internos e suporte aos workers de e-mail e WhatsApp.

> 🏠 **Visão geral do projeto completo, frontend e guia rápido:** [`README.md`](../README.md) na raiz.

---

## 🧭 Sumário

- [🧰 Stack](#-stack)
- [🗂️ Estrutura](#️-estrutura)
- [✅ Pré-requisitos](#-pré-requisitos)
- [🚀 Como rodar localmente](#-como-rodar-localmente)
- [⚙️ Processos em segundo plano](#️-processos-em-segundo-plano)
- [📜 Scripts](#-scripts)
- [🗄️ Banco de dados e migrations](#-banco-de-dados-e-migrations)
- [🔐 Segurança e arquitetura](#-segurança-e-arquitetura)
- [🧪 Testes e qualidade](#-testes-e-qualidade)
- [☁️ Produção e deploy](#-produção-e-deploy)
- [🛟 Solução de problemas](#-solução-de-problemas)
- [📚 Documentação relacionada](#-documentação-relacionada)

---

## 🧰 Stack

| Camada | Ferramentas |
| --- | --- |
| 🟢 Runtime | Node.js + TypeScript |
| 🌐 HTTP | Express 5 |
| 🐘 Banco | PostgreSQL 16 + **Drizzle ORM** |
| ⚡ Cache / rate limit / 2FA | Redis 7 (`ioredis`) |
| 🛡️ Validação | Zod |
| 🔐 Segurança | Argon2id, JWT, refresh tokens com rotação e cookie HttpOnly, criptografia de segredos |
| 📧 E-mail | Fila `mail_outbox` + worker dedicado + templates MJML |
| 💬 WhatsApp | `whatsapp-web.js` em worker dedicado + fila `whatsapp_outbox` |
| 📡 Observabilidade | Pino (logs estruturados) + Sentry (opcional) |
| 🧪 Testes | Vitest com repositórios em memória |

---

## 🗂️ Estrutura

```text
backend/
├── src/
│   ├── @types/              # Extensões de tipos (ex.: Request.user)
│   ├── common/              # middlewares, jobs, infraestrutura, composition root, erros e utilitários
│   ├── database/            # conexão, schemas Drizzle, repositórios e seed
│   ├── env/                 # validação das variáveis de ambiente com Zod
│   ├── modules/             # módulos de domínio
│   ├── workers/             # workers de e-mail e WhatsApp
│   ├── routes.ts            # montagem central das rotas
│   └── server.ts            # inicialização da API, conexões e jobs
├── drizzle/                 # migrations SQL e snapshots do Drizzle Kit
├── scripts/                 # scripts auxiliares (ex.: cópia de assets no build)
├── docker-compose.yml       # PostgreSQL + Redis para desenvolvimento
├── docker-compose.prod.yml  # PostgreSQL + Redis para produção
├── drizzle.config.ts        # configuração do Drizzle Kit
├── vitest.config.mts        # configuração dos testes
└── .env.example             # referência completa das variáveis de ambiente
```

### 🧩 Módulos de domínio (`src/modules`)

`authentication`, `users`, `departments`, `permissions`, `user-access`, `consents`, `audit-logs`, `patients`, `appointments`, `dental-followups`, `financial`, `document-signatures`, `queue-panel`, `metrics`, `dashboard`, `notices`, `uploads`, `whatsapp` e `ai`.

Cada módulo segue, em geral, a separação:

- 🛣️ `*.routes.ts` — rotas e middlewares;
- 🎛️ `*.controller.ts` — entrada/saída HTTP;
- 🧠 `*.service.ts` — regras de negócio;
- 🗄️ `repositories/` — acesso a dados (Drizzle);
- 🛡️ `schemas/` — validação Zod;
- 🧬 `types/` e `domain/` — tipos e regras puras;
- 🧪 `tests/` — testes unitários e de integração.

---

## ✅ Pré-requisitos

- 🟢 Node.js LTS recente (recomendado 22+; validado com Node 24) e npm.
- 🐘 PostgreSQL 16 e ⚡ Redis 7 — via Docker Compose (`docker compose up -d`) ou instalações locais.
- 🐳 Docker + Docker Compose (opcional, recomendado para desenvolvimento).
- 🌐 Para o worker de WhatsApp: Google Chrome/Chromium disponível (ou caminho configurado em `WHATSAPP_PUPPETEER_EXECUTABLE_PATH`).

---

## 🚀 Como rodar localmente

### 1️⃣ Instalar dependências

```bash
cd backend
npm install
```

### 2️⃣ Subir PostgreSQL e Redis

```bash
docker compose up -d
```

Credenciais padrão do `docker-compose.yml`:

- 🐘 PostgreSQL: `localhost:5432` — usuário `admin`, senha `admin123`, banco `api_database`
- ⚡ Redis: `localhost:6379`

### 3️⃣ Criar e configurar o `.env`

```powershell
# PowerShell
Copy-Item .env.example .env
```

```bash
# Bash
cp .env.example .env
```

Ajuste principalmente:

```env
NODE_ENV=development
SERVER_PORT=3333
FRONTEND_URL=http://localhost:3000

DB_USER=admin
DB_PASSWORD=admin123
DB_NAME=api_database
DATABASE_URL=postgresql://admin:admin123@localhost:5432/api_database

REDIS_HOST=localhost
REDIS_PORT=6379

JWT_SECRET=<mínimo 16 em dev; use 32+ aleatórios em produção>
TWO_FACTOR_ENCRYPTION_KEY=<32+ caracteres aleatórios>
MAIL_OUTBOX_ENCRYPTION_KEY=<32+ caracteres aleatórios>

SEED_SUPER_ADMIN_FIRST_NAME=Admin
SEED_SUPER_ADMIN_LAST_NAME=Sistema
SEED_SUPER_ADMIN_EMAIL=admin@clinica.com.br
SEED_SUPER_ADMIN_PASSWORD=Admin@2026!
```

> [!WARNING]
> Se usar o `docker-compose.yml` padrão, o `DATABASE_URL` precisa usar `admin/admin123/api_database`. O valor presente no `.env.example` é apenas exemplo e pode não corresponder ao container criado.

Para gerar chaves seguras:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> [!IMPORTANT]
> Variáveis obrigatórias validadas em `src/env/index.ts`: `FRONTEND_URL`, `DATABASE_URL`, `JWT_SECRET`, `TWO_FACTOR_ENCRYPTION_KEY` e `MAIL_OUTBOX_ENCRYPTION_KEY`. As demais possuem padrões ou são opcionais — consulte [`.env.example`](.env.example).

### 4️⃣ Preparar o banco

```bash
npm run db:migrate
npm run db:seed
```

O `db:seed` é idempotente e cria/atualiza:

- ✅ catálogo de permissões;
- ✅ departamentos e modelos de permissões padrão;
- ✅ meios de pagamento e taxas padrão;
- ✅ categorias padrão de despesas;
- ✅ super administrador, quando `SEED_SUPER_ADMIN_EMAIL` e `SEED_SUPER_ADMIN_PASSWORD` estão definidos.

Para dados de demonstração em desenvolvimento:

```bash
npm run db:seed:mock
```

> [!NOTE]
> O seed mock é bloqueado em produção e imprime a senha padrão dos usuários de teste apenas em `development`.

### 5️⃣ Iniciar a API

```bash
npm run dev
```

- 🧠 API: `http://localhost:3333`
- ❤️ Health check: `http://localhost:3333/health`
- 🛣️ Rotas da aplicação: `/api/...`
- 🔐 Rotas de autenticação: `/api/auth/...` (configurável em `AUTH_ROUTE_PREFIX`)

### 6️⃣ Workers opcionais (processos separados)

**📧 Worker de e-mail** — envia de fato os e-mails gravados na fila `mail_outbox`:

```bash
npm run dev:mail
```

**💬 Worker de WhatsApp** — gerencia sessão, fila, automações e campanhas do WhatsApp:

```bash
npm run dev:whatsapp
```

> [!TIP]
> Para habilitar o WhatsApp em desenvolvimento, configure `WHATSAPP_ENABLED="true"` no worker e as chaves `WHATSAPP_OUTBOX_ENCRYPTION_KEY` / `WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY`. A sessão é pareada via QR Code na interface do sistema e salva em `storage/wwebjs_auth`. 📱

---

## ⚙️ Processos em segundo plano

- **Dentro da API (`server.ts`):**
  - 🧹 limpeza periódica de sessões, tokens expirados, tentativas de login e auditoria;
  - 🗑️ limpeza de uploads abandonados;
  - 📆 geração mensal de despesas recorrentes;
  - 🧠 worker de importação de tomografias DICOM (ZIP → armazenamento → visualizador).
- **Processos separados:**
  - 📧 `workers/mail.worker.ts` — fila transacional de e-mails com retry/backoff, MJML e SMTP;
  - 💬 `workers/whatsapp.worker.ts` — sessão `whatsapp-web.js`, envio, automações, campanhas e fallback por e-mail.

> 💡 Os jobs usam lock no Redis/PostgreSQL quando necessário para evitar execução duplicada entre instâncias.

---

## 📜 Scripts

| Comando | Descrição |
| --- | --- |
| `npm run dev` | 🚀 API em desenvolvimento com `tsx watch` |
| `npm run dev:mail` | 📧 Worker de e-mail em desenvolvimento |
| `npm run dev:whatsapp` | 💬 Worker de WhatsApp em desenvolvimento |
| `npm run build` | 🏗️ Compila TypeScript, resolve aliases e copia assets para `dist/` |
| `npm start` | ▶️ Executa a API compilada (`dist/src/server.js`) |
| `npm run start:mail` | ▶️ Executa o worker de e-mail compilado |
| `npm run start:whatsapp` | ▶️ Executa o worker de WhatsApp compilado |
| `npm test` | 🧪 Executa toda a suíte de testes |
| `npm run test:watch` | 👀 Testes em modo watch |
| `npm run test:coverage` | 📊 Testes com relatório de cobertura |
| `npm run lint` | 🧹 ESLint em `src/` |
| `npm run format` | ✨ Prettier em `src/**/*.ts` |
| `npm run db:generate -- --name nome_da_migration` | 📝 Gera migration a partir dos schemas Drizzle |
| `npm run db:migrate` | 🗄️ Aplica migrations pendentes |
| `npm run db:seed` | 🌱 Executa o seed padrão idempotente |
| `npm run db:seed:mock` | 🎭 Executa o seed com dados fictícios (somente desenvolvimento) |
| `npm run db:studio` | 🔍 Abre o Drizzle Studio |
| `npm run db:push` | ⚠️ Sincroniza schemas diretamente no banco (evite em produção) |

---

## 🗄️ Banco de dados e migrations

- 📐 **Schemas:** `src/database/schemas/*.schema.ts`, agregados em `src/database/schema.ts`.
- 🗃️ **Repositórios:** `src/database/repositories.ts` centraliza as instâncias Drizzle.
- 📜 **Migrations:** `drizzle/` (versionadas no Git).
- ⚙️ **Configuração:** `drizzle.config.ts` usa `DATABASE_URL`.

Fluxo para alterar o banco:

```bash
# 1. Edite o schema em src/database/schemas/
# 2. Gere a migration
npx drizzle-kit generate --name nome_descritivo
# 3. Leia o SQL gerado em drizzle/ e confira se está correto
# 4. Aplique
npm run db:migrate
# 5. Verifique colisões
npx drizzle-kit check
```

> [!WARNING]
> Em bancos com dados relevantes, use migrations versionadas. `db:push` serve apenas para prototipação local.

### 🔄 Resetar o banco local com Docker

```bash
docker compose down -v
docker compose up -d
npm run db:migrate
npm run db:seed
```

> [!CAUTION]
> `docker compose down -v` apaga os volumes do PostgreSQL e do Redis.

---

## 🔐 Segurança e arquitetura

- 🔑 **Autenticação:** JWT de curta duração + refresh token rotativo em cookie HttpOnly, com detecção de reuso e revogação de sessões.
- 📱 **2FA:** TOTP com segredo criptografado (`TWO_FACTOR_ENCRYPTION_KEY`), códigos de recuperação e dispositivos confiáveis.
- 🛡️ **Permissões (RBAC):** permissões diretas, herdadas por departamento e modelos; cache em Redis com invalidação.
- 📜 **Consentimentos LGPD:** middleware de conformidade bloqueia o acesso até o aceite dos termos obrigatórios.
- 🚧 **Avisos bloqueantes:** usuários com aviso bloqueante pendente recebem `403 BLOCKING_NOTICE_PENDING` nas rotas protegidas, exceto rotas de sessão/avisos necessárias para confirmar a leitura.
- 🕵️ **Auditoria:** ações sensíveis registradas em `audit_logs`, com retenção configurável (`AUDIT_LOG_RETENTION_DAYS`).
- 🚦 **Rate limiting:** camadas por IP e por usuário/e-mail usando Redis.
- ⚡ **Redis fail-open:** se o Redis estiver indisponível na subida, a API inicia com aviso; cache/rate limit/2FA podem ficar degradados.
- ☁️ **Uploads:** driver local (`STORAGE_DRIVER=local`) ou S3 compatível (`STORAGE_DRIVER=s3`, com suporte a R2/MinIO).
- 🔌 **Integrações opcionais:** Autentique (assinatura digital), Google Gemini (melhoria de texto), Sentry (monitoramento).
- ✅ **Validação:** todos os payloads, queries e params passam por schemas Zod.

---

## 🧪 Testes e qualidade

```bash
npm test
npm run test:coverage
npm run lint
npm run build
```

Os testes usam Vitest com ambiente Node e repositórios em memória para isolar regras de negócio, além de testes de rotas, schemas, middlewares e integrações.

---

## ☁️ Produção e deploy

O guia completo está em [`docs/deploy/tutorials/README.md`](../docs/deploy/tutorials/README.md), com:

- 🐘⚡ PostgreSQL/Redis via `docker-compose.prod.yml`;
- ⚙️ serviços `systemd` da API e dos workers (`docs/deploy/*.service`);
- 🌐 configuração de Nginx, Cloudflare e HTTPS;
- 💾 backup criptografado do PostgreSQL;
- 🔁 CI/CD com GitHub Actions e monitoramento.

Checklist mínimo:

- [ ] `NODE_ENV=production` e segredos fortes/aleatórios (sem placeholders do `.env.example`).
- [ ] `DATABASE_URL` com SSL conforme o provedor e `DATABASE_SSL_REJECT_UNAUTHORIZED=true`.
- [ ] `npm run build` e execução via `npm start`, `npm run start:mail` e, se habilitado, `npm run start:whatsapp`.
- [ ] `npm run db:migrate` antes de subir a API.
- [ ] Worker de e-mail ativo com SMTP real.
- [ ] Storage em S3/R2 recomendado para uploads e tomografias.
- [ ] Backup e monitoramento configurados.

---

## 🛟 Solução de problemas

| 🚨 Sintoma | 🔎 Causa provável / solução |
| --- | --- |
| API encerra ao subir | PostgreSQL indisponível ou `DATABASE_URL` incorreta. Verifique `docker compose ps` e o `.env`. |
| Aviso de Redis indisponível | Suba o Redis (`docker compose up -d redis`). A API continua em modo fail-open. |
| Erro de variável de ambiente (Zod) | Falta variável obrigatória ou chave com tamanho mínimo. Compare com `.env.example`. |
| Não consigo logar | Super admin não foi criado no seed: defina `SEED_SUPER_ADMIN_EMAIL`/`SEED_SUPER_ADMIN_PASSWORD` e rode `npm run db:seed`. |
| E-mails não chegam | Worker de e-mail parado ou SMTP não configurado (`npm run dev:mail`). |
| WhatsApp não conecta | Worker parado, `WHATSAPP_ENABLED` diferente de `true`, chave de outbox ausente ou navegador não encontrado. |
| Migration falha | Verifique conexão com o banco e o histórico em `drizzle/meta/_journal.json`; rode `npx drizzle-kit check`. |

---

## 📚 Documentação relacionada

- 🏠 [`README.md`](../README.md) — visão geral do projeto completo e guia rápido.
- 🎨 [`README.md` do frontend](../frontend/README.md) — detalhes da SPA.
- 🔐 [`.env.example`](.env.example) — todas as variáveis de ambiente.
- ☁️ [`docs/deploy/tutorials/README.md`](../docs/deploy/tutorials/README.md) — deploy em produção.

---

<p align="center">Código forte, café ☕ e boas migrations! 🚀</p>
