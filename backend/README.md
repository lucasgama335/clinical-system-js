# API Backend - TypeScript & Express

Este projeto é um boilerplate de API robusto desenvolvido em **Node.js** com **TypeScript** e **Express**, estruturado com base em princípios de Arquitetura Limpa, Domain-Driven Design (DDD) leve e foco rigoroso em segurança, resiliência e testabilidade.

---

## 🚀 Tecnologias e Stack

- **Linguagem:** TypeScript
- **Framework HTTP:** Express
- **Banco de Dados & ORM:** PostgreSQL com **Drizzle ORM**
- **Validação de Dados:** Zod
- **Segurança & Criptografia:** Argon2 (hashing de senhas), JSON Web Token (JWT) e Crypto (SHA-256 para hash de tokens de sessão)
- **Cache & Rate Limiting:** Redis (via ioredis) com estratégia de **Fail-Open** (fallback automático em memória)
- **Observabilidade & Logs:** Pino (com rotação diária de logs e tarja de segurança contra vazamento de dados sensíveis) e Sentry
- **Testes:** Vitest com repositórios em memória (_In-Memory Repositories_)

---

## 🛡️ Arquitetura e Padrões de Segurança

- **Anti-Timing Attack:** Mitigação contra ataques de enumeração de e-mails em rotas sensíveis (como registro e recuperação de senha), executando o custo computacional do hash de forma incondicional.
- **Rate Limiting em Camadas:** Proteção contra força bruta em rotas críticas (Login, Refresh Token, Recuperação de Senha, Confirmação de E-mail) aplicando limites tanto por Endereço IP quanto por Conta de E-mail/ID de Usuário.
- **Gestão de Sessões & Refresh Tokens:** Rotação de tokens de atualização com janela de tolerância (_grace period_) para detecção de reuso malicioso e suporte a revogação global ou seletiva de dispositivos.
- **Controle de Acesso Baseado em Permissões (RBAC):** Sistema granular de permissões atreladas diretamente aos usuários ou herdadas via departamentos, otimizado com cache em Redis e padrão _fail-open_.

---

## 📁 Estrutura do Projeto

```text
src/
├── @types/                 # Extensões de tipagens globais do Express (ex: Request user)
├── common/
│   ├── app.ts              # Configuração central do Express, Sentry e Middlewares globais
│   ├── composition-root.ts # Injeção de dependências e instâncias globais de infra
│   ├── exceptions/         # Tratamento customizado de Erros Operacionais (AppError)
│   ├── http/               # Middlewares (Auth, Permissões, Validação Zod, Rate Limiter, Error Handler)
│   ├── infra/              # Provedores externos (Hash, Token, Redis, Geolocation, UserAgent, Sentry)
│   ├── schemas/            # Schemas utilitários globais (Paginação, UUID params)
│   └── utils/              # Funções utilitárias (Logger, Sanitizadores, Simulação de delay)
├── database/
│   ├── index.ts            # Conexão com o Pool do PostgreSQL e Drizzle
│   ├── repositories.ts     # Centralização de instâncias dos repositórios do banco
│   └── schema.ts           # Definição das tabelas relacionais e enums do Drizzle
├── env/                    # Validação estrita de variáveis de ambiente com Zod
├── modules/                # Módulos de Domínio (Authentication, Users, Departments, Permissions, UserAccess)
├── routes.ts               # Hub centralizador e unificado de rotas da API
└── server.ts               # Inicialização da aplicação e verificação de saúde do banco
```

## 📧 E-mails e templates

A arquitetura de e-mails (fila transacional na `mail_outbox`, worker dedicado `clinical-mail`, layout MJML compartilhado, sanitização allowlist, templates transacionais e e-mail alternativo dos modelos do WhatsApp) está documentada em [`docs/email-templates.md`](../docs/email-templates.md).

Em desenvolvimento, rode a API e o worker de e-mail em processos separados:

```bash
npm run dev
npm run dev:mail
```

## ⚙️ Variáveis de Ambiente

Crie um arquivo .env na raiz do projeto com base nas validações definidas em src/env/index.ts:

```
# SERVER
NODE_ENV='development'
SERVER_PORT='3333'
TRUST_PROXY_HOPS=''
FRONTEND_URL='http://127.0.0.1'

# LOG
LOG_LEVEL='info'
SENTRY_DSN='YOUR_SENTRY_URL'
SENTRY_TRACES_SAMPLE_RATE= # Opcional. Se não definida, usa 0.2 em produção e 1.0 nos demais ambientes.

# AUTHENTICATION CONFIG
AUTH_ROUTE_PREFIX='/api/auth'
COOKIE_SAME_SITE='strict'
DUMMY_HASH = 'GENERATE_A_HASH_WITH_ARGON2_AND_PUT_HERE'
GRACE_PERIOD_SECONDS = '20'

# DATABASE
DATABASE_URL='postgresql://postgres:user@password:port/db_name'

# CRIPTOGRAFIA
JWT_SECRET='YOUR_JWT_SECRET'
ACCESS_TOKEN_EXPIRES_AT='15m'
REFRESH_TOKEN_EXPIRES_AT=7
RESET_PASSWORD_TOKEN_EXPIRES_AT='30m'

# REDIS
REDIS_HOST='localhost'
REDIS_PORT='6379'
REDIS_PASSWORD=''
```

## 🧪 Rodando os Testes

O projeto conta com uma suíte de testes unitários desenvolvida com Vitest, utilizando implementações em memória para garantir isolamento, rapidez e ausência de efeitos colaterais externos:

```
# Executar todos os testes unitários da aplicação
npm run test

# Executar testes em modo watch
npm run test:watch
```

## 🧩 Gerador de Módulos

Para acelerar a criação de novos módulos seguindo a estrutura padrão do projeto (rotas, controller, service, repositório Drizzle/in-memory, schemas Zod, limiters e testes), utilize o gerador CLI:

```bash
npm run gen:module -- nome-do-modulo
```

Exemplo: `npm run gen:module -- medical-records` cria automaticamente toda a árvore em `src/modules/medical-records/`. Ao final, basta registrar a rota gerada em `src/routes.ts`.

## 🚦 Como Executar o Projeto

```
# Instalar as dependências do projeto
npm install

# Iniciar o servidor em ambiente de desenvolvimento
npm run dev
```

## 🚦 Como Fazer Reset do Banco (DOCKER)

```
docker compose down -v
docker compose up -d

npm run db:generate --name initial_schema #se não houver nenhum schema em drizzle/ (CREATE EXTENSION IF NOT EXISTS pg_trgm; no topo do schema, pois o Drizzle não gera CREATE EXTENSION automaticamente)
npm run db:migrate
npm run db:push #para novas modificações, não para criação do 0
npm run db:seed
npm run db:studio
```

## 🚦 Como Fazer Dump do Projeto

```
# Completo em um único arquivo (geralmente vai haver truncamento, prefira em partes)
npx dumpall src/ -o ../context-backend-prod.xml --format xml -e "**/*.md" -e "**/*.spec.ts" -e "**/*.test.ts" -e "**/tests/**"

# Em Partes
npx dumpall drizzle .env.example docker-compose.yml drizzle.config.ts package.json tsconfig.json vitestconfig.mts src/instrument.ts src/routes.ts src/server.ts src/env -o ../context-backend-full-part1.xml --format xml -e "**/*.md" --tokens
npx dumpall src/@types src/common src/database -o ../context-backend-full-part2.xml --format xml -e "**/*.md" --tokens
npx dumpall src/modules/authentication -o ../context-backend-full-part3.xml --format xml -e "**/*.md" --tokens
npx dumpall src/modules/audit-logs src/modules/consents -o ../context-backend-full-part4.xml --format xml -e "**/*.md" --tokens
npx dumpall src/modules/users src/modules/user-access -o ../context-backend-full-part5.xml --format xml -e "**/*.md" --tokens
npx dumpall src/modules/departments src/modules/permissions -o ../context-backend-full-part6.xml --format xml --tokens
npx dumpall src/modules/patients -o ../context-backend-full-part7.xml --format xml --tokens

Via GitHub
$env:GITHUB_TOKEN="TOKEN_HERE"
set GITHUB_TOKEN=TOKEN_HERE

npx dumpall https://github.com/lucasgama335/boilerplate_api_node -o context-backend.xml --format xml
npx dumpall https://github.com/lucasgama335/boilerplate_api_node -o context-backend.xml --format xml -e "**/*.md" -e "**/*.spec.ts" -e "**/*.test.ts" -e "**/tests/**"

npx repomix --style xml --remove-comments --remove-empty-lines --ignore "**/*.spec.ts,**/tests/**,drizzle/meta/**,drizzle/*.sql" -o codebase-backend.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts,vitest.config.*,jest.config.*" -o context-backend-tests.xml

# Por Partes
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/@types/**,src/common/**,src/database/**,src/env/**,src/instrument.ts,src/routes.ts,src/server.ts,src/workers/**" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-01.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/modules/authentication/**,src/modules/consents/**,src/modules/audit-logs/**" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-02.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/modules/patients/anthropometry/**,src/modules/patients/clinical-evolutions/**,src/modules/patients/clinical-profile/**,src/modules/patients/clinical-documents/**,src/modules/patients/shared/**,src/modules/patients/patients.composition.ts,src/modules/patients/patients.limiters.ts,src/modules/patients/patients.routes.ts" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-03.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/modules/patients/grants/**,src/modules/patients/odontogram/**,src/modules/patients/registration/**,src/modules/patients/timeline/**" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-04.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/modules/appointments/**, src/modules/departments/**,src/modules/permissions/**,src/modules/user-access/**,src/modules/users/**" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-05.xml
npx repomix --style xml --remove-comments --remove-empty-lines --include "src/modules/financial/**" --ignore "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts" -o dumps/backend-06.xml

#Testes
npx repomix --style xml --remove-comments --remove-empty-lines --include "**/*.spec.ts,**/*.test.ts,**/tests/**,**/in-memory-*.ts,vitest.config.*" -o backend-06-tests.xml
```
