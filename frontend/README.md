# 🎨 Clinical System — Frontend

> ✨ **A cara do Clinical System:** uma SPA rápida, acessível e cheia de recursos para cuidar de pacientes, agenda, financeiro e muito mais.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router-8-CA4245?logo=reactrouter&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)
![Vitest](https://img.shields.io/badge/Testes-Vitest-6E9F18?logo=vitest&logoColor=white)

Interface web do **Clinical System**, uma SPA (Single Page Application) em React + TypeScript + Vite para gestão clínica: pacientes, prontuário, agenda, financeiro, despesas, avisos, tomografias DICOM, WhatsApp, métricas e administração.

> 🏠 **Visão geral do projeto completo, backend e guia rápido:** [`README.md`](../README.md) na raiz.

---

## 🧭 Sumário

- [🧰 Stack](#-stack)
- [🗂️ Estrutura](#-estrutura)
- [✅ Pré-requisitos](#-pré-requisitos)
- [🚀 Como rodar localmente](#-como-rodar-localmente)
- [🔐 Variáveis de ambiente](#-variáveis-de-ambiente)
- [📜 Scripts](#-scripts)
- [✨ Funcionalidades por área](#-funcionalidades-por-área)
- [🏗️ Arquitetura e padrões do frontend](#-arquitetura-e-padrões-do-frontend)
- [📦 Build e deploy](#-build-e-deploy)
- [🧪 Testes e qualidade](#-testes-e-qualidade)
- [🛟 Solução de problemas](#-solução-de-problemas)
- [📚 Documentação relacionada](#-documentação-relacionada)

---

## 🧰 Stack

- ⚛️ **React 19** + **TypeScript**
- ⚡ **Vite 8** (dev server e build)
- 🎨 **Tailwind CSS 4** (estilos)
- 🧭 **React Router 8** (rotas e proteção de acesso)
- 🔄 **TanStack Query 5** (cache e estado assíncrono)
- 🐻 **Zustand 5** (estado global da UI e autenticação)
- 📝 **React Hook Form + Zod** (formulários e validação)
- 🌐 **Axios** (cliente HTTP)
- 🎬 **Motion** (animações), 📊 **Recharts** (gráficos), 🧊 **Three.js + Cornerstone3D** (odontograma 3D e visualizador DICOM), ✍️ **TipTap** (editores de texto)
- 🎯 **lucide-react** (ícones)
- 🧪 **Vitest + Testing Library + jsdom** (testes)

---

## 🗂️ Estrutura

```text
frontend/
├── src/
│   ├── app/
│   │   ├── layout/          # DashboardLayout, Sidebar, Topbar e navegação
│   │   ├── providers/       # providers globais (QueryClient, tema, sessão)
│   │   └── router/          # rotas, guardas (ProtectedRoute/PermissionRoute) e títulos
│   ├── features/            # código por domínio de negócio
│   │   ├── appointments/
│   │   ├── audit-logs/
│   │   ├── auth/
│   │   ├── consents/
│   │   ├── dashboard/
│   │   ├── dental-followups/
│   │   ├── departments/
│   │   ├── financial/       # financeiro, repasses, configurações e despesas
│   │   ├── metrics/
│   │   ├── notices/
│   │   ├── patients/
│   │   ├── permissions/
│   │   ├── profile/
│   │   ├── queue-panel/
│   │   ├── seasonal/
│   │   ├── uploads/
│   │   ├── users/
│   │   └── whatsapp/
│   ├── shared/
│   │   ├── api/             # apiClient Axios, interceptors, QueryClient
│   │   ├── components/      # componentes reutilizáveis (Button, Modal, FormFields, etc.)
│   │   ├── config/          # config de app, branding e constantes
│   │   ├── hooks/           # hooks utilitários
│   │   ├── stores/          # stores Zustand
│   │   ├── types/           # tipos compartilhados
│   │   ├── utils/           # utilitários (datas, máscaras, cn, etc.)
│   │   └── validations/     # schemas Zod compartilhados
│   ├── assets/              # imagens, logos, modelos 3D
│   └── test/                # setup dos testes (jest-dom e polyfills do jsdom)
├── public/                  # arquivos estáticos e service worker (PWA)
├── .env.example             # variáveis de ambiente suportadas
├── vite.config.ts           # configuração do Vite e proxy de desenvolvimento
├── vitest.config.mts        # configuração dos testes
└── package.json
```

Cada feature costuma conter:

- 🌐 `api/` — hooks de consulta/mutação e query keys;
- 🛡️ `schemas/` — schemas Zod de request/response;
- 🧩 `components/` — componentes da feature;
- 📄 `pages/` — telas;
- 🛠️ `utils/` e `types/` — regras puras e tipos;
- 🧪 `tests/` ou `*.spec.ts(x)` — testes.

---

## ✅ Pré-requisitos

- 🟢 Node.js LTS recente (recomendado 22+; validado com Node 24) e npm.
- 🧠 Backend do Clinical System rodando em `http://localhost:3333` para o funcionamento completo em desenvolvimento (o Vite faz proxy de `/api` para essa porta).

---

## 🚀 Como rodar localmente

### 1️⃣ Instalar dependências

```bash
cd frontend
npm install
```

### 2️⃣ Configurar o `.env`

```powershell
# PowerShell
Copy-Item .env.example .env
```

```bash
# Bash
cp .env.example .env
```

Valores padrão:

```env
API_URL=/api
APP_NAME="Vértice"
APP_ROUTE_ROOT="/app"
CLINIC_NAME="Vértice"
CLINIC_ADDRESS="Rua Exemplo, 123 - Centro, Cidade - UF"
```

### 3️⃣ Subir a API

Em outro terminal, siga o [`README.md` do backend](../backend/README.md). Em resumo:

```bash
cd backend
docker compose up -d
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

### 4️⃣ Iniciar o frontend

```bash
npm run dev
```

Acesse **http://localhost:3000**. 🎉

> [!TIP]
> O Vite está configurado com `--host=0.0.0.0` e porta `3000`, permitindo também acesso pela rede local.

---

## 🔐 Variáveis de ambiente

> [!IMPORTANT]
> Somente variáveis com prefixo `APP_`, `CLINIC_` ou `API_` são expostas pelo Vite (configuração `envPrefix` em `vite.config.ts`).

| Variável | Descrição | Padrão |
| --- | --- | --- |
| `API_URL` | URL base da API. Em desenvolvimento `/api` é proxiado para `http://localhost:3333`; em produção pode ser `/api` no mesmo domínio ou URL absoluta da API | `/api` |
| `APP_NAME` | Nome da aplicação exibido na interface, no título das páginas e nos PDFs | `Vértice` |
| `APP_ROUTE_ROOT` | Prefixo das rotas internas autenticadas | `/app` |
| `CLINIC_NAME` | Nome da clínica exibido nos PDFs | `APP_NAME` |
| `CLINIC_ADDRESS` | Endereço da clínica exibido nos PDFs | — |

> 💡 Em produção recomenda-se servir frontend e API no mesmo domínio (ex.: `https://app.suaclinica.com.br` com Nginx fazendo proxy de `/api`), evitando problemas de CORS e cookies de sessão.

---

## 📜 Scripts

| Comando | Descrição |
| --- | --- |
| `npm run dev` | 🚀 Inicia o Vite em `http://localhost:3000` |
| `npm run build` | 📦 Gera o build de produção em `dist/` |
| `npm run preview` | 👀 Serve o build de produção localmente para conferência |
| `npm run lint` | 🧹 Executa `tsc -b --noEmit` + ESLint |
| `npm run lint:fix` | 🔧 ESLint com correção automática |
| `npm run format` | ✨ Formata o projeto com Prettier |
| `npm run format:check` | ✅ Verifica formatação |
| `npm test` | 🧪 Executa todos os testes (Vitest) |
| `npm run test:watch` | 👀 Testes em modo watch |
| `npm run test:coverage` | 📊 Testes com cobertura |

---

## ✨ Funcionalidades por área

- 🔐 **Autenticação e segurança:** login, 2FA, recuperação de senha, confirmação de e-mail, aceite de termos/consentimentos (LGPD), logout sincronizado entre abas e refresh token em cookie HttpOnly.
- 🧑‍⚕️ **Pacientes e prontuário:** cadastro, linha do tempo, perfil clínico, evoluções, documentos clínicos, assinatura digital, arquivos, orçamentos/contratos, odontograma 2D/3D, antropometria e tomografias DICOM.
- 📅 **Agenda e atendimento:** calendário, gestão de agendamentos, sala de espera, painel de TV e confirmação pública de consulta.
- 💰 **Financeiro:** caixa/lançamentos, comandas, meios de pagamento, comissões, repasses, despesas/contas a pagar, despesas recorrentes, clientes/fornecedores, categorias de despesa e fluxo de caixa.
- 🛠️ **Administração:** usuários, departamentos, permissões, modelos de permissões, auditoria e acesso por departamento.
- 📣 **Comunicação e gestão:** notificações/avisos (com bloqueio de tela cheia para avisos bloqueantes), FollowUp Odontológico, métricas, dashboards, WhatsApp (conexão, automações, modelos, campanhas e histórico) e melhorias de texto com IA.

---

## 🏗️ Arquitetura e padrões do frontend

- 🧩 **Estrutura por feature:** cada domínio concentra API, schemas, componentes, páginas e utilitários em `src/features/<dominio>`.
- 🛡️ **Contrato da API:** as respostas são validadas com Zod na borda (camada de API) antes de chegarem aos componentes.
- 🔄 **Estado assíncrono:** TanStack Query com query keys por feature (ex.: `src/features/<dominio>/api/*Keys.ts`), invalidação após mutações e refetch quando necessário.
- 🔑 **Autenticação:** o access token fica no store de auth; o refresh token usa cookie HttpOnly. O `apiClient` renova o token automaticamente em 401 e trata eventos de consentimento/aviso bloqueante.
- 🚧 **Guardas de rota:**
  - `ProtectedRoute` valida sessão, e-mail confirmado, consentimentos e avisos bloqueantes;
  - `PermissionRoute` valida permissões via `useMyPermissions` (`can`, `canAll`, `canAny`).
- 👀 **Permissões na UI:** componentes e itens de navegação são exibidos conforme as permissões do usuário (`src/app/layout/dashboardNav.ts`).
- 📝 **Formulários:** React Hook Form + Zod, com componentes compartilhados de `FormFields`, `Modal`, `Button`, `Switch`, etc.
- 🎨 **Identidade visual:** logo, favicon e imagens detectados em `src/assets/brand/`; detalhes em [`docs/branding.md`](../docs/branding.md). Temas sazonais e tema claro/escuro também são suportados.
- ♿ **Acessibilidade:** foco em labels, `aria-*`, navegação por teclado em menus/modais e estados de carregamento/erro/vazio.

---

## 📦 Build e deploy

```bash
npm run build
```

O build gera arquivos estáticos em `frontend/dist/`, que devem ser servidos pelo Nginx (ou outro servidor estático) com fallback de SPA para `index.html`.

Em produção:

- 🖥️ O frontend não precisa de processo Node rodando.
- 🌐 Preferencialmente sirva frontend e API no mesmo domínio, com Nginx encaminhando `/api` para o backend (`127.0.0.1:3333`).
- 🔧 Ajuste `API_URL` caso a API fique em outra origem.

O guia completo de deploy (Nginx, HTTPS, systemd, CI/CD, monitoramento) está em [`docs/deploy/tutorials/README.md`](../docs/deploy/tutorials/README.md).

---

## 🧪 Testes e qualidade

```bash
npm test
npm run lint
npm run build
```

- 🧪 **Vitest** com ambiente `jsdom` e setup em `src/test/setup.ts` (jest-dom + polyfills de `matchMedia`, `ResizeObserver`, `IntersectionObserver` etc.).
- 🧩 **Testing Library** para componentes e páginas, com foco em comportamento acessível (roles/labels).
- 📁 Testes ficam próximos das features (`utils/tests`, `components/tests`, `pages/tests`, `app/**/tests`).

---

## 🛟 Solução de problemas

| 🚨 Sintoma | 🔎 Causa provável / solução |
| --- | --- |
| Erros de rede ao carregar dados | Backend não está rodando em `http://localhost:3333` ou `API_URL` está diferente do proxy do Vite. |
| Variável de ambiente não aparece no código | Use apenas prefixos `APP_`, `CLINIC_` ou `API_` e reinicie o `npm run dev`. |
| Tela desatualizada após alterações | Verifique erros no terminal do Vite e, se necessário, reinicie o dev server para limpar cache/HMR. |
| Erro de CORS em produção | Sirva frontend/API no mesmo domínio via Nginx ou configure `CORS_EXTRA_ORIGINS` no backend e `API_URL` no frontend. |
| Página em branco após deploy | Verifique se o servidor estático faz fallback de SPA para `index.html` e se o build foi gerado em `dist/`. |
| Login/sessão não persiste | Confirme `COOKIE_SAME_SITE`, HTTPS e configuração de cookies no backend/proxy. |

---

## 📚 Documentação relacionada

- 🏠 [`README.md`](../README.md) — visão geral do projeto e guia rápido.
- 🧠 [`README.md` do backend](../backend/README.md) — API, banco, workers e variáveis de ambiente.
- 🖼️ [`docs/branding.md`](../docs/branding.md) — logo, favicon e identidade visual.
- ☁️ [`docs/deploy/tutorials/README.md`](../docs/deploy/tutorials/README.md) — deploy em produção.

---

<p align="center">UI bonita, build rápido e zero tela branca! 🎨⚡</p>
