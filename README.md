# 🩺 Clinical System

> 💙 **Gestão clínica completa, moderna e organizada** — do prontuário ao caixa, da agenda ao WhatsApp.

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Vitest](https://img.shields.io/badge/Testes-Vitest-6E9F18?logo=vitest&logoColor=white)

O **Clinical System** é um sistema de gestão para clínicas com foco em **prontuário eletrônico, agenda, financeiro, comunicação com pacientes e controle de acesso**.

O projeto é dividido em dois aplicativos:

- 🧠 **`backend/`** — API REST em Node.js + TypeScript + Express, PostgreSQL/Drizzle ORM, Redis, workers de e-mail e WhatsApp e jobs agendados.
- 🎨 **`frontend/`** — aplicação web SPA em React + TypeScript + Vite + Tailwind CSS.

---

## 🧭 Sumário

- [✨ O que o sistema faz](#-o-que-o-sistema-faz)
- [🏗️ Arquitetura](#-arquitetura)
- [📁 Estrutura do projeto](#-estrutura-do-projeto)
- [🧰 Pré-requisitos](#-pré-requisitos)
- [🚀 Como rodar localmente](#-como-rodar-localmente)
- [⚡ Resumo rápido (TL;DR)](#-resumo-rápido-tldr)
- [🔐 Variáveis de ambiente](#-variáveis-de-ambiente)
- [📜 Scripts](#-scripts)
- [🗄️ Banco de dados e migrations](#-banco-de-dados-e-migrations)
- [🧪 Testes e qualidade](#-testes-e-qualidade)
- [🎨 Identidade visual e personalização](#-identidade-visual-e-personalização)
- [☁️ Deploy em produção](#-deploy-em-produção)
- [🛟 Solução de problemas comuns](#-solução-de-problemas-comuns)
- [📚 Documentação adicional](#-documentação-adicional)

---

## ✨ O que o sistema faz

### 🔐 Acesso e segurança
- Login com JWT e refresh token em cookie HttpOnly.
- Autenticação em dois fatores (2FA/TOTP), confirmação de e-mail e recuperação de senha.
- Consentimentos obrigatórios (LGPD) antes de acessar o sistema.
- Permissões granulares (`RBAC`), herança por departamento e modelos de permissões.
- Trilha de auditoria de ações sensíveis e notificações de acesso negado.

### 🧑‍⚕️ Pacientes e prontuário
- Cadastro completo, foto, dados de contato e convênio.
- Linha do tempo, perfil clínico, evoluções clínicas (SOAP), documentos clínicos, atestados, receituário e declarações.
- Assinatura digital de documentos (integração Autentique).
- Orçamentos, contratos, odontograma, avaliação antropométrica e arquivos do paciente.
- Tomografias DICOM com importação de arquivos ZIP e visualizador integrado (Cornerstone3D).

### 📅 Agenda e atendimento
- Agendamentos por profissional/departamento, status de atendimento e sala de espera.
- Painel de TV para chamada de pacientes.
- Link público de confirmação de consulta e lembretes por WhatsApp.

### 💰 Financeiro
- Caixa e lançamentos (comandas), meios de pagamento, taxas por parcela e regras de comissão.
- Fechamento e estorno de repasses de profissionais.
- Catálogo de serviços clínicos.
- Despesas da clínica, contas a pagar com pagamentos parciais, despesas recorrentes mensais, categorias de despesa e cadastro único de clientes/fornecedores.
- Resumo de fluxo de caixa (entradas recebidas, saídas pagas e resultado do período).

### 📈 Gestão e comunicação
- Dashboard administrativo e do profissional, métricas operacionais e financeiras.
- FollowUp Odontológico com etapas, laboratórios, rótulos e orçamentos não aprovados.
- Avisos internos para todos os usuários, departamentos ou usuários específicos, incluindo **avisos bloqueantes** que exigem confirmação de leitura.
- Automações, campanhas, modelos e histórico de mensagens do WhatsApp (worker dedicado com `whatsapp-web.js`).
- E-mails transacionais por fila (`mail_outbox`) com worker dedicado.
- Melhoria de textos clínicos com IA (Google Gemini — opcional).

### 🪄 Experiência
- Interface responsiva, tema claro/escuro, componentes acessíveis, identidade visual configurável e temas sazonais opcionais.

---

## 🏗️ Arquitetura

```text
                        ┌──────────────────────────────┐
   👤 Navegador  ─────▶ │  🎨 Frontend (React + Vite)  │  http://localhost:3000
                        └──────────────┬───────────────┘
                                       │ /api (proxy no desenvolvimento)
                                       ▼
                        ┌──────────────────────────────┐
                        │  🧠 Backend API (Express)    │  http://localhost:3333
                        └───────┬──────────────┬───────┘
                                │              │
                    ┌───────────▼───┐    ┌─────▼─────────┐
                    │ 🐘 PostgreSQL │    │ ⚡ Redis 7     │
                    └───────────────┘    └───────────────┘
                                │
            ┌───────────────────┼─────────────────────────┐
            ▼                   ▼                         ▼
   ⚙️ Jobs internos     📧 Worker de e-mail      💬 Worker de WhatsApp
   (limpezas, DICOM,    (processo separado)      (processo separado/opcional)
    despesas recorrentes)
```

- O **frontend** conversa com a API via `/api`; no desenvolvimento o Vite faz proxy para `http://localhost:3333`.
- O **backend** já inclui jobs internos e o worker de importação de tomografias.
- O **envio real de e-mails** acontece no worker de e-mail (`npm run dev:mail`), que lê a fila no PostgreSQL.
- O **WhatsApp** roda em processo separado (`npm run dev:whatsapp`), com sessão salva localmente (`backend/storage/wwebjs_auth`).

---

## 📁 Estrutura do projeto

```text
clinical-system/
├── 🧠 backend/
│   ├── src/
│   │   ├── common/                 # middlewares, jobs, infra, composition root, tratamento de erros
│   │   ├── database/               # conexão, schemas Drizzle, repositórios e seed
│   │   ├── env/                    # validação das variáveis de ambiente (Zod)
│   │   ├── modules/                # módulos de domínio (auth, patients, appointments, financial, ...)
│   │   ├── workers/                # workers de e-mail e WhatsApp
│   │   ├── routes.ts               # ponto central de montagem das rotas
│   │   └── server.ts               # inicialização da API e dos jobs
│   ├── drizzle/                    # migrations SQL + snapshots do Drizzle Kit
│   ├── docker-compose.yml          # PostgreSQL + Redis para desenvolvimento
│   ├── docker-compose.prod.yml     # PostgreSQL + Redis para produção
│   └── .env.example                # referência completa das variáveis do backend
├── 🎨 frontend/
│   ├── src/
│   │   ├── app/                    # rotas, layout, providers e guardas de acesso
│   │   ├── features/               # telas e regras por domínio (patients, financial, ...)
│   │   └── shared/                 # componentes, hooks, clientes de API, utilitários e store
│   ├── public/                     # assets públicos e service worker (PWA)
│   └── .env.example                # variáveis do frontend
├── 📚 docs/                        # guias de deploy, branding e operação
└── 📖 README.md
```

---

## 🧰 Pré-requisitos

- 🟢 **Node.js LTS recente** (recomendado Node 22 ou superior; o projeto foi validado com Node 24) e **npm**.
- 🐳 **Docker + Docker Compose** — opcional se você já tiver PostgreSQL e Redis locais.
- 🌿 **Git**.
- 🔌 Opcional:
  - Google Chrome/Chromium para o worker de WhatsApp.
  - Conta SMTP para envio real de e-mails.
  - Credenciais de integrações: Autentique (assinatura), Google Gemini (IA), Sentry (monitoramento) e storage S3/R2.

---

## 🚀 Como rodar localmente

### 1️⃣ Clonar o repositório

```bash
git clone <URL_DO_REPOSITORIO> clinical-system
cd clinical-system
```

### 2️⃣ Subir PostgreSQL e Redis

Com Docker instalado:

```bash
cd backend
docker compose up -d
```

Isso cria:

- 🐘 **PostgreSQL 16** em `localhost:5432` — por padrão: usuário `admin`, senha `admin123`, banco `api_database`.
- ⚡ **Redis 7** em `localhost:6379`.

> 💡 Se preferir PostgreSQL/Redis instalados localmente, apenas ajuste o `.env` do backend com as credenciais corretas.

### 3️⃣ Configurar o backend

Ainda em `backend/`:

```bash
npm install
```

Crie o arquivo de ambiente a partir do exemplo:

```powershell
# PowerShell (Windows)
Copy-Item .env.example .env
```

```bash
# Bash / Linux / macOS / Git Bash
cp .env.example .env
```

Edite `backend/.env`. O arquivo `.env.example` contém todas as variáveis documentadas; para o ambiente local, garanta principalmente:

```env
NODE_ENV=development
SERVER_PORT=3333
FRONTEND_URL=http://localhost:3000

# Se usar o docker-compose.yml padrão do projeto:
DB_USER=admin
DB_PASSWORD=admin123
DB_NAME=api_database
DATABASE_URL=postgresql://admin:admin123@localhost:5432/api_database

REDIS_HOST=localhost
REDIS_PORT=6379

# Gere valores aleatórios e seguros (mínimo 32 caracteres)
JWT_SECRET=coloque_um_segredo_longo_e_aleatorio_aqui
TWO_FACTOR_ENCRYPTION_KEY=coloque_outra_chave_longa_e_aleatoria_aqui
MAIL_OUTBOX_ENCRYPTION_KEY=coloque_uma_terceira_chave_longa_e_aleatoria_aqui

# Credenciais do primeiro super administrador (usadas pelo seed)
SEED_SUPER_ADMIN_FIRST_NAME=Admin
SEED_SUPER_ADMIN_LAST_NAME=Sistema
SEED_SUPER_ADMIN_EMAIL=admin@clinica.com.br
SEED_SUPER_ADMIN_PASSWORD=Admin@2026!
```

> [!WARNING]
> O `DATABASE_URL` do `.env.example` é só um exemplo e pode não bater com o usuário/banco criados pelo Docker. Se usar o `docker-compose.yml` padrão, use `postgresql://admin:admin123@localhost:5432/api_database` ou altere `DB_USER`, `DB_PASSWORD` e `DB_NAME` no `.env` para os valores do seu banco.

Para gerar chaves seguras:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> [!IMPORTANT]
> Variáveis obrigatórias validadas pela API: `FRONTEND_URL`, `DATABASE_URL`, `JWT_SECRET`, `TWO_FACTOR_ENCRYPTION_KEY` e `MAIL_OUTBOX_ENCRYPTION_KEY` (além das demais com valores padrão no `.env.example`).

### 4️⃣ Criar o banco e popular os dados iniciais

```bash
npm run db:migrate
npm run db:seed
```

O seed cria permissões, departamentos, modelos de permissões, meios de pagamento, categorias de despesa e o super administrador (quando `SEED_SUPER_ADMIN_EMAIL` e `SEED_SUPER_ADMIN_PASSWORD` estão definidos). 🎉

Para dados de demonstração em desenvolvimento (pacientes/usuários fictícios):

```bash
npm run db:seed:mock
```

> [!NOTE]
> O `db:seed:mock` é permitido apenas fora de produção. Em desenvolvimento, a senha padrão dos usuários de teste aparece no log do seed.

### 5️⃣ Iniciar a API

```bash
npm run dev
```

- 🧠 API: `http://localhost:3333`
- ❤️ Health check: `http://localhost:3333/health`

Mantenha esse terminal aberto. A API já sobe com os jobs internos.

**Opcional — worker de e-mail** (necessário para envio real de e-mails):

```bash
npm run dev:mail
```

**Opcional — worker de WhatsApp** (em outro terminal):

```bash
npm run dev:whatsapp
```

> [!TIP]
> Para o worker de WhatsApp em desenvolvimento, configure `WHATSAPP_ENABLED="true"` e as chaves `WHATSAPP_OUTBOX_ENCRYPTION_KEY` / `WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY` conforme `.env.example`, além de um Chrome/Chromium disponível. A sessão é conectada lendo o QR Code pela própria interface. 📱

### 6️⃣ Configurar e iniciar o frontend

Em outro terminal, na raiz do projeto:

```bash
cd frontend
npm install
```

Crie o `.env`:

```powershell
# PowerShell
Copy-Item .env.example .env
```

```bash
# Bash
cp .env.example .env
```

Conteúdo padrão:

```env
API_URL=/api
APP_NAME="Vértice"
APP_ROUTE_ROOT="/app"
CLINIC_NAME="Vértice"
CLINIC_ADDRESS="Rua Exemplo, 123 - Centro, Cidade - UF"
```

Inicie o Vite:

```bash
npm run dev
```

Acesse **http://localhost:3000** e faça login com o super administrador criado no seed. 🔑

> [!NOTE]
> No desenvolvimento, `API_URL=/api` usa o proxy do Vite para `http://localhost:3333`. Se alterar a porta da API, ajuste também o proxy em `frontend/vite.config.ts`.

---

## ⚡ Resumo rápido (TL;DR)

Com PostgreSQL e Redis rodando e os `.env` configurados:

```bash
# 🧠 Terminal 1 — API
cd backend
npm install
npm run db:migrate
npm run db:seed
npm run dev

# 🎨 Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

Opcionalmente:

```bash
# 📧 Terminal 3 — worker de e-mail
cd backend && npm run dev:mail

# 💬 Terminal 4 — worker de WhatsApp
cd backend && npm run dev:whatsapp
```

---

## 🔐 Variáveis de ambiente

### 🧠 Backend (`backend/.env`)

Referência completa: [`backend/.env.example`](backend/.env.example). Principais grupos:

| 🧩 Grupo | 🔑 Variáveis principais | 💡 Observações |
| --- | --- | --- |
| 🖥️ Servidor | `NODE_ENV`, `SERVER_PORT`, `FRONTEND_URL`, `CORS_EXTRA_ORIGINS` | `FRONTEND_URL` precisa ser uma URL `http://` ou `https://` |
| 🐘 Banco | `DATABASE_URL`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DATABASE_SSL` | `DB_*` são usados pelo Docker Compose; `DATABASE_URL` pela API |
| 🔐 Auth/segurança | `JWT_SECRET`, `TWO_FACTOR_ENCRYPTION_KEY`, `MAIL_OUTBOX_ENCRYPTION_KEY`, `ACCESS_TOKEN_EXPIRES_AT`, `COOKIE_SAME_SITE` | Chaves com mínimo de 32 caracteres; em produção não use placeholders |
| ⚡ Redis | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS` | API funciona em modo fail-open se o Redis cair, mas cache/rate limit/2FA ficam degradados |
| 📧 E-mail | `SMTP_*`, `MAIL_OUTBOX_ENCRYPTION_KEY`, `MAIL_WORKER_*` | Necessário para o worker de e-mail |
| ☁️ Storage | `STORAGE_DRIVER` (`local` ou `s3`), `STORAGE_LOCAL_DIR`, `S3_*` | S3/R2 opcional; com `s3` os campos `S3_*` são obrigatórios |
| 💬 WhatsApp | `WHATSAPP_ENABLED`, `WHATSAPP_OUTBOX_ENCRYPTION_KEY`, `WHATSAPP_AUTH_DATA_PATH` | `WHATSAPP_ENABLED=true` somente no processo worker |
| 🔌 Integrações opcionais | `AUTENTIQUE_*`, `GEMINI_API_KEY`, `SENTRY_DSN` | Sem as chaves, os recursos correspondentes ficam desabilitados |
| 🌱 Seed | `SEED_SUPER_ADMIN_*` | Usados apenas em `npm run db:seed` / `db:seed:mock` |

### 🎨 Frontend (`frontend/.env`)

| Variável | Descrição | Padrão |
| --- | --- | --- |
| `API_URL` | URL base da API | `/api` |
| `APP_NAME` | Nome exibido na interface e nos PDFs | `Vértice` |
| `APP_ROUTE_ROOT` | Prefixo das rotas autenticadas | `/app` |
| `CLINIC_NAME` | Nome da clínica nos PDFs | `APP_NAME` |
| `CLINIC_ADDRESS` | Endereço nos PDFs | — |

> [!NOTE]
> Somente variáveis com prefixo `APP_`, `CLINIC_` ou `API_` são expostas pelo Vite. Veja `frontend/.env.example`.

---

## 📜 Scripts

### 🧠 Backend (`backend/`)

| Comando | O que faz |
| --- | --- |
| `npm run dev` | 🚀 API em modo desenvolvimento (watch), com jobs internos |
| `npm run dev:mail` | 📧 Worker de e-mail em desenvolvimento |
| `npm run dev:whatsapp` | 💬 Worker de WhatsApp em desenvolvimento |
| `npm run build` | 🏗️ Compila TypeScript (`tsc`), resolve aliases e copia assets |
| `npm start` | ▶️ Executa a API compilada (`dist/src/server.js`) |
| `npm run start:mail` | ▶️ Executa o worker de e-mail compilado |
| `npm run start:whatsapp` | ▶️ Executa o worker de WhatsApp compilado |
| `npm test` | 🧪 Todos os testes (Vitest) |
| `npm run test:watch` | 👀 Testes em modo watch |
| `npm run test:coverage` | 📊 Testes com cobertura |
| `npm run lint` | 🧹 ESLint em `src/` |
| `npm run format` | ✨ Prettier em `src/**/*.ts` |
| `npm run db:generate -- --name nome_da_migration` | 📝 Gera migration a partir dos schemas Drizzle |
| `npm run db:migrate` | 🗄️ Aplica migrations pendentes no banco |
| `npm run db:seed` | 🌱 Seed idempotente (permissões, departamentos, modelos, categorias etc.) |
| `npm run db:seed:mock` | 🎭 Seed com dados fictícios (somente desenvolvimento) |
| `npm run db:studio` | 🔍 Abre o Drizzle Studio para inspecionar o banco |
| `npm run db:push` | ⚠️ Sincroniza schema direto no banco (somente prototipação local) |

### 🎨 Frontend (`frontend/`)

| Comando | O que faz |
| --- | --- |
| `npm run dev` | 🚀 Vite em `http://localhost:3000` (aceita acesso na rede local) |
| `npm run build` | 📦 Build de produção em `frontend/dist` |
| `npm run preview` | 👀 Visualiza o build de produção |
| `npm run lint` | 🧹 `tsc -b --noEmit` + ESLint |
| `npm run lint:fix` | 🔧 ESLint com correção automática |
| `npm run format` | ✨ Formata com Prettier |
| `npm run format:check` | ✅ Verifica formatação |
| `npm test` | 🧪 Todos os testes (Vitest + Testing Library + jsdom) |
| `npm run test:watch` | 👀 Testes em modo watch |
| `npm run test:coverage` | 📊 Testes com cobertura |

---

## 🗄️ Banco de dados e migrations

- Os schemas ficam em `backend/src/database/schemas/` e são agregados em `backend/src/database/schema.ts`.
- As migrations ficam em `backend/drizzle/` e são versionadas no Git.
- O Drizzle Kit usa `backend/drizzle.config.ts` e a variável `DATABASE_URL` do `.env`.

Fluxo recomendado para alterar o banco:

```bash
cd backend
# 1. Edite o schema em src/database/schemas/
# 2. Gere a migration com nome descritivo
npx drizzle-kit generate --name nome_descritivo
# 3. Revise o SQL gerado em drizzle/
# 4. Aplique no banco
npm run db:migrate
# 5. Verifique colisões entre migrations
npx drizzle-kit check
```

> [!WARNING]
> Evite `db:push` em bancos com dados importantes. Prefira migrations versionadas.

### 🔄 Resetar o banco local (apaga os dados)

```bash
cd backend
docker compose down -v
docker compose up -d
npm run db:migrate
npm run db:seed
```

> [!CAUTION]
> `docker compose down -v` remove os volumes do PostgreSQL e do Redis, apagando os dados locais.

---

## 🧪 Testes e qualidade

O projeto usa **Vitest** nos dois lados:

```bash
# 🧠 Backend — testes unitários/integração com repositórios em memória
cd backend
npm test
npm run lint
npm run build

# 🎨 Frontend — testes de componentes/páginas com Testing Library + jsdom
cd frontend
npm test
npm run lint
npm run build
```

- **Backend:** schemas Zod, services, middlewares, rotas e integrações com banco simulado em memória.
- **Frontend:** utilitários, hooks, componentes, páginas, guardas de rota e auditoria.

---

## 🎨 Identidade visual e personalização

- 🖼️ **Logo, favicon e ícones:** siga [`docs/branding.md`](docs/branding.md). Basta adicionar os arquivos em `frontend/src/assets/brand/` (os nomes esperados são detectados automaticamente).
- 🏷️ **Nome da aplicação e da clínica:** variáveis `APP_NAME`, `CLINIC_NAME` e `CLINIC_ADDRESS` no frontend e `CLINIC_NAME` no backend (PDFs).
- 🗂️ **Categorias de despesa padrão e demais dados iniciais:** `backend/src/database/seed.service.ts`.

---

## ☁️ Deploy em produção

O guia completo de produção está em [`docs/deploy/tutorials/README.md`](docs/deploy/tutorials/README.md), incluindo:

- 🖥️ Provisionamento de VPS Ubuntu + Nginx + HTTPS (Cloudflare).
- 🐘⚡ PostgreSQL e Redis com `backend/docker-compose.prod.yml`.
- ⚙️ Serviços `systemd` para API, worker de e-mail e worker de WhatsApp (`docs/deploy/*.service`).
- 💾 Script de backup criptografado do PostgreSQL (`docs/deploy/backup-postgres.sh`).
- 🔁 Deploy contínuo com GitHub Actions ([`ci-cd.md`](docs/deploy/tutorials/ci-cd.md)).
- 📡 Monitoramento e operação ([`monitoramento.md`](docs/deploy/tutorials/monitoramento.md)).
- 🌐 Demonstração com ngrok ([`demo-ngrok.md`](docs/deploy/tutorials/demo-ngrok.md)) e deploy sem domínio ([`deploy-sem-dominio.md`](docs/deploy/tutorials/deploy-sem-dominio.md)).

Checklist mínimo de produção:

- [ ] `NODE_ENV=production` e segredos longos/aleatórios (nunca reutilize os placeholders do `.env.example`).
- [ ] PostgreSQL e Redis acessíveis apenas localmente, com senhas fortes.
- [ ] `DATABASE_SSL`/`DATABASE_SSL_CA` conforme o provedor do banco.
- [ ] SMTP real configurado e **worker de e-mail rodando**.
- [ ] Storage em S3/R2 recomendado para uploads e tomografias.
- [ ] Frontend servido pelo Nginx no mesmo domínio da API (`/api`), com build gerado via `npm run build`.
- [ ] Executar migrations (`npm run db:migrate`) antes de subir a API.
- [ ] Configurar backup do PostgreSQL e monitoramento (Sentry/logs).

---

## 🛟 Solução de problemas comuns

| 🚨 Sintoma | 🔎 Causa provável / solução |
| --- | --- |
| API encerra ao iniciar com erro de banco | `DATABASE_URL` inválida ou PostgreSQL fora do ar. Verifique `docker compose ps` e o `.env`. |
| API loga aviso de Redis e segue rodando | Redis indisponível; a API inicia em modo fail-open, mas cache, rate limit e 2FA podem ficar degradados. Suba o Redis. |
| Erro de validação de variáveis de ambiente (Zod) | Faltou alguma variável obrigatória ou uma chave tem menos de 32 caracteres. Compare com `backend/.env.example`. |
| Não consigo fazer login após o seed | `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` não estavam definidos. Defina e rode `npm run db:seed` novamente. |
| E-mails não são enviados | O worker de e-mail não está rodando (`npm run dev:mail`) ou o SMTP não está configurado. |
| WhatsApp não conecta | Worker parado, `WHATSAPP_ENABLED` diferente de `true`, chave de outbox ausente ou Chrome/Chromium indisponível. |
| Frontend não encontra a API | API não está na porta `3333` ou `API_URL`/proxy do Vite estão diferentes. Em desenvolvimento mantenha a API em `3333`. |
| Porta 3000 ou 3333 em uso | Encerre o processo anterior ou ajuste a porta da API (`SERVER_PORT`) e o proxy em `frontend/vite.config.ts`. |
| Alterações não aparecem após mudar código | Verifique erros no terminal do Vite/tsx e, em último caso, reinicie o dev server. |

---

## 📚 Documentação adicional

- 🧠 [`backend/README.md`](backend/README.md) — notas técnicas do backend.
- 🔐 [`backend/.env.example`](backend/.env.example) — todas as variáveis de ambiente do backend.
- 🎨 [`frontend/README.md`](frontend/README.md) — detalhes da SPA e padrões do frontend.
- 🖼️ [`docs/branding.md`](docs/branding.md) — logo, favicon e identidade visual.
- ☁️ [`docs/deploy/tutorials/README.md`](docs/deploy/tutorials/README.md) — guia completo de deploy em produção.

---

<p align="center">Feito com 💙 para clínicas que querem sair do papel e cuidar de tudo em um só lugar. 🩺✨</p>
