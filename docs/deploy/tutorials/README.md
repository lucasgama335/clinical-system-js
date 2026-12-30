# Guia de Deploy em Produção — VPS Ubuntu (Nativo + Docker para Banco/Redis + Cloudflare R2)

Este guia foi elaborado a partir da análise real do código da aplicação (**Clinical System**) para rodar em uma VPS Ubuntu com no mínimo **2 vCPU, 8 GB RAM, 100 GB NVMe e 8 TB de banda**, com o **Worker de WhatsApp ativado já no primeiro deploy**.

Cada etapa explica **o que estamos fazendo**, **por que é necessário** e **o que cada linha de comando ou configuração faz** (todos os comentários começando com `#` em comandos e arquivos `.env` podem ser copiados juntos sem quebrar nada — eles são apenas explicações).

### Arquivos de template nesta pasta (`docs/deploy/`)
- [nginx.conf](./nginx.conf) — Configuração do Nginx (frontend estático + proxy da API + SSE do Painel de TV).
- [api.service](./api.service) — Serviço `systemd` do Backend API (`clinical-api`).
- [mail-worker.service](./mail-worker.service) — Serviço `systemd` do Worker de E-mail (`clinical-mail`).
- [whatsapp-worker.service](./whatsapp-worker.service) — Serviço `systemd` do Worker de WhatsApp (`clinical-whatsapp`).
- [backup-postgres.sh](./backup-postgres.sh) — Script de backup diário do PostgreSQL (gzip + AES-256 + Cloudflare R2).
- [deploy.sh](./deploy.sh) — Script para atualizações futuras (`git pull`, build, migrate e restart na ordem correta).
- [ci-cd.md](./ci-cd.md) — Guia de CI/CD com GitHub Actions para deploy automático e sequencial nas 2 VPS.
- [monitoramento.md](./monitoramento.md) — Guia de monitoramento no dia a dia (status dos serviços, leitura de logs, disco/RAM, backups e solução de problemas).
- [demo-ngrok.md](./demo-ngrok.md) — Guia rápido para demonstrar a aplicação localmente para clientes usando ngrok (sem precisar de VPS).
- [deploy-sem-dominio.md](./deploy-sem-dominio.md) — Guia de deploy em VPS com HTTPS direto no IP (Caddy + Let's Encrypt shortlived), sem precisar de domínio.

---

## 1. Visão Geral da Arquitetura na VPS

```mermaid
flowchart TB
    User["Navegador (Equipe / Pacientes / Painel TV)"] -->|"HTTPS (porta 443)"| Nginx["Nginx (Proxy Reverso + SSL + Estáticos)"]
    User -->|"Upload direto PUT pré-assinado (HTTPS)"| R2App["Cloudflare R2 (Bucket: clinical-uploads)"]

    subgraph VPS["VPS Ubuntu (2 vCPU · 8 GB RAM · 100 GB NVMe)"]
        Nginx -->|"Arquivos estáticos (/)"| Dist["Frontend Build (frontend/dist)"]
        Nginx -->|"Proxy HTTP + SSE (/api, /health)"| API["Backend API (Node.js nativo · 127.0.0.1:3333)"]

        API -->|"127.0.0.1:5432"| PG[("Docker: PostgreSQL 16")]
        API -->|"127.0.0.1:6379"| Redis[("Docker: Redis 7")]

        MAIL["Worker de E-mail (Node.js nativo)"] -->|"127.0.0.1:5432"| PG
        WA["Worker WhatsApp (Node.js + Chrome nativo)"] -->|"127.0.0.1:5432"| PG
        Cron["Backup Diário (Cron 03:00)"] -->|"pg_dump + gzip + gpg"| PG
    end

    API -->|"S3 API (HTTPS)"| R2App
    MAIL -->|"SMTP (STARTTLS/SMTPS)"| SMTP["Servidor SMTP (E-mails)"]
    API -->|"HTTPS"| Ext["Autentique / Gemini / Sentry"]
    Cron -->|"rclone (HTTPS)"| R2Bkp["Cloudflare R2 (Bucket: clinical-db-backups)"]
```

### Como a aplicação funciona em produção
1. **Frontend (`frontend/`):** SPA React + Vite (com visualizador DICOM Cornerstone3D). Em produção **não precisa de processo Node rodando**: `npm run build` gera arquivos estáticos em `frontend/dist/`, e o **Nginx** entrega tudo diretamente.
2. **Backend API (`backend/dist/src/server.js`):** Roda nativamente na porta `3333` gerenciado pelo **systemd** (`clinical-api`) e já embute:
   - API HTTP Express 5 + **SSE do Painel de TV** (`/api/tv-panel/stream`);
   - **Worker de importação de tomografias DICOM** (descompacta ZIPs de até 2 GB e envia cortes para o R2);
   - **Jobs automáticos** de limpeza de sessões expiradas, auditoria e uploads abandonados.
   A API não envia e-mails diretamente: ela apenas grava os jobs criptografados na `mail_outbox`.
3. **Worker de E-mail (`backend/dist/src/workers/mail.worker.js`):** Processo Node nativo separado (`clinical-mail`) responsável pela fila transacional no PostgreSQL, renderização dos templates/layout MJML, envio SMTP, retry, backoff e dead-letter. Roda independente da API e acorda imediatamente via PostgreSQL `LISTEN/NOTIFY`.
4. **Worker de WhatsApp (`backend/dist/src/workers/whatsapp.worker.js`):** Processo Node nativo separado (`clinical-whatsapp`), ativado com `WHATSAPP_ENABLED="true"`. Usa `whatsapp-web.js` + Google Chrome headless, protege contra duplicidade com *advisory lock* no PostgreSQL e salva a sessão autenticada em disco (`backend/storage/wwebjs_auth`).
5. **PostgreSQL 16 + Redis 7 (`backend/docker-compose.prod.yml`):** Rodam em containers Docker presos exclusivamente ao IP interno `127.0.0.1` (inacessíveis pela internet).

> [!TIP]
> **Por que servir frontend e backend no mesmo domínio (ex.: `https://app.suaclinica.com.br`)?**
> O backend protege o cookie de *refresh token* com `COOKIE_SAME_SITE="strict"`. Quando o Nginx serve o frontend em `/` e faz proxy de `/api/` para o backend no mesmo domínio, o cookie funciona com segurança máxima e sem problemas de CORS cross-domain.

---

## 2. Dimensionamento para a VPS (2 vCPU · 8 GB RAM · 100 GB NVMe)

| Componente | RAM estimada | Observação |
| :--- | :--- | :--- |
| Ubuntu + Nginx | ~300 MB | Muito leve |
| PostgreSQL 16 (Docker) | ~1,0 – 1,5 GB | Confortável para clínica de pequeno/médio porte |
| Redis 7 (Docker) | ~150 – 300 MB | Cache, rate limit e desafios 2FA |
| Backend API (Node.js) | ~300 – 800 MB | Picos temporários durante importação de tomografias DICOM |
| Worker de E-mail (Node.js) | ~100 – 250 MB | Fila transacional, SMTP e renderização de templates |
| Worker WhatsApp (Chrome) | ~500 – 900 MB | Ativo desde o primeiro deploy (`WHATSAPP_ENABLED="true"`) |
| **Folga + Cache de disco** | **~4,5 GB livres** | + **4 GB de Swap em NVMe** como proteção contra picos |

> [!WARNING]
> **Espaço em disco (100 GB NVMe):** Importações de tomografias aceitam ZIPs de até 2 GB (`TOMOGRAPHY_MAX_ARCHIVE_BYTES`) e descompactação de até 8 GB (`TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES`). Mantenha sempre pelo menos **20 GB livres** no disco e monitore com `df -h`.

---

## 3. O que ter em mãos antes de começar

1. **Domínio** (ex.: `suaclinica.com.br`) com DNS gerenciado na **Cloudflare** (plano gratuito).
2. **Conta na Cloudflare com R2 ativado** (vamos criar **2 buckets** e **2 tokens de API** por VPS).
3. **Provedor SMTP profissional** para e-mails transacionais (ex.: Resend, Amazon SES, Postmark, Brevo ou Google Workspace/Zoho — nunca use Gmail pessoal comum).
4. **Celular da clínica com WhatsApp** para escanear o QR Code de pareamento na primeira inicialização.
5. **Chaves opcionais** (conforme os módulos que for usar):
   - **Autentique:** `AUTENTIQUE_API_TOKEN` e `AUTENTIQUE_WEBHOOK_SECRET` (assinatura digital);
   - **Google Gemini:** `GEMINI_API_KEY` (melhoria de texto com IA);
   - **Sentry:** `SENTRY_DSN` (monitoramento de erros em produção).

---

## 4. Ordem Ideal de Inicialização e Desligamento dos Serviços

Entender a ordem evita erros de conexão, perda de sessão e mensagens duplicadas ou interrompidas:

### Ordem de Inicialização (Subida)
1. **Docker: `postgres` + `redis`** — São a base de tudo. Aguarde ambos ficarem `healthy`.
2. **Migrations (`npm run db:migrate`) + Seed inicial (`npm run db:seed`)** — Garante que todas as tabelas existem antes de qualquer processo Node consultar o banco. *(O `db:seed` é executado apenas no primeiro deploy; ele cria e sincroniza os templates padrão já com o HTML de e-mail sanitizado.)*
3. **Build estático do Frontend (`frontend`: `npm ci && npm run build`)** — Gera `frontend/dist/` para o Nginx servir.
4. **Backend API (`clinical-api.service`)** — **Deve subir ANTES dos workers e do Nginx.** Valide `curl -fsS http://127.0.0.1:3333/health` retornando HTTP `200`. A API precisa estar no ar primeiro para disponibilizar as telas administrativas e os endpoints que leem o status/QR Code da sessão do WhatsApp.
5. **Worker de E-mail (`clinical-mail.service`)** — Sobe **depois** da API (`After=clinical-api.service`). Consome a fila transacional criptografada do PostgreSQL e envia via SMTP.
6. **Worker de WhatsApp (`clinical-whatsapp.service`)** — Sobe **depois** da API (`After=clinical-api.service`). Ele adquire o *advisory lock* no PostgreSQL, marca eventuais jobs antigos presos em `processing` como `dead` (sem reenviar mensagens duplicadas), inicializa o Chrome/LocalAuth e aguarda o pareamento via QR Code no painel web.
7. **Nginx (`nginx -t && systemctl reload nginx`) + Certbot SSL** — Por último, abre o tráfego HTTPS externo apenas quando a API já está saudável e o frontend está compilado.

### Ordem de Desligamento / Manutenção (Inversa)
1. **Parar `clinical-whatsapp.service`** primeiro (`sudo systemctl stop clinical-whatsapp`) — o `systemd` aguarda até `75s` para encerrar envios e o Chromium com segurança.
2. **Parar `clinical-api.service`** (`sudo systemctl stop clinical-api`) — aguarda até `30s` para finalizar requisições, uploads e importações DICOM em andamento.
3. **Parar `clinical-mail.service`** (`sudo systemctl stop clinical-mail`) — aguarda até `15s` para finalizar o lote SMTP em andamento.
4. **Parar Docker (`postgres` + `redis`)** somente se for fazer manutenção no banco/Redis (`docker compose -f docker-compose.prod.yml down`).

> [!IMPORTANT]
> **Dúvida comum: "Preciso ligar o worker de WhatsApp antes da API?"**
> **Não.** A ordem ideal é o inverso: **Banco/Redis → API → Worker de WhatsApp → Nginx**. Se o worker subir antes da API, ele não quebra (o banco já está pronto), mas você precisa da API funcionando para abrir o painel administrativo e escanear o QR Code ou acompanhar o status da sessão. Além disso, em atualizações, a API valida e atualiza as rotas/regras antes do worker começar a consumir novos jobs.

---

## 5. Passo a Passo na VPS

### Etapa 1 — Primeiro acesso, atualização do Ubuntu e usuário não-root

**O que é e por quê:** Ao contratar a VPS, você recebe o usuário `root` (poder total). Em Linux, **nunca** rodamos aplicações como `root` — criamos um usuário comum (`deploy`) com permissão `sudo` e trocamos login por senha por **chave SSH** (muito mais seguro contra invasões).

No terminal do seu computador (PowerShell):
```bash
# Abre uma conexão remota criptografada (SSH) na VPS usando o usuário administrador inicial (root)
ssh root@IP_DA_SUA_VPS
```

Dentro da VPS:
```bash
# Atualiza a lista de pacotes disponíveis no Ubuntu (sem instalar nada ainda)
apt update

# Baixa e instala as atualizações de segurança e sistema; "-y" responde "sim" automaticamente
apt upgrade -y

# Define o fuso horário da VPS para Horário de Brasília (crucial para logs, backups e agendamentos)
timedatectl set-timezone America/Sao_Paulo

# Cria um usuário comum chamado "deploy" (o sistema vai pedir para criar uma senha para ele)
adduser deploy

# Adiciona o usuário "deploy" ao grupo "sudo", permitindo rodar comandos administrativos quando precisar
usermod -aG sudo deploy
```
*(Na flag `-aG`: `-a` significa *append*/acrescentar e `-G` indica o grupo; sem `-a`, o usuário perderia os outros grupos dele.)*

**Configurando chave SSH (faça isso ANTES de bloquear login por senha):**
1. No seu Windows (em outro terminal PowerShell), gere uma chave caso não tenha:
   ```powershell
   # Gera um par de chaves SSH moderno e seguro do tipo Ed25519 (uma privada e uma pública)
   ssh-keygen -t ed25519

   # Exibe o conteúdo da chave PÚBLICA (.pub) na tela para você copiar (nunca compartilhe a privada!)
   cat ~/.ssh/id_ed25519.pub
   ```
2. Copie a linha exibida e, na VPS (ainda como `root`), salve para o usuário `deploy`:
   ```bash
   # Cria a pasta oculta .ssh dentro da home do usuário deploy ("-p" evita erro se já existir)
   mkdir -p /home/deploy/.ssh

   # Abre o arquivo de chaves autorizadas no editor de texto "nano"
   nano /home/deploy/.ssh/authorized_keys
   # (Cole a chave pública, aperte Ctrl+O e Enter para salvar, depois Ctrl+X para sair)

   # Define permissão 700 na pasta: só o dono (deploy) pode ler, escrever e entrar nela
   chmod 700 /home/deploy/.ssh

   # Define permissão 600 no arquivo: só o dono (deploy) pode ler e editar (SSH recusa se estiver aberto)
   chmod 600 /home/deploy/.ssh/authorized_keys

   # Transfere a propriedade ("-R" = recursivo, pasta e arquivos) para o usuário e grupo "deploy"
   chown -R deploy:deploy /home/deploy/.ssh
   ```
3. **Teste em uma nova janela do terminal:**
   ```bash
   # Testa entrar usando o usuário deploy e sua chave SSH (só avance se entrar sem pedir senha da VPS!)
   ssh deploy@IP_DA_SUA_VPS
   ```

Agora bloqueie login direto de `root` e login por senha (já logado como `deploy`):
```bash
# Abre (ou cria) um arquivo extra de configuração segura do SSH no editor nano com permissão de admin
sudo nano /etc/ssh/sshd_config.d/99-hardening.conf
```
Cole dentro do arquivo:
```text
# Bloqueia completamente o login direto pela internet como usuário "root"
PermitRootLogin no

# Desativa login por senha tradicional (elimina ataques de força bruta tentando adivinhar senha)
PasswordAuthentication no

# Garante que o login via chave pública SSH está habilitado
PubkeyAuthentication yes
```
Reinicie o SSH:
```bash
# Recarrega o serviço de SSH para aplicar as novas regras de segurança imediatamente
sudo systemctl restart ssh
```

---

### Etapa 2 — Swap (4 GB), Firewall (UFW) e Fail2ban

**O que é e por quê:**
- **Swap:** Uma "memória RAM reserva" no disco NVMe que impede o sistema de derrubar o Node ou o Chrome em picos de memória.
- **UFW (Firewall):** Fecha todas as portas da VPS, deixando abertas apenas SSH (`22`), HTTP (`80`) e HTTPS (`443`).
- **Fail2ban:** Bane automaticamente IPs que ficam tentando invadir o SSH por força bruta.

```bash
# --- 1) Criar Swap de 4 GB ---

# Reserva imediatamente um arquivo de 4 GB no disco NVMe que servirá como memória de reserva
sudo fallocate -l 4G /swapfile

# Restringe permissão ao root (outros usuários não podem ler dados de memória no swap)
sudo chmod 600 /swapfile

# Formata o arquivo recém-criado para que o Linux reconheça como área de Swap
sudo mkswap /swapfile

# Ativa o Swap imediatamente (sem precisar reiniciar a VPS)
sudo swapon /swapfile

# Adiciona o Swap ao /etc/fstab para que ele seja reativado automaticamente se a VPS reiniciar
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Cria configuração ajustando swappiness para 10 (Linux só usa swap quando a RAM real estiver quase cheia)
echo 'vm.swappiness=10' | sudo tee -a /etc/sysctl.d/99-swappiness.conf

# Aplica imediatamente a configuração de swappiness sem precisar reiniciar
sudo sysctl -p /etc/sysctl.d/99-swappiness.conf

# --- 2) Firewall UFW + Fail2ban ---

# Instala o firewall UFW e o bloqueador automático de invasões Fail2ban
sudo apt install -y ufw fail2ban

# Regra padrão de entrada: bloqueia qualquer conexão vinda da internet que não seja explicitamente liberada
sudo ufw default deny incoming

# Regra padrão de saída: permite que a VPS faça conexões para fora (apt, R2, SMTP, GitHub, etc.)
sudo ufw default allow outgoing

# Libera a porta do SSH (geralmente 22) para você não se trancar fora do servidor!
sudo ufw allow OpenSSH

# Libera a porta 80 (HTTP — necessária para o Certbot validar o domínio e redirecionar para HTTPS)
sudo ufw allow 80/tcp

# Libera a porta 443 (HTTPS — tráfego criptografado normal da aplicação)
sudo ufw allow 443/tcp

# Ativa o firewall UFW com as regras acima
sudo ufw enable

# Mostra na tela o resumo das regras ativas para conferência visual
sudo ufw status verbose

# Ativa o Fail2ban agora ("--now") e configura para iniciar sozinho junto com o Ubuntu ("enable")
sudo systemctl enable --now fail2ban
```

---

### Etapa 3 — Instalar Serviços Base (Git, Node.js 22 LTS, Nginx, Certbot, Docker, Rclone e Google Chrome)

**O que é cada um:**
- **Git:** Baixa e atualiza o código do projeto.
- **Node.js 22 LTS + `build-essential`:** Roda o backend e o worker nativos, compila o frontend e suporta pacotes nativos (`argon2`, `sharp`).
- **Nginx + Certbot:** Servidor web que entrega o frontend, repassa `/api` para o backend e gera/renova SSL gratuito (HTTPS).
- **Docker + Compose:** Usado **somente** para PostgreSQL 16 e Redis 7.
- **Rclone + GnuPG:** Criptografa e envia os backups diários do banco para o Cloudflare R2.
- **Google Chrome estável (`.deb`):** Usado pelo Worker de WhatsApp (`whatsapp-web.js` / Puppeteer). Instalamos o `.deb` oficial porque o `chromium` via Snap do Ubuntu costuma falhar por restrições de sandbox.

```bash
# --- Ferramentas base ---
# curl: baixa arquivos/scripts via terminal | git: controle de versão | build-essential: compilador C/C++ (argon2/sharp)
# ca-certificates: certificados HTTPS confiáveis | gnupg: criptografia dos backups e chaves | lsb-release: descobre a versão do Ubuntu
# unzip: descompactar arquivos | rclone: cliente para enviar backups ao Cloudflare R2
sudo apt install -y curl git build-essential ca-certificates gnupg lsb-release unzip rclone

# --- 1) Node.js 22 LTS ---
# Baixa e executa o script oficial da NodeSource que adiciona o repositório do Node.js 22 ao Ubuntu
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -

# Instala o Node.js 22 LTS e o gerenciador de pacotes npm
sudo apt install -y nodejs

# Confirma as versões instaladas do Node e do npm
node -v && npm -v

# --- 2) Nginx + Certbot (SSL Let's Encrypt) ---
# Instala o servidor web Nginx, o Certbot (gerador de SSL grátis) e o plugin que integra os dois automaticamente
sudo apt install -y nginx certbot python3-certbot-nginx

# Habilita o Nginx no boot e inicia ele agora
sudo systemctl enable --now nginx

# --- 3) Docker Engine + Docker Compose (repositório oficial) ---
# Cria a pasta onde ficam as chaves públicas de repositórios confiáveis do apt (permissão 0755)
sudo install -m 0755 -d /etc/apt/keyrings

# Baixa a chave oficial do Docker para o apt validar que os pacotes não foram adulterados
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc

# Permite que o apt leia a chave pública baixada
sudo chmod a+r /etc/apt/keyrings/docker.asc

# Adiciona o repositório oficial do Docker correspondente à arquitetura da CPU e versão do Ubuntu
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# Atualiza o índice de pacotes para enxergar o novo repositório do Docker
sudo apt update

# Instala o motor Docker, a CLI, o containerd e o plugin "docker compose"
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# Adiciona o usuário "deploy" ao grupo "docker" para rodar comandos docker sem precisar digitar sudo toda hora
sudo usermod -aG docker deploy

# --- 4) Google Chrome estável (necessário para o Worker de WhatsApp) ---
# Baixa o instalador oficial .deb do Google Chrome para a pasta temporária /tmp
curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb

# Instala o Chrome e resolve automaticamente todas as bibliotecas gráficas que o Puppeteer precisa
sudo apt install -y /tmp/chrome.deb

# Apaga o instalador baixado para não desperdiçar espaço em disco
rm /tmp/chrome.deb

# Mostra o caminho exato do executável (deve retornar /usr/bin/google-chrome-stable)
which google-chrome-stable
```

*(Após o comando `usermod -aG docker deploy`, saia com `exit` e entre novamente com `ssh deploy@IP_DA_SUA_VPS` para que o usuário passe a enxergar o grupo `docker`.)*

---

### Etapa 4 — Segurança do Docker (Garantir que NENHUMA porta seja exposta à internet)

> [!CAUTION]
> **Armadilha clássica no Ubuntu (Docker + UFW):**
> O Docker cria regras diretamente no `iptables` **antes** do firewall UFW. Se alguém escrever `ports: - "5432:5432"` em um container, o PostgreSQL fica **aberto para a internet inteira**, mesmo com o UFW bloqueando tudo!

**Como blindamos 100% no nosso setup:**
1. O arquivo `backend/docker-compose.prod.yml` do projeto **já faz bind restrito ao loopback `127.0.0.1`**:
   ```yaml
   ports:
     # O prefixo "127.0.0.1:" garante que o PostgreSQL aceite conexões APENAS de dentro da própria VPS
     - '127.0.0.1:5432:5432'
     # O prefixo "127.0.0.1:" garante que o Redis aceite conexões APENAS de dentro da própria VPS
     - '127.0.0.1:6379:6379'
   ```
   Como o backend e o worker rodam nativamente na própria VPS, eles acessam `127.0.0.1:5432` e `127.0.0.1:6379`, enquanto qualquer tentativa externa pela internet é recusada pelo kernel do Linux.

2. Configure também rotação global de logs e `live-restore` no Docker (`/etc/docker/daemon.json`) para os logs nunca encherem o disco:
   ```bash
   # Abre (ou cria) o arquivo de configuração global do serviço Docker
   sudo nano /etc/docker/daemon.json
   ```
   Cole exatamente este JSON *(não coloque comentários dentro de arquivos `.json`)*:
   ```json
   {
     "log-driver": "json-file",
     "log-opts": {
       "max-size": "10m",
       "max-file": "5"
     },
     "live-restore": true
   }
   ```
   **O que cada linha do `daemon.json` faz:**
   - `"log-driver": "json-file"` — grava os logs dos containers em arquivos JSON padrão (lidos por `docker logs`).
   - `"max-size": "10m"` — quando um arquivo de log atinge 10 MB, o Docker cria um novo.
   - `"max-file": "5"` — mantém no máximo 5 arquivos rotacionados por container (limite de 50 MB por container, impedindo que logs lotem o disco).
   - `"live-restore": true` — mantém os containers rodando mesmo se o daemon do Docker for reiniciado para atualização.

   ```bash
   # Reinicia o Docker para aplicar as configurações do daemon.json
   sudo systemctl restart docker
   ```

3. **Validação obrigatória após subir os containers (Etapa 8):**
   ```bash
   # Lista portas abertas: "-t" TCP, "-u" UDP, "-l" ouvindo (listening), "-p" processo dono, "-n" números (sem traduzir nomes)
   # "grep -E '5432|6379'" filtra apenas as linhas das portas do Postgres (5432) e Redis (6379)
   sudo ss -tulpn | grep -E '5432|6379'
   ```
   Só pode aparecer `127.0.0.1:5432` e `127.0.0.1:6379` — **nunca** `0.0.0.0`, `*` ou `[::]`.

---

### Etapa 5 — Configurar o Cloudflare R2 (Uploads + Backups)

No painel da Cloudflare → **R2 Object Storage**:

1. **Crie 2 buckets privados** (com **acesso público DESATIVADO** em ambos):
   - **`clinical-uploads`**: avatares, anexos de pacientes, documentos assinados e tomografias DICOM.
   - **`clinical-db-backups`**: exclusivo para os backups diários do PostgreSQL.
     - Em `clinical-db-backups` → **Settings → Object lifecycle rules**, adicione uma regra para **expirar objetos após 30 dias** (ou 90 dias, conforme sua política). Assim o armazenamento nunca cresce infinitamente.

2. **Configure CORS no bucket `clinical-uploads` (OBRIGATÓRIO!):**
   Sem isso, **todos os uploads falharão no navegador**, pois o frontend envia arquivos diretamente para o R2 via URL pré-assinada (`PUT`) gerada pelo backend.
   Em `clinical-uploads` → **Settings → CORS Policy**, cole (trocando pelo seu domínio real):
   ```json
   [
     {
       "AllowedOrigins": [
         "https://app.suaclinica.com.br"
       ],
       "AllowedMethods": [
         "PUT",
         "GET",
         "HEAD"
       ],
       "AllowedHeaders": [
         "Content-Type",
         "Content-Length"
       ],
       "ExposeHeaders": [
         "ETag"
       ],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   **O que cada campo do CORS faz:**
   - `"AllowedOrigins"` — libera acesso **somente** para requisições vindas do seu domínio HTTPS (nenhum outro site consegue fazer upload no seu bucket).
   - `"AllowedMethods"` — permite enviar arquivo (`PUT`), baixar/visualizar (`GET`) e consultar tamanho/existência (`HEAD`).
   - `"AllowedHeaders"` — libera os cabeçalhos HTTP obrigatórios usados pelo navegador durante o upload direto (`Content-Type` e `Content-Length`).
   - `"ExposeHeaders": ["ETag"]` — permite que o navegador leia o identificador de integridade (`ETag`) retornado pelo R2 após o upload.
   - `"MaxAgeSeconds": 3600` — o navegador guarda essa permissão CORS em cache por 1 hora (3600s), evitando checagens extras a cada arquivo enviado.

3. **Crie 2 API Tokens separados** (**R2 → Manage R2 API Tokens → Create API Token**):
   - **Token 1 (`clinical-app-uploads`):** Permissão **Object Read & Write** restrita **somente** ao bucket `clinical-uploads`. Anote `Access Key ID`, `Secret Access Key` e o endpoint `https://<SEU_ACCOUNT_ID>.r2.cloudflarestorage.com`.
   - **Token 2 (`clinical-db-backups`):** Permissão **Object Read & Write** restrita **somente** ao bucket `clinical-db-backups`. Usado apenas pelo script de backup (`rclone`), isolando os backups da aplicação.

---

### Etapa 6 — Apontamento de Domínio (DNS)

No painel de DNS do seu domínio (ex.: Cloudflare DNS), crie um registro:

| Tipo | Nome | Destino (IPv4) | Proxy (Cloudflare) |
| :--- | :--- | :--- | :--- |
| `A` | `app` (para `app.suaclinica.com.br`) | `IP_DA_SUA_VPS` | **DNS Only (Nuvem Cinza)** *(Recomendado)* |

> [!NOTE]
> **Por que recomendamos Nuvem Cinza (DNS Only) inicialmente?**
> 1. O Certbot gera e renova o certificado SSL Let's Encrypt diretamente no Nginx sem configurações extras.
> 2. O **Painel de TV usa SSE (`/api/tv-panel/stream`)** com conexão aberta por horas; o proxy laranja da Cloudflare fecha conexões ociosas a cada 100 segundos.
> 3. `TRUST_PROXY_HOPS` fica simplesmente `1` (apenas o Nginx).
> *(Se no futuro quiser ligar a Nuvem Laranja para WAF/DDoS, mude `TRUST_PROXY_HOPS=2` no `.env` do backend e configure SSL/TLS como "Full (Strict)" na Cloudflare.)*

Teste a propagação do DNS:
```bash
# Envia 2 pacotes ("-c 2") para confirmar se o domínio já resolve para o IP da sua VPS
ping -c 2 app.suaclinica.com.br
```

---

### Etapa 7 — Clonar o Projeto e Configurar as Variáveis de Ambiente

```bash
# Cria a pasta padrão onde a aplicação vai ficar ("-p" cria diretórios pais se não existirem)
sudo mkdir -p /var/www/clinical-system

# Define o usuário e grupo "deploy" como donos da pasta para não precisar de sudo no npm/git
sudo chown -R deploy:deploy /var/www/clinical-system

# Entra na pasta recém-criada
cd /var/www/clinical-system

# Baixa o código do repositório Git diretamente para dentro da pasta atual (".")
git clone <URL_DO_SEU_REPOSITORIO_GIT> .
```

#### 7.1. Gerar segredos criptográficos fortes
O backend (`backend/src/env/index.ts`) **impede a inicialização em produção** se qualquer chave for fraca, placeholder ou repetida entre serviços. Execute cada linha abaixo e anote os 6 valores gerados (eles são únicos e aleatórios):
```bash
# Gera 32 bytes aleatórios em hexadecimal (64 caracteres) — use para JWT_SECRET
openssl rand -hex 32

# Gera 32 bytes aleatórios (64 caracteres) — use para TWO_FACTOR_ENCRYPTION_KEY
openssl rand -hex 32

# Gera 32 bytes aleatórios (64 caracteres) — use para MAIL_OUTBOX_ENCRYPTION_KEY
openssl rand -hex 32

# Gera 32 bytes aleatórios (64 caracteres) — use para WHATSAPP_OUTBOX_ENCRYPTION_KEY
openssl rand -hex 32

# Gera 24 bytes aleatórios (48 chars hex, sem símbolos especiais para não quebrar a DATABASE_URL) — use para DB_PASSWORD
openssl rand -hex 24

# Gera 24 bytes aleatórios (48 caracteres) — use para REDIS_PASSWORD
openssl rand -hex 24
```

#### 7.2. Variáveis de Ambiente do Backend (`/var/www/clinical-system/backend/.env`)

```bash
# Cria/abre o arquivo de variáveis secretas do backend no editor nano
nano /var/www/clinical-system/backend/.env

# Protege o arquivo para que SOMENTE o usuário deploy possa ler e editar (outros usuários são bloqueados)
chmod 600 /var/www/clinical-system/backend/.env
```

Cole o conteúdo abaixo substituindo os placeholders `<...>`:

```dotenv
# =========================
# 1. Servidor & Proxy
# =========================
# Ativa modo de produção (habilita validações rígidas de segurança, cookies seguros e otimizações)
NODE_ENV="production"
# Porta interna onde a API Node.js vai escutar (acessada apenas localmente pelo Nginx)
SERVER_PORT=3333
# Quantos proxies existem na frente da API para identificar o IP real (1 = apenas Nginx; 2 = Cloudflare laranja + Nginx)
TRUST_PROXY_HOPS=1
# Endereço público HTTPS do frontend (usado em CORS e para montar links enviados por e-mail/WhatsApp)
FRONTEND_URL="https://app.suaclinica.com.br"
# Origens HTTPS adicionais permitidas no CORS separadas por vírgula (vazio pois tudo roda no mesmo domínio)
CORS_EXTRA_ORIGINS=""
# Nível mínimo de logs registrados ("info" mostra requisições normais, avisos e erros sem poluir)
LOG_LEVEL="info"
# "false" evita duplicar logs em arquivo, pois o systemd/journald já captura e rotaciona stdout/stderr
LOG_TO_FILE="false"
# DSN do Sentry para receber alertas de erro em tempo real (opcional; deixe vazio se ainda não tiver conta)
SENTRY_DSN=""
# Fração de requisições rastreadas para performance no Sentry (0.1 = 10%, leve para VPS de 2 vCPU)
SENTRY_TRACES_SAMPLE_RATE="0.1"
# Prefixo das rotas de autenticação usado para limitar o escopo dos cookies de refresh token
AUTH_ROUTE_PREFIX="/api/auth"
# Política SameSite do cookie de refresh token ("strict" = proteção máxima contra CSRF no mesmo domínio)
COOKIE_SAME_SITE="strict"
# Máximo de hashes Argon2 simultâneos em logins (2 = alinhado aos 2 núcleos vCPU da VPS)
ARGON2_MAX_CONCURRENT=2
# Tamanho da fila de logins aguardando hash antes de responder 503 (evita travar a API em pico)
ARGON2_MAX_QUEUE_SIZE=20
# Janela em segundos de tolerância para reuso legítimo de refresh token (ex.: duas abas renovando juntas)
GRACE_PERIOD_SECONDS=20

# =========================
# 2. Banco de Dados (PostgreSQL 16 em Docker local)
# =========================
# Usuário principal do banco PostgreSQL (lido pelo docker-compose.prod.yml ao criar o container)
DB_USER="clinical_prod"
# Senha forte do PostgreSQL (use o valor gerado na etapa 7.1 — deve ser idêntica à senha na DATABASE_URL)
DB_PASSWORD="<SENHA_HEX_DO_PASSO_5>"
# Nome do banco de dados criado no PostgreSQL
DB_NAME="clinical_db"
# String completa de conexão usada pela API e pelo Drizzle (127.0.0.1 = container local na própria VPS)
DATABASE_URL="postgresql://clinical_prod:<SENHA_HEX_DO_PASSO_5>@127.0.0.1:5432/clinical_db"
# Limite de conexões simultâneas ao Postgres por processo Node (API + WhatsApp = máx 30 de 100 padrão)
DATABASE_POOL_MAX=15
# CRÍTICO: "false" explícito porque o Postgres roda em 127.0.0.1 sem TLS; se ficar vazio, o código exige SSL em prod e falha
DATABASE_SSL="false"
# Validação de certificado caso DATABASE_SSL seja true (obrigatório "true" em produção)
DATABASE_SSL_REJECT_UNAUTHORIZED="true"

# =========================
# 3. Autenticação, Sessões e Auditoria
# =========================
# Chave secreta usada para assinar e validar tokens JWT (mínimo 32 caracteres aleatórios — passo 1 da etapa 7.1)
JWT_SECRET="<CHAVE_HEX_DO_PASSO_1>"
# Identificador do emissor gravado e validado nos tokens JWT ("iss")
JWT_ISSUER="clinical-api"
# Identificador do público-alvo gravado e validado nos tokens JWT ("aud")
JWT_AUDIENCE="clinical-client"
# Tempo de validade do access token (curto para maior segurança; o frontend renova via refresh token)
ACCESS_TOKEN_EXPIRES_AT="15m"
# Validade em DIAS da sessão persistente ("lembrar de mim")
REFRESH_TOKEN_EXPIRES_AT=7
# Validade em HORAS da sessão temporária (quando "lembrar de mim" está desmarcado)
EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS=12
# Quantidade máxima de sessões/aparelhos logados ao mesmo tempo por usuário
MAX_ACTIVE_SESSIONS_PER_USER=10
# Quantidade máxima de navegadores marcados como "confiáveis" para pular o 2FA por usuário
MAX_TRUSTED_DEVICES_PER_USER=10
# Validade do link enviado por e-mail para redefinir senha
RESET_PASSWORD_TOKEN_EXPIRES_AT="30m"
# Validade do link enviado por e-mail para confirmar cadastro
CONFIRM_EMAIL_TOKEN_EXPIRES_AT="30m"
# Dias que os logs de auditoria ficam armazenados no banco antes da limpeza automática
AUDIT_LOG_RETENTION_DAYS=365

# =========================
# 4. 2FA (TOTP)
# =========================
# Chave AES-256 para criptografar os segredos de 2FA (Google Authenticator) no banco — passo 2 da etapa 7.1
TWO_FACTOR_ENCRYPTION_KEY="<CHAVE_HEX_DO_PASSO_2>"
# Chave anterior usada apenas durante rotação planejada de chaves sem desconectar usuários (normalmente vazio)
TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY=""
# Nome exibido no aplicativo autenticador (Google Authenticator / Authy) ao adicionar a conta
TOTP_ISSUER="Nome da Sua Clínica"
# Tempo em segundos para concluir a configuração inicial do 2FA (600s = 10 minutos)
TWO_FACTOR_SETUP_TTL_SECONDS=600
# Tempo em segundos para digitar o código de 6 dígitos após inserir e-mail e senha (300s = 5 minutos)
TWO_FACTOR_CHALLENGE_TTL_SECONDS=300
# Quantidade de dias que um dispositivo confiável evita pedir código 2FA novamente
TRUSTED_DEVICE_EXPIRES_DAYS=30

# =========================
# 5. Redis 7 (Docker local)
# =========================
# Endereço do Redis (127.0.0.1 = container local na própria VPS)
REDIS_HOST="127.0.0.1"
# Porta padrão do Redis (presa em 127.0.0.1 no docker-compose.prod.yml)
REDIS_PORT=6379
# Senha obrigatória do Redis em produção (passo 6 da etapa 7.1)
REDIS_PASSWORD="<SENHA_HEX_DO_PASSO_6>"
# Desativado porque a conexão ocorre localmente em 127.0.0.1 dentro da própria VPS
REDIS_TLS="false"
# Tempo máximo em ms esperando resposta de um comando do Redis (evita travar requisições em falhas)
REDIS_COMMAND_TIMEOUT_MS=1500
# Tempo máximo em ms para estabelecer a conexão inicial com o Redis no boot da API
REDIS_CONNECT_TIMEOUT_MS=3000

# =========================
# 6. E-mail (SMTP + Outbox Embutido)
# =========================
# Servidor SMTP do seu provedor transacional (ex.: smtp.resend.com, email-smtp.us-east-1.amazonaws.com)
SMTP_HOST="smtp.seu-provedor.com"
# Porta do servidor SMTP (587 para STARTTLS ou 465 para SMTPS)
SMTP_PORT=587
# "false" para porta 587 (STARTTLS); mude para "true" se usar porta 465 (SMTPS)
SMTP_SECURE="false"
# Exige criptografia TLS ao conectar na porta 587 (obrigatório "true" em produção)
SMTP_REQUIRE_TLS="true"
# Usuário fornecido pelo provedor SMTP
SMTP_USER="seu-usuario-smtp"
# Senha ou API key fornecida pelo provedor SMTP
SMTP_PASS="sua-senha-smtp"
# Remetente exibido nos e-mails enviados aos usuários e pacientes
SMTP_FROM="Clínica <noreply@suaclinica.com.br>"
# Chave AES-256 para criptografar e-mails pendentes na fila do banco (distinta da chave 2FA — passo 3 da etapa 7.1)
MAIL_OUTBOX_ENCRYPTION_KEY="<CHAVE_HEX_DO_PASSO_3>"
# Chave anterior usada apenas durante rotação planejada da chave de e-mail (normalmente vazio)
MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY=""
# O worker de e-mail roda em processo separado (serviço clinical-mail)
# Intervalo em ms entre verificações da fila de e-mails
MAIL_WORKER_POLL_INTERVAL_MS=10000
# Quantidade máxima de e-mails buscados por lote na fila
MAIL_WORKER_BATCH_SIZE=10
# Quantidade máxima de envios SMTP simultâneos dentro de um lote
MAIL_WORKER_CONCURRENCY=5

# =========================
# 7. Storage (Cloudflare R2)
# =========================
# Define o armazenamento de arquivos como compatível com S3 (Cloudflare R2) em vez do disco local
STORAGE_DRIVER="s3"
# Nome exato do bucket privado de uploads criado na Cloudflare R2
S3_BUCKET="clinical-uploads"
# Valor oficial exigido pela Cloudflare R2 (não use "us-east-1")
S3_REGION="auto"
# Access Key ID do Token 1 (restrito exclusivamente ao bucket de uploads)
S3_ACCESS_KEY_ID="<R2_APP_ACCESS_KEY_ID>"
# Secret Access Key do Token 1
S3_SECRET_ACCESS_KEY="<R2_APP_SECRET_ACCESS_KEY>"
# URL da API S3 da sua conta Cloudflare R2 (encontrada no painel R2)
S3_ENDPOINT="https://<SEU_ACCOUNT_ID>.r2.cloudflarestorage.com"
# "false" usa virtual-hosted style, compatível com Cloudflare R2 + AWS SDK v3
S3_FORCE_PATH_STYLE="false"
# Validade em segundos das URLs pré-assinadas geradas para upload direto do navegador (300s = 5 minutos)
S3_PRESIGN_EXPIRES_SECONDS=300
# Minutos antes do job automático limpar registros de uploads iniciados mas nunca concluídos
UPLOAD_PENDING_TTL_MINUTES=30

# =========================
# 8. Tomografias DICOM
# =========================
# Tamanho máximo em bytes do arquivo ZIP aceito no upload de tomografia (2 GB)
TOMOGRAPHY_MAX_ARCHIVE_BYTES=2147483648
# Limite máximo em bytes após descompactar o ZIP (8 GB — proteção contra zip-bomb)
TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES=8589934592
# Quantidade máxima de arquivos permitida dentro de um único ZIP de tomografia
TOMOGRAPHY_MAX_ARCHIVE_FILES=10000
# Tamanho máximo permitido para cada corte/arquivo DICOM individual (64 MB)
TOMOGRAPHY_MAX_ENTRY_BYTES=67108864
# Intervalo em ms em que o worker embutido verifica se há novas importações de tomografia na fila
TOMOGRAPHY_IMPORT_POLL_INTERVAL_MS=5000
# Tempo em minutos para concluir o envio do ZIP (180 = 3 horas, bom para arquivos de 2 GB em internet lenta)
TOMOGRAPHY_IMPORT_PENDING_TTL_MINUTES=180

# =========================
# 9. Clínica, Assinatura Digital (Autentique) e IA (Gemini)
# =========================
# Nome da clínica exibido no cabeçalho dos PDFs gerados pelo backend
CLINIC_NAME="Nome da Sua Clínica"
# Token Bearer da API v2 da Autentique (deixe vazio se ainda não usar assinatura digital)
AUTENTIQUE_API_TOKEN=""
# Segredo HMAC configurado no webhook da Autentique para validar autenticidade das notificações
AUTENTIQUE_WEBHOOK_SECRET=""
# "false" em produção para gerar assinaturas com validade real (não modo de teste)
AUTENTIQUE_SANDBOX="false"
# Endereço oficial da API GraphQL da Autentique
AUTENTIQUE_API_URL="https://api.autentique.com.br/v2/graphql"
# Tempo limite em ms aguardando resposta da Autentique antes de falhar
AUTENTIQUE_REQUEST_TIMEOUT_MS=20000
# Chave da API Gemini para melhoria de texto com IA nas evoluções (sem ela, o recurso retorna 503)
GEMINI_API_KEY=""
# Modelo Gemini usado nas solicitações de IA
GEMINI_MODEL="gemini-3.5-flash-lite"
# Tempo limite em ms aguardando resposta da API Gemini
GEMINI_REQUEST_TIMEOUT_MS=20000

# =========================
# 10. WhatsApp (Worker Dedicado — ATIVO desde o primeiro deploy)
# =========================
# Habilita o módulo e o worker dedicado de WhatsApp em produção
WHATSAPP_ENABLED="true"
# Chave AES-256 para criptografar payloads na fila de saída do WhatsApp (distinta das demais — passo 4 da etapa 7.1)
WHATSAPP_OUTBOX_ENCRYPTION_KEY="<CHAVE_HEX_DO_PASSO_4>"
# Chave anterior usada apenas durante rotação planejada da chave do WhatsApp (normalmente vazio)
WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY=""
# Pasta persistente na VPS onde fica salva a sessão conectada do WhatsApp (permissão 700, nunca versionar)
WHATSAPP_AUTH_DATA_PATH="/var/www/clinical-system/backend/storage/wwebjs_auth"
# Caminho do Google Chrome estável instalado na Etapa 3 para o Puppeteer abrir em modo headless
WHATSAPP_PUPPETEER_EXECUTABLE_PATH="/usr/bin/google-chrome-stable"
# Intervalo em ms entre verificações da fila de envio de mensagens do WhatsApp
WHATSAPP_WORKER_POLL_INTERVAL_MS=15000
# Dias que o histórico de mensagens enviadas permanece na tabela whatsapp_outbox antes da limpeza
WHATSAPP_OUTBOX_RETENTION_DAYS=90
# Lista de números permitidos (só usada em ambiente development; em produção deixe vazio)
WHATSAPP_TEST_ALLOWED_NUMBERS=""

# =========================
# 11. Seed Inicial (APAGUE SEED_SUPER_ADMIN_PASSWORD após o primeiro `npm run db:seed`!)
# =========================
# Primeiro nome do usuário Super Admin criado no primeiro deploy
SEED_SUPER_ADMIN_FIRST_NAME="Admin"
# Sobrenome do usuário Super Admin
SEED_SUPER_ADMIN_LAST_NAME="Clínica"
# E-mail de login do Super Admin inicial
SEED_SUPER_ADMIN_EMAIL="admin@suaclinica.com.br"
# Senha forte temporária usada apenas para rodar `npm run db:seed` — APAGUE esta linha logo depois!
SEED_SUPER_ADMIN_PASSWORD="<SENHA_FORTE_DO_SUPER_ADMIN>"
```

#### 7.3. Variáveis de Ambiente do Frontend (`/var/www/clinical-system/frontend/.env.production`)

No Vite, essas variáveis são embutidas nos arquivos finais durante o `npm run build` (se mudar alguma depois, rode `npm run build` novamente no frontend):
```dotenv
# Caminho relativo da API: o navegador usa automaticamente o mesmo domínio HTTPS via proxy do Nginx
API_URL=/api
# Nome da aplicação exibido na interface e no título da aba do navegador
APP_NAME="Nome da Sua Clínica"
# Prefixo das rotas internas da área autenticada
APP_ROUTE_ROOT="/app"
# Nome da clínica exibido nos PDFs gerados no frontend
CLINIC_NAME="Nome da Sua Clínica"
# Endereço completo da clínica exibido no cabeçalho/rodapé dos PDFs
CLINIC_ADDRESS="Rua Exemplo, 123 - Bairro, Cidade - UF"
```

---

### Etapa 8 — Subir Serviços na Ordem Correta (Docker → Migrations/Seed → Builds → API → WhatsApp → Nginx)

#### 8.1. Subir PostgreSQL 16 e Redis 7 (Docker)
```bash
# Entra na pasta do backend onde está o docker-compose.prod.yml
cd /var/www/clinical-system/backend

# Lê as senhas do .env e sobe postgres e redis em segundo plano ("-d" = detached)
docker compose -f docker-compose.prod.yml --env-file .env up -d

# Lista os containers para conferir se ambos mostram status "healthy" (saudáveis)
docker compose -f docker-compose.prod.yml ps

# CONFIRMAÇÃO DE SEGURANÇA: deve mostrar APENAS 127.0.0.1:5432 e 127.0.0.1:6379 (nunca 0.0.0.0!)
sudo ss -tulpn | grep -E '5432|6379'
```

#### 8.2. Compilar Backend, Rodar Migrations e Seed Inicial
```bash
# Garante que está dentro da pasta do backend
cd /var/www/clinical-system/backend

# Instala exatamente as versões travadas no package-lock.json ("ci" = clean install, ideal para produção)
npm ci

# Compila o TypeScript (src/) para JavaScript otimizado (dist/) e resolve os aliases @/
npm run build

# Aplica todas as migrations do Drizzle no PostgreSQL (cria tabelas, índices e constraints)
npm run db:migrate

# Popula permissões, departamentos padrão e cria o primeiro usuário Super Admin (rodar só no 1º deploy)
npm run db:seed
```
> [!IMPORTANT]
> Após confirmar que o `db:seed` criou o Super Admin, abra `/var/www/clinical-system/backend/.env` e **apague a linha `SEED_SUPER_ADMIN_PASSWORD`**.

#### 8.3. Compilar Frontend (gera `frontend/dist/`)
```bash
# Entra na pasta do frontend
cd /var/www/clinical-system/frontend

# Instala exatamente as dependências travadas no package-lock.json
npm ci

# Gera o pacote final estático otimizado dentro de /var/www/clinical-system/frontend/dist
npm run build
```

#### 8.4. Criar pasta da sessão WhatsApp e instalar serviços `systemd`
```bash
# Cria a pasta onde o WhatsApp salva o login do celular (LocalAuth)
mkdir -p /var/www/clinical-system/backend/storage/wwebjs_auth

# Permissão 700: somente o usuário deploy pode ler/alterar os dados de sessão do WhatsApp
chmod 700 /var/www/clinical-system/backend/storage/wwebjs_auth

# Copia o arquivo de serviço da API para o diretório oficial do systemd no Ubuntu
sudo cp /var/www/clinical-system/docs/deploy/api.service /etc/systemd/system/clinical-api.service

# Copia o arquivo de serviço do Worker de E-mail para o systemd
sudo cp /var/www/clinical-system/docs/deploy/mail-worker.service /etc/systemd/system/clinical-mail.service

# Copia o arquivo de serviço do Worker de WhatsApp para o systemd
sudo cp /var/www/clinical-system/docs/deploy/whatsapp-worker.service /etc/systemd/system/clinical-whatsapp.service

# Faz o systemd reler a pasta para reconhecer os três novos serviços instalados
sudo systemctl daemon-reload
```

#### 8.5. Ligar Backend API PRIMEIRO e validar `/health`
```bash
# Habilita a API para iniciar sozinha se a VPS reiniciar ("enable") e já liga agora ("--now")
sudo systemctl enable --now clinical-api

# Mostra o estado atual do serviço sem abrir paginador travando o terminal ("--no-pager")
sudo systemctl status clinical-api --no-pager

# Testa a API localmente: "-f" falha em erro HTTP, "-s" modo silencioso, "-S" mostra erro se houver
curl -fsS http://127.0.0.1:3333/health && echo ""
```

#### 8.6. Ligar Worker de E-mail DEPOIS da API
```bash
# Só execute após /health acima responder HTTP 200! Habilita no boot e inicia o worker agora
sudo systemctl enable --now clinical-mail

# Confere se o serviço está "active (running)"
sudo systemctl status clinical-mail --no-pager

# Exibe as últimas 50 linhas de log do worker para confirmar a conexão SMTP e o processamento da fila
sudo journalctl -u clinical-mail -n 50 --no-pager
```

#### 8.7. Ligar Worker de WhatsApp DEPOIS da API
```bash
# Só execute após /health acima responder HTTP 200! Habilita no boot e inicia o worker agora
sudo systemctl enable --now clinical-whatsapp

# Confere se o serviço está "active (running)"
sudo systemctl status clinical-whatsapp --no-pager

# Exibe as últimas 50 linhas de log do worker para confirmar que o Chrome iniciou sem erros
sudo journalctl -u clinical-whatsapp -n 50 --no-pager
```

---

### Etapa 9 — Configurar Nginx + Certificado SSL (HTTPS)

```bash
# Copia o template de configuração do Nginx para a pasta de sites disponíveis
sudo cp /var/www/clinical-system/docs/deploy/nginx.conf /etc/nginx/sites-available/clinical-system

# Abre o arquivo para trocar "app.suaclinica.com.br" (linha server_name) pelo seu domínio real
sudo nano /etc/nginx/sites-available/clinical-system

# Cria um atalho simbólico em sites-enabled ativando o site no Nginx
sudo ln -s /etc/nginx/sites-available/clinical-system /etc/nginx/sites-enabled/

# Remove o site de boas-vindas padrão do Ubuntu ("-f" ignora se já tiver sido removido)
sudo rm -f /etc/nginx/sites-enabled/default

# Valida a sintaxe de todos os arquivos do Nginx antes de aplicar (evita derrubar o servidor por erro de digitação)
sudo nginx -t

# Recarrega o Nginx aplicando a nova configuração sem derrubar conexões ativas
sudo systemctl reload nginx

# Pede certificado SSL grátis ao Let's Encrypt para o domínio (-d), redireciona HTTP->HTTPS, ativa HSTS e OCSP stapling
sudo certbot --nginx -d app.suaclinica.com.br --redirect --hsts --staple-ocsp

# Simula uma renovação automática ("--dry-run") sem alterar nada para garantir que o SSL vai renovar sozinho
sudo certbot renew --dry-run
```

> [!TIP]
> **Webhook da Autentique (se usar assinatura digital):** Cadastre no painel da Autentique:
> `https://app.suaclinica.com.br/api/public/webhooks/autentique`

---

### Etapa 10 — Backups Diários Automatizados do PostgreSQL para o Cloudflare R2

**Por quê?** Backups semanais da VPS inteira não garantem consistência transacional do banco e podem perder até 7 dias de prontuários. Este script gera um `pg_dump` diário consistente, comprime (`gzip`), **criptografa com AES-256** (LGPD — dados de saúde) e envia para o bucket isolado `clinical-db-backups` no R2.

#### 10.1. Configurar o `rclone`
```bash
# Cria a pasta de configuração do rclone dentro da home do usuário deploy
mkdir -p ~/.config/rclone

# Cria/abre o arquivo de credenciais do rclone no editor nano
nano ~/.config/rclone/rclone.conf

# Protege o arquivo para que apenas o usuário deploy possa ler as chaves do R2
chmod 600 ~/.config/rclone/rclone.conf
```
Cole dentro do `rclone.conf`:
```ini
# Nome do "remoto" usado nos comandos rclone (ex.: rclone ls r2backups:...)
[r2backups]
# Tipo de protocolo compatível (R2 usa a API S3)
type = s3
# Ajustes internos específicos para o Cloudflare R2
provider = Cloudflare
# Access Key ID do Token 2 (restrito apenas ao bucket de backups!)
access_key_id = <R2_BACKUP_ACCESS_KEY_ID>
# Secret Access Key do Token 2
secret_access_key = <R2_BACKUP_SECRET_ACCESS_KEY>
# Endereço S3 da sua conta Cloudflare R2
endpoint = https://<SEU_ACCOUNT_ID>.r2.cloudflarestorage.com
# Garante que os arquivos enviados permaneçam privados
acl = private
# Evita que o rclone tente criar ou listar permissões extras de bucket (funciona com tokens restritos)
no_check_bucket = true
```
Teste a conexão:
```bash
# Lista os buckets acessíveis para confirmar que o token e o endpoint estão corretos
rclone lsd r2backups:
```

#### 10.2. Gerar senha de criptografia dos backups (LGPD)
```bash
# Cria a pasta onde ficarão o script de backup, a senha e o log
mkdir -p /home/deploy/backups

# Permissão 700: só o usuário deploy pode entrar ou listar essa pasta
chmod 700 /home/deploy/backups

# Gera uma senha aleatória fortíssima em base64 (48 bytes) e salva no arquivo oculto .backup-passphrase
openssl rand -base64 48 > /home/deploy/backups/.backup-passphrase

# Restringe leitura/escrita da senha exclusivamente ao usuário deploy
chmod 600 /home/deploy/backups/.backup-passphrase
```
> [!CAUTION]
> **Obrigatório:** Guarde uma cópia dessa senha em um cofre de senhas seguro (ex.: Bitwarden/1Password) **fora da VPS**. Sem ela, não é possível descriptografar os backups se você perder o servidor.

#### 10.3. Instalar e testar o script de backup
```bash
# Copia o template do script de backup para a pasta /home/deploy/backups
cp /var/www/clinical-system/docs/deploy/backup-postgres.sh /home/deploy/backups/backup-postgres.sh

# Permissão 700: somente o usuário deploy pode ler, editar e executar o script
chmod 700 /home/deploy/backups/backup-postgres.sh

# Executa um backup real imediatamente para validar que tudo funciona
/home/deploy/backups/backup-postgres.sh

# Lista os arquivos enviados ao bucket R2 para confirmar que o .sql.gz.gpg chegou lá
rclone ls r2backups:clinical-db-backups/daily
```

#### 10.4. Agendar todo dia às 03:00 (Cron)
```bash
# Abre a tabela de tarefas agendadas (crontab) do usuário deploy
crontab -e
```
Adicione esta linha no final:
```cron
# Formato: minuto(0) hora(3) dia(*) mês(*) dia-da-semana(*) -> roda todo dia às 03:00 da manhã
# ">>" acrescenta a saída ao arquivo backup.log | "2>&1" envia mensagens de erro para o mesmo log
0 3 * * * /home/deploy/backups/backup-postgres.sh >> /home/deploy/backups/backup.log 2>&1
```

#### 10.5. Como restaurar um backup (em caso de emergência)
```bash
# 1) Baixa o arquivo criptografado do R2 para /tmp/restore.sql.gz.gpg (troque DATA pelo nome real do arquivo)
rclone copyto r2backups:clinical-db-backups/daily/clinical_DATA.sql.gz.gpg /tmp/restore.sql.gz.gpg

# 2) Descriptografa com a sua passphrase, descompacta com gunzip e salva o SQL puro em /tmp/restore.sql
gpg --batch --yes --decrypt --passphrase-file /home/deploy/backups/.backup-passphrase /tmp/restore.sql.gz.gpg | gunzip > /tmp/restore.sql

# 3) Injeta o SQL dentro do container "postgres" (atenção: restaura os dados no banco informado)
docker exec -i postgres psql -U clinical_prod -d clinical_db < /tmp/restore.sql

# 4) Apaga imediatamente os arquivos temporários descriptografados do disco por segurança (LGPD)
rm -f /tmp/restore.sql.gz.gpg /tmp/restore.sql
```

---

### Etapa 11 — Instalar o Script de Atualizações Futuras (`deploy.sh`)

```bash
# Copia o script de atualização automática para a home do usuário deploy
cp /var/www/clinical-system/docs/deploy/deploy.sh /home/deploy/deploy.sh

# Torna o script executável ("+x") para poder rodá-lo diretamente
chmod +x /home/deploy/deploy.sh
```
Sempre que enviar código novo para o Git, basta rodar na VPS:
```bash
# Executa o ciclo completo: git pull -> build/migrate backend -> build frontend -> restart API (/health) -> restart WhatsApp
/home/deploy/deploy.sh
```

---

## 6. Checklist de Validação Pós-Deploy

- [ ] **Docker sem portas expostas:** `sudo ss -tulpn | grep -E '5432|6379'` mostra **apenas `127.0.0.1`**.
- [ ] **HTTPS e Redirect:** `http://app.suaclinica.com.br` redireciona automaticamente para `https://` com cadeado válido.
- [ ] **Health Check:** `curl -s https://app.suaclinica.com.br/health` retorna HTTP `200`.
- [ ] **Login + Cookie:** Login com Super Admin + F5 mantém a sessão autenticada (valida `COOKIE_SAME_SITE="strict"` + `TRUST_PROXY_HOPS`).
- [ ] **Upload Cloudflare R2:** Enviar avatar ou anexo no navegador retorna `200` sem erro de CORS.
- [ ] **Painel de TV (SSE):** Permanece conectado por mais de 2 minutos sem queda.
- [ ] **E-mail transacional:** "Esqueci minha senha" entrega o e-mail e `sudo journalctl -u clinical-mail -f` mostra o worker dedicado processando a fila com SMTP saudável.
- [ ] **Worker de WhatsApp:** `sudo journalctl -u clinical-whatsapp -f` mostra inicialização limpa sem erro de Chrome; abrir o módulo WhatsApp no sistema e **conectar via QR Code**.
- [ ] **Backup no R2:** Arquivo `.sql.gz.gpg` aparece em `rclone ls r2backups:clinical-db-backups/daily`.
- [ ] **Logs da API:** `sudo journalctl -u clinical-api -f` sem erros de Postgres, Redis ou R2.

---

## 7. Operação com 2 Unidades (2 VPS Independentes)

Para duas clínicas em cidades diferentes com cadastros separados, siga as Etapas 1 a 6 **de forma idêntica nas duas VPS** (8 GB RAM / 2 vCPU / 100 GB NVMe cada). Você **pode usar a mesma conta da Cloudflare** (DNS + R2) para as duas unidades, desde que **buckets e tokens fiquem isolados**.

### 7.1. Mesma conta Cloudflare R2 — Buckets e Tokens separados

O `S3_ENDPOINT` (`https://<SEU_ACCOUNT_ID>.r2.cloudflarestorage.com`) e o `S3_REGION="auto"` são os mesmos nas duas VPS, mas crie **4 buckets privados** e **4 API Tokens** restritos (1 token com permissão *Object Read & Write* **apenas** para o seu respectivo bucket):

| Recurso | VPS 1 (Cidade 1) | VPS 2 (Cidade 2) | Regra |
| :--- | :--- | :--- | :--- |
| Bucket de arquivos | `cidade1-uploads` | `cidade2-uploads` | Privado + CORS apenas do próprio subdomínio |
| Token de arquivos | `cidade1-app-uploads` | `cidade2-app-uploads` | Restrito somente ao próprio bucket `*-uploads` |
| Bucket de backups | `cidade1-db-backups` | `cidade2-db-backups` | Privado + *Lifecycle rule* expirando após 30 dias |
| Token de backups | `cidade1-db-backups` | `cidade2-db-backups` | Restrito somente ao próprio bucket `*-db-backups` |

No **CORS Policy** de cada bucket de uploads, informe apenas o subdomínio daquela unidade:
- `cidade1-uploads` → `"AllowedOrigins": ["https://cidade1.suaclinica.com.br"]`
- `cidade2-uploads` → `"AllowedOrigins": ["https://cidade2.suaclinica.com.br"]`

Assim, mesmo compartilhando a mesma conta Cloudflare (com uma única fatura e painel), a VPS 1 **não consegue ler nem apagar** arquivos ou backups da VPS 2.

### 7.2. Apontamentos DNS na mesma zona Cloudflare

| Tipo | Nome | Destino | Proxy |
| :--- | :--- | :--- | :--- |
| `A` | `cidade1` | `IP_DA_VPS_1` | **DNS Only (Nuvem Cinza)** |
| `A` | `cidade2` | `IP_DA_VPS_2` | **DNS Only (Nuvem Cinza)** |

### 7.3. O que DEVE ser único em cada VPS

> [!CAUTION]
> **Nunca copie o `.env` nem a `.backup-passphrase` de uma VPS para a outra.** Gere valores independentes em cada servidor.

| Item | VPS 1 vs VPS 2 |
| :--- | :--- |
| Segredos (`JWT_SECRET`, `TWO_FACTOR_ENCRYPTION_KEY`, `MAIL_OUTBOX_ENCRYPTION_KEY`, `WHATSAPP_OUTBOX_ENCRYPTION_KEY`, `DB_PASSWORD`, `REDIS_PASSWORD`) | **Gerar 6 novos com `openssl rand -hex` em cada VPS** |
| `FRONTEND_URL` e `server_name` no Nginx | `https://cidade1.suaclinica.com.br` vs `https://cidade2.suaclinica.com.br` |
| `CLINIC_NAME` (backend/frontend) e `CLINIC_ADDRESS` (frontend) | Nome e endereço físico de cada unidade |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Bucket e token da própria cidade |
| `R2_DEST` em `/home/deploy/backups/backup-postgres.sh` e credenciais do `rclone.conf` | `r2backups:cidade1-db-backups/daily` vs `r2backups:cidade2-db-backups/daily` |
| `/home/deploy/backups/.backup-passphrase` | Gerar uma diferente em cada VPS (e guardar ambas no cofre de senhas identificadas por cidade) |
| Sessão do WhatsApp (`wwebjs_auth`) | Número de WhatsApp próprio de cada unidade |

### 7.4. Atualizando as duas VPS em sequência (do seu computador)

Depois de fazer `git push`, rode o deploy primeiro na Cidade 1; se tudo subir saudável, só então atualize a Cidade 2:

**PowerShell (Windows):**
```powershell
# Conecta por SSH na VPS 1 e executa o script de deploy
ssh deploy@IP_DA_VPS_1 '/home/deploy/deploy.sh'
# Só atualiza a VPS 2 se o último comando terminou sem erro (código de saída 0)
if ($LASTEXITCODE -eq 0) {
    ssh deploy@IP_DA_VPS_2 '/home/deploy/deploy.sh'
}
```

**Bash (Linux/macOS/Git Bash):**
```bash
# Atualiza a VPS 1; o operador "&&" só dispara a VPS 2 se a VPS 1 concluir com sucesso
ssh deploy@IP_DA_VPS_1 '/home/deploy/deploy.sh' && ssh deploy@IP_DA_VPS_2 '/home/deploy/deploy.sh'
```
