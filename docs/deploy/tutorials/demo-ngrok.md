# Guia de Demonstração Local para Cliente (usando ngrok, sem VPS)

Este guia mostra como deixar a aplicação rodando no **seu próprio computador** e gerar um link HTTPS seguro (`https://...ngrok-free.app`) para apresentar o sistema ao vivo para um cliente — **sem precisar contratar VPS nem configurar Cloudflare R2**.

Todos os comandos e configurações abaixo têm comentários explicando o que cada linha faz.

---

## 1. Visão Geral (Como funciona com apenas 1 túnel ngrok)

```mermaid
flowchart LR
    Cliente["Navegador do Cliente"] -->|"HTTPS"| Ngrok["ngrok (túnel público)"]
    Ngrok -->|"http://localhost:3000"| Vite["Frontend Vite (:3000)<br/>Proxy automático de /api"]
    Vite -->|"/api -> http://localhost:3333"| API["Backend API (:3333)"]
    API --> PG[("Docker local: PostgreSQL")]
    API --> Redis[("Docker local: Redis")]
    API --> Local["Storage local<br/>(backend/storage/uploads)"]
```

### Por que precisamos de apenas 1 túnel (porta `3000`)?
O [vite.config.ts](../../frontend/vite.config.ts) já possui um proxy interno configurado:
```ts
server: {
    proxy: {
        '/api': { target: 'http://localhost:3333', changeOrigin: true },
    },
}
```
Ou seja: **o cliente acessa só a URL do ngrok**, que aponta para o Vite na porta `3000`. Quando a interface chama `/api/...`, o próprio Vite repassa a requisição para o backend na porta `3333`. Assim:
- Frontend e API ficam **no mesmo domínio HTTPS** (cookies `COOKIE_SAME_SITE="strict"` funcionam sem dor de cabeça);
- Você **não** precisa pagar plano do ngrok para abrir dois túneis.

---

## 2. Pré-requisitos

1. **Docker Desktop** instalado e aberto no Windows (para rodar PostgreSQL e Redis locais).
2. **Node.js** instalado (o mesmo que você já usa para desenvolver o projeto).
3. **Conta gratuita no [ngrok.com](https://ngrok.com)** (a conta grátis dá direito a **1 domínio estático gratuito**, ideal para a URL não mudar toda vez que você reiniciar o túnel).

---

## 3. Passo a Passo (Windows / PowerShell)

### Etapa 1 — Instalar e autenticar o ngrok

Abra o PowerShell no seu computador:
```powershell
# Instala o ngrok oficialmente pelo gerenciador de pacotes do Windows (winget)
winget install Ngrok.Ngrok
```
*(Se o `winget` não estiver disponível, baixe o `.zip` em `https://ngrok.com/download`, extraia `ngrok.exe` em uma pasta e rode os comandos de lá.)*

Depois feche e abra o PowerShell novamente, entre no painel do ngrok (**Your Authtoken**) e copie seu token:
```powershell
# Confirma se o ngrok foi instalado e está reconhecido no terminal
ngrok version

# Salva o seu token pessoal no computador (só precisa fazer isso uma única vez)
ngrok config add-authtoken SEU_AUTHTOKEN_AQUI
```

> [!TIP]
> **Opcional recomendado — pegar seu domínio estático gratuito:**
> No painel do ngrok, vá em **Domains → New Domain** (ou **Claim free static domain**). Você ganhará um endereço fixo como `meu-app-demo.ngrok-free.app`.

---

### Etapa 2 — Liberar o domínio do ngrok no Vite (`frontend/vite.config.ts`)

**Por quê?** Por segurança, o Vite bloqueia acessos vindos de domínios desconhecidos com o erro:
`Blocked request. This host ("...ngrok-free.app") is not allowed.`

Abra [frontend/vite.config.ts](../../frontend/vite.config.ts) e adicione a linha `allowedHosts` dentro de `server: { ... }`:
```ts
        server: {
            // Permite que o servidor de dev do Vite aceite requisições vindas dos domínios do ngrok
            allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io'],
            proxy: {
                // Encaminha todas as chamadas /api para o backend rodando localmente na porta 3333
                '/api': { target: 'http://localhost:3333', changeOrigin: true },
            },
        },
```

> [!NOTE]
> A configuração `server.allowedHosts` vale **apenas para o modo de desenvolvimento (`npm run dev`)**. Ela não afeta o build de produção (`npm run build`) servido pelo Nginx na VPS.

---

### Etapa 3 — Subir Banco, Redis e dados fictícios de demonstração

No PowerShell (na pasta do projeto):
```powershell
# Entra na pasta do backend
cd backend

# Sobe os containers locais do PostgreSQL e do Redis em segundo plano ("-d" = detached)
docker compose up -d

# Aplica todas as migrations no banco local (cria/atualiza tabelas e índices)
npm run db:migrate

# (Opcional) Popula o banco com dados fictícios realistas para a apresentação ao cliente
# Use "npm run db:seed" se quiser apenas o básico + Super Admin sem pacientes mockados
npm run db:seed:mock
```

> [!WARNING]
> **Nunca use dados reais de pacientes** em uma demonstração local via ngrok! Utilize apenas dados fictícios (`db:seed:mock`).

---

### Etapa 4 — Iniciar o túnel ngrok na porta `3000`

Abra um **novo terminal** (vamos chamá-lo de **Terminal 3 — ngrok**) e execute **apenas uma** das opções abaixo:

```powershell
# Opção A: URL temporária dinâmica (muda toda vez que você fechar e abrir o ngrok)
ngrok http 3000

# Opção B: URL fixa gratuita (troque pelo domínio que você criou no painel do ngrok)
ngrok http --url=meu-app-demo.ngrok-free.app 3000
```

Na tela do ngrok, procure a linha **`Forwarding`** e copie a URL HTTPS (sem barra `/` no final), por exemplo:
```text
https://meu-app-demo.ngrok-free.app
```
**Deixe esse terminal aberto durante toda a demonstração.**

---

### Etapa 5 — Liberar a URL do ngrok no `.env` do Backend (OBRIGATÓRIO!)

**Por quê?** O backend tem o middleware de segurança `ensureTrustedOriginMiddleware` ([ensure-trusted-origin-middleware.ts](../../backend/src/common/http/middlewares/ensure-trusted-origin-middleware.ts)) que **bloqueia com erro 403** qualquer ação (`POST`, `PUT`, `PATCH`, `DELETE` — incluindo login!) vinda de uma URL que não esteja autorizada no `.env`.

Abra `backend/.env` e ajuste estas linhas:
```dotenv
# Mantém em modo desenvolvimento (desabilita exigências rígidas de SSL/Redis de produção)
NODE_ENV="development"

# Salva arquivos enviados (avatares/anexos) no disco local — não precisa de Cloudflare R2 na demo
STORAGE_DRIVER="local"

# 1 = avisa o Express que existe 1 proxy na frente (o ngrok) para identificar o IP corretamente
TRUST_PROXY_HOPS=1

# Mantém seu acesso local funcionando normalmente em http://localhost:3000
# (Dica: se for demonstrar links de e-mail como "Esqueci minha senha", coloque a URL HTTPS do ngrok aqui!)
FRONTEND_URL="http://localhost:3000"

# Libera a URL HTTPS exata do ngrok no CORS e na validação de origem (sem "/" no final!)
CORS_EXTRA_ORIGINS="https://meu-app-demo.ngrok-free.app"

# Deixe "false" se não precisar disparar mensagens reais de WhatsApp durante a demonstração
WHATSAPP_ENABLED="false"
```

*(Se você quiser também demonstrar envio de WhatsApp com segurança em modo desenvolvimento, defina `WHATSAPP_ENABLED="true"` e preencha `WHATSAPP_TEST_ALLOWED_NUMBERS` com o seu número/número do cliente para que o worker bloqueie qualquer outro destinatário.)*

> [!TIP]
> **Dica sobre cookies:** Com `FRONTEND_URL="http://localhost:3000"`, `shouldUseSecureCookies()` fica `false`, então o login funciona tanto em `localhost:3000` quanto em `https://...ngrok-free.app`. Se você trocar `FRONTEND_URL` para a URL `https://` do ngrok, o cookie passa a usar `Secure: true`, que funciona normalmente no túnel HTTPS.

---

### Etapa 6 — Subir Backend e Frontend na ordem correta

Deixe **3 terminais abertos** ao mesmo tempo:

**Terminal 1 — Backend API (ligar primeiro):**
```powershell
# Entra na pasta do backend
cd backend

# Sobe a API em modo dev com reload automático (porta 3333)
npm run dev
```
Confirme em outro terminal (ou no navegador) que `http://localhost:3333/health` responde `200`.

**Terminal 2 — Frontend Vite (ligar depois do backend):**
```powershell
# Entra na pasta do frontend
cd frontend

# Sobe o servidor Vite na porta 3000 (já com o proxy /api para a porta 3333)
npm run dev
```

**Terminal 3 — ngrok:**
Já está rodando (`ngrok http 3000`).

---

### Etapa 7 — Enviar o link para o cliente e acompanhar

1. Envie a URL HTTPS do ngrok para o cliente (ex.: `https://meu-app-demo.ngrok-free.app`).
2. **Avise o cliente sobre a tela inicial do plano grátis do ngrok:** na primeira vez que ele abrir o link, aparecerá uma tela de aviso do próprio ngrok com o botão azul **"Visit Site"**. Basta clicar nesse botão para entrar normalmente no sistema.
3. *(Opcional)* No seu computador, abra **`http://127.0.0.1:4040`** — é o painel local do ngrok onde você vê todas as requisições passando em tempo real (útil para diagnosticar qualquer erro ao vivo).

---

## 4. Segurança e Encerramento Após a Reunião

1. **Assim que terminar a apresentação**, vá no **Terminal 3 (ngrok)** e pressione **`Ctrl + C`**. Isso fecha imediatamente o acesso externo ao seu computador.
2. Opcionalmente, pare o Frontend e o Backend com `Ctrl + C` nos Terminais 1 e 2.
3. Antes de subir código para o repositório Git, se quiser manter o `vite.config.ts` limpo, remova a linha `allowedHosts` (embora ela não afete o build de produção).
4. **Lembre-se:** no seu computador, mantenha o `STORAGE_DRIVER="local"` apenas para demo/dev e **nunca** exponha suas credenciais de produção no `.env` local.

---

## 5. Solução Rápida de Problemas

| Erro / Sintoma | Causa mais comum | Como resolver |
| :--- | :--- | :--- |
| **`Blocked request. This host (...) is not allowed`** | Falta `allowedHosts` no `frontend/vite.config.ts` | Adicione `allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io']` em `server:` e reinicie `npm run dev` no frontend. |
| **`403 — Origem da requisição não autorizada`** (ao logar ou salvar) | URL do ngrok não está em `CORS_EXTRA_ORIGINS` ou tem `/` no final | Confira `CORS_EXTRA_ORIGINS="https://..."` em `backend/.env` (sem barra no final) e **reinicie o Terminal 1 (backend)**. |
| **`502 Bad Gateway` ou erro ao carregar dados `/api`** | Backend não está rodando na porta `3333` ou Docker está parado | Confira se `docker compose up -d` está ativo e se o Terminal 1 (`npm run dev`) não caiu. |
| **Login funciona, mas cai ao atualizar (F5)** | Divergência entre a URL aberta e `FRONTEND_URL`/`CORS_EXTRA_ORIGINS` | Garanta que você e o cliente acessem exatamente a URL HTTPS do ngrok cadastrada no `.env` (sem misturar `http` e `https`). |
| **Tela "ERR_NGROK_3200" (Tunnel offline)** | O Terminal 3 (ngrok) foi fechado ou o PC entrou em suspensão | Rode `ngrok http 3000` novamente e evite deixar o notebook suspender durante a chamada. |
| **Demora no primeiro carregamento (tomografias/arquivos grandes)** | Upload/download passando pela internet residencial + túnel ngrok | Normal em demo local; em produção na VPS + Cloudflare R2 é muito mais rápido. |
