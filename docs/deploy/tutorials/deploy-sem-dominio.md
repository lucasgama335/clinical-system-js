# Guia de Deploy sem Domínio com HTTPS no IP da VPS (Caddy + Let's Encrypt `shortlived` + Docker + Cloudflare R2)

Este guia adapta o [guia principal de produção](./README.md) para rodar o **Clinical System** em uma VPS Ubuntu usando **apenas o IP público com HTTPS real e válido** (ex.: `https://123.45.67.89`), **sem precisar comprar ou apontar domínio**.

Cada etapa explica **o que estamos fazendo**, **por que é necessário** e **o que cada linha de comando ou configuração faz** para que mesmo alguém sem experiência prévia com servidores consiga seguir com segurança. Todos os comentários que começam com `#` nos comandos e arquivos `.env`/`Caddyfile`/`rclone.conf`/`crontab` podem ser copiados juntos sem quebrar nada — eles servem apenas como explicação. *(Somente em arquivos `.json`, não coloque comentários dentro do bloco JSON.)*

### Por que o **Caddy** é a ferramenta ideal aqui?
O **Let's Encrypt** emite certificados públicos confiáveis diretamente para endereços IP (IPv4/IPv6 públicos) através do perfil **`shortlived`** (validade de ~6 dias, validação via HTTP-01 na porta 80).

Como o certificado renova a cada poucos dias, **Caddy** é muito mais simples e confiável que `Nginx + Certbot/acme.sh`:
- **Substitui Nginx + Certbot** em um único serviço (`caddy`) e um `Caddyfile` curto e legível.
- **Emissão e renovação automáticas nativas** do perfil `shortlived` (sem cron jobs extras, sem risco de esquecer `--reloadcmd` e perder o certificado).
- **Redirecionamento HTTP → HTTPS**, compressão `zstd`/`gzip` e **SSE do Painel de TV** (`flush_interval -1`) funcionam de fábrica.
- **HTTPS real libera tudo na aplicação:** cookies `Secure: true`, **ditado por voz**, **cópia rápida (CPF/telefone)**, **Wake Lock no Painel de TV** e tráfego criptografado (LGPD).

> [!NOTE]
> **Únicos pontos de atenção de usar apenas o IP (mesmo com HTTPS):**
> 1. **A porta `80/tcp` precisa permanecer aberta** no firewall para o Let's Encrypt validar o desafio HTTP-01 nas renovações automáticas (a cada ~3–4 dias).
> 2. **E-mail transacional (SMTP):** o provedor SMTP ainda exige um remetente (`SMTP_FROM`) válido/verificado (um domínio que você já possua para e-mail ou o modo sandbox do provedor).
> 3. **Se o IP público da VPS mudar**, você precisará atualizar o IP no `Caddyfile`, em `FRONTEND_URL` no `.env` do backend e no CORS do bucket R2.

### Arquivos de template relacionados (`docs/deploy/`)
- [api.service](../api.service) — Serviço `systemd` do Backend API (`clinical-api`).
- [mail-worker.service](../mail-worker.service) — Serviço `systemd` do Worker de E-mail (`clinical-mail`).
- [whatsapp-worker.service](../whatsapp-worker.service) — Serviço `systemd` do Worker de WhatsApp (`clinical-whatsapp`).
- [backup-postgres.sh](../backup-postgres.sh) — Script de backup diário do PostgreSQL (gzip + AES-256 + Cloudflare R2).
- [deploy.sh](../deploy.sh) — Script para atualizações futuras (`git pull`, build, migrate e restart na ordem correta).
- [README.md](./README.md) — Guia completo com domínio próprio (`Nginx + Certbot`).
- [monitoramento.md](./monitoramento.md) — Guia de monitoramento no dia a dia.

---

## 1. Visão Geral da Arquitetura (HTTPS direto no IP)

```mermaid
flowchart TB
    User["Navegador (Equipe / Pacientes / Painel TV)"] -->|"HTTPS (porta 443 · https://IP_DA_VPS)"| Caddy["Caddy (Proxy Reverso + SSL Automático IP + Estáticos)"]
    LE["Let's Encrypt (Perfil shortlived · HTTP-01)"] <-->|"Porta 80 (validação e renovação)"| Caddy
    User -->|"Upload direto PUT pré-assinado (HTTPS)"| R2App["Cloudflare R2 (Bucket: clinical-uploads)"]

    subgraph VPS["VPS Ubuntu (2 vCPU · 8 GB RAM · 100 GB NVMe)"]
        Caddy -->|"Arquivos estáticos (/)"| Dist["Frontend Build (frontend/dist)"]
        Caddy -->|"Proxy HTTP + SSE (/api, /health)"| API["Backend API (Node.js nativo · 127.0.0.1:3333)"]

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

### Como funciona a segurança dos cookies aqui?
O Caddy entrega o frontend (`frontend/dist`) em `/` e faz proxy de `/api/` para `127.0.0.1:3333` na mesma origem (`https://IP_DA_SUA_VPS`). Como `FRONTEND_URL` começa com `https://`, o backend ativa automaticamente:
- Cookies `HttpOnly` + **`Secure: true`** + `COOKIE_SAME_SITE="strict"`;
- CSRF/CORS restrito exatamente a `https://IP_DA_SUA_VPS`;
- Cadeado válido sem nenhum alerta de segurança no navegador.

---

## 2. Dimensionamento para a VPS (2 vCPU · 8 GB RAM · 100 GB NVMe)

| Componente | RAM estimada | Observação |
| :--- | :--- | :--- |
| Ubuntu + Caddy | ~250 – 350 MB | Muito leve |
| PostgreSQL 16 (Docker) | ~1,0 – 1,5 GB | Confortável para clínica de pequeno/médio porte |
| Redis 7 (Docker) | ~150 – 300 MB | Cache, rate limit e desafios 2FA |
| Backend API (Node.js) | ~300 – 800 MB | Picos temporários durante importação de tomografias DICOM |
| Worker de E-mail (Node.js) | ~100 – 250 MB | Fila transacional, SMTP e renderização de templates |
| Worker WhatsApp (Chrome) | ~500 – 900 MB | Ativo desde o primeiro deploy (`WHATSAPP_ENABLED="true"`) |
| **Folga + Cache de disco** | **~4,5 GB livres** | + **4 GB de Swap em NVMe** como proteção contra picos |

> [!TIP]
> **Espaço em disco (100 GB NVMe):** Importações de tomografias aceitam ZIPs de até 2 GB (`TOMOGRAPHY_MAX_ARCHIVE_BYTES`) e descompactação de até 8 GB (`TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES`). Mantenha pelo menos **20 GB livres** no disco e monitore com `df -h`.

---

## 3. O que ter em mãos antes de começar

1. **IP público IPv4 da VPS** (ex.: `123.45.67.89`) — substitua `IP_DA_SUA_VPS` em todos os comandos e arquivos abaixo.
2. **E-mail válido** para receber avisos do Let's Encrypt no `Caddyfile`.
3. **Conta na Cloudflare com R2 ativado** (não precisa ter domínio na Cloudflare para usar o R2 — vamos criar **2 buckets** e **2 tokens de API**).
   - *(Opcional)* Para testar sem R2, é possível usar `STORAGE_DRIVER="local"` no `.env` do backend (mas inclua a pasta `storage/` no seu backup).
4. **Provedor SMTP** para e-mails transacionais (ex.: Resend, Amazon SES, Postmark, Brevo, Zoho).
5. **Celular da clínica com WhatsApp** para escanear o QR Code de pareamento.
6. **Chaves opcionais:** `AUTENTIQUE_API_TOKEN` / `AUTENTIQUE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `SENTRY_DSN`.

---

## 4. Ordem de Inicialização e Desligamento dos Serviços

### Ordem de Inicialização (Subida)
1. **Docker: `postgres` + `redis`** — São a base de tudo. Aguarde ambos ficarem `healthy`.
2. **Migrations (`npm run db:migrate`) + Seed inicial (`npm run db:seed`)** — Cria todas as tabelas antes de qualquer processo consultar o banco. *(O `db:seed` roda apenas no 1º deploy.)*
3. **Build estático do Frontend (`frontend`: `npm ci && npm run build`)** — Gera `frontend/dist/` para o Caddy entregar.
4. **Backend API (`clinical-api.service`)** — Sobe **antes** dos workers. Valide `curl -fsS http://127.0.0.1:3333/health` retornando HTTP `200`.
5. **Worker de E-mail (`clinical-mail.service`)** — Sobe **depois** da API.
6. **Worker de WhatsApp (`clinical-whatsapp.service`)** — Sobe **depois** da API.
7. **Caddy (`caddy validate` + `systemctl reload caddy`)** — Emite o certificado HTTPS do IP automaticamente e abre o acesso em `https://IP_DA_SUA_VPS`.

### Ordem de Desligamento / Manutenção (Inversa)
1. `sudo systemctl stop clinical-whatsapp` — encerra envios e o Chrome com segurança.
2. `sudo systemctl stop clinical-api` — finaliza requisições e importações DICOM em andamento.
3. `sudo systemctl stop clinical-mail` — finaliza o lote de e-mails SMTP em andamento.
4. `docker compose -f docker-compose.prod.yml down` — apenas se for fazer manutenção no banco/Redis.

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
*(Na flag `-aG`: `-a` significa acrescentar e `-G` indica o grupo; sem `-a`, o usuário perderia os outros grupos dele.)*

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
- **UFW (Firewall):** Fecha todas as portas da VPS, deixando abertas apenas SSH (`22`), HTTP (`80` — obrigatória para validação e renovação do certificado HTTPS do IP pelo Let's Encrypt) e HTTPS (`443`).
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

# Regra padrão de saída: permite que a VPS faça conexões para fora (apt, R2, SMTP, Let's Encrypt, GitHub)
sudo ufw default allow outgoing

# Libera a porta do SSH (geralmente 22) para você não se trancar fora do servidor!
sudo ufw allow OpenSSH

# Libera a porta 80 (HTTP — OBRIGATÓRIA para o Let's Encrypt validar o IP nas renovações e redirecionar para HTTPS)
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

### Etapa 3 — Instalar Serviços Base (Node.js 22, Caddy, Docker, Rclone e Google Chrome)

**O que é cada um:**
- **Git:** Baixa e atualiza o código do projeto.
- **Node.js 22 LTS + `build-essential`:** Roda o backend e os workers nativos, compila o frontend e suporta pacotes nativos (`argon2`, `sharp`).
- **Caddy:** Servidor web que entrega o frontend, repassa `/api` para o backend e gera/renova automaticamente o certificado HTTPS do IP via Let's Encrypt (`shortlived`).
- **Docker + Compose:** Usado **somente** para PostgreSQL 16 e Redis 7.
- **Rclone + GnuPG:** Criptografa e envia os backups diários do banco para o Cloudflare R2.
- **Google Chrome estável (`.deb`):** Usado pelo Worker de WhatsApp (`whatsapp-web.js` / Puppeteer). Instalamos o `.deb` oficial porque o `chromium` via Snap do Ubuntu costuma falhar por restrições de sandbox.

> [!IMPORTANT]
> **Não instale Nginx junto com o Caddy**, pois ambos disputam as portas `80` e `443`. Se o Nginx já vier instalado na imagem da sua VPS, desative-o antes (`sudo systemctl disable --now nginx`).

```bash
# --- Ferramentas base ---
# curl: baixa arquivos/scripts via terminal | git: controle de versão | build-essential: compilador C/C++ (argon2/sharp)
# ca-certificates: certificados HTTPS confiáveis | gnupg: criptografia dos backups e chaves | lsb-release: descobre a versão do Ubuntu
# unzip: descompactar arquivos | rclone: cliente para enviar backups ao Cloudflare R2
# debian-keyring / debian-archive-keyring / apt-transport-https: suporte ao repositório oficial do Caddy
sudo apt install -y curl git build-essential ca-certificates gnupg lsb-release unzip rclone debian-keyring debian-archive-keyring apt-transport-https

# --- 1) Node.js 22 LTS ---
# Baixa e executa o script oficial da NodeSource que adiciona o repositório do Node.js 22 ao Ubuntu
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -

# Instala o Node.js 22 LTS e o gerenciador de pacotes npm
sudo apt install -y nodejs

# Confirma as versões instaladas do Node e do npm
node -v && npm -v

# --- 2) Caddy (repositório oficial — versão atual com suporte ao perfil shortlived para IP) ---
# Baixa a chave pública oficial do Caddy e salva em formato binário confiável para o apt
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg

# Adiciona o repositório oficial estável do Caddy na lista de fontes do apt
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list

# Atualiza o índice de pacotes para enxergar o novo repositório do Caddy
sudo apt update

# Instala o servidor web Caddy
sudo apt install -y caddy

# Mostra a versão instalada (confirme que é v2.10 ou superior, exigida pelo perfil shortlived)
caddy version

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
1. O arquivo `backend/docker-compose.prod.yml` já faz bind restrito ao loopback `127.0.0.1`:
   - `127.0.0.1:5432:5432` (PostgreSQL aceita conexões **somente** de dentro da própria VPS)
   - `127.0.0.1:6379:6379` (Redis aceita conexões **somente** de dentro da própria VPS)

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
   - `"max-file": "5"` — mantém no máximo 5 arquivos por container (limite de 50 MB por container, evitando lotar o disco).
   - `"live-restore": true` — mantém os containers rodando mesmo se o daemon do Docker for reiniciado para atualização.

   ```bash
   # Reinicia o Docker para aplicar as configurações do daemon.json
   sudo systemctl restart docker
   ```

---

### Etapa 5 — Configurar o Cloudflare R2 (Uploads + Backups)

No painel da Cloudflare → **R2 Object Storage** *(você não precisa ter domínio cadastrado na Cloudflare para usar o R2)*:

1. **Crie 2 buckets privados** (com **acesso público DESATIVADO** em ambos):
   - **`clinical-uploads`**: avatares, anexos de pacientes, documentos assinados e tomografias DICOM.
   - **`clinical-db-backups`**: exclusivo para os backups diários do PostgreSQL.
     - Em `clinical-db-backups` → **Settings → Object lifecycle rules**, adicione uma regra para **expirar objetos após 30 dias** (ou 90 dias). Assim o armazenamento nunca cresce infinitamente.

2. **Configure CORS no bucket `clinical-uploads` (OBRIGATÓRIO!):**
   Sem isso, **todos os uploads falharão no navegador**, pois o frontend envia arquivos diretamente para o R2 via URL pré-assinada (`PUT`).
   Em `clinical-uploads` → **Settings → CORS Policy**, cole (trocando `IP_DA_SUA_VPS` pelo seu IP real, sem barra no final):
   ```json
   [
     {
       "AllowedOrigins": [
         "https://IP_DA_SUA_VPS"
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
   - `"AllowedOrigins"` — libera acesso **somente** para requisições vindas de `https://IP_DA_SUA_VPS` (nenhum outro site consegue enviar arquivos para o seu bucket).
   - `"AllowedMethods"` — permite enviar arquivo (`PUT`), baixar/visualizar (`GET`) e consultar tamanho/existência (`HEAD`).
   - `"AllowedHeaders"` — libera os cabeçalhos HTTP obrigatórios usados pelo navegador durante o upload direto (`Content-Type` e `Content-Length`).
   - `"ExposeHeaders": ["ETag"]` — permite que o navegador leia o identificador de integridade (`ETag`) retornado pelo R2 após o upload.
   - `"MaxAgeSeconds": 3600` — o navegador guarda essa permissão CORS em cache por 1 hora (3600s), evitando checagens extras a cada arquivo enviado.

3. **Crie 2 API Tokens separados** (**R2 → Manage R2 API Tokens → Create API Token**):
   - **Token 1 (`clinical-app-uploads`):** Permissão **Object Read & Write** restrita **somente** ao bucket `clinical-uploads`. Anote `Access Key ID`, `Secret Access Key` e o endpoint `https://<SEU_ACCOUNT_ID>.r2.cloudflarestorage.com`.
   - **Token 2 (`clinical-db-backups`):** Permissão **Object Read & Write** restrita **somente** ao bucket `clinical-db-backups`. Usado apenas pelo script de backup (`rclone`), isolando os backups da aplicação.

---

### Etapa 6 — Clonar o Projeto e Configurar as Variáveis de Ambiente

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

#### 6.1. Gerar segredos criptográficos fortes
O backend (`backend/src/env/index.ts`) **impede a inicialização em produção** se qualquer chave for fraca, placeholder ou repetida entre serviços. Execute cada linha abaixo e anote os 6 valores gerados:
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

#### 6.2. Variáveis de Ambiente do Backend (`/var/www/clinical-system/backend/.env`)

```bash
# Cria/abre o arquivo de variáveis secretas do backend no editor nano
nano /var/www/clinical-system/backend/.env

# Protege o arquivo para que SOMENTE o usuário deploy possa ler e editar (outros usuários são bloqueados)
chmod 600 /var/www/clinical-system/backend/.env
```

Cole o conteúdo abaixo substituindo `<...>` e `IP_DA_SUA_VPS`:

```dotenv
# =========================
# 1. Servidor & Proxy (HTTPS direto no IP via Caddy)
# =========================
# Ativa modo de produção (habilita validações rígidas de segurança, cookies Secure e otimizações)
NODE_ENV="production"
# Porta interna onde a API Node.js vai escutar (acessada apenas localmente pelo Caddy)
SERVER_PORT=3333
# Quantos proxies existem na frente da API para identificar o IP real (1 = apenas o Caddy)
TRUST_PROXY_HOPS=1
# Endereço público HTTPS da VPS usando o IP (ativa automaticamente cookies Secure: true!)
FRONTEND_URL="https://IP_DA_SUA_VPS"
# Origens HTTPS adicionais permitidas no CORS separadas por vírgula (vazio pois tudo roda no mesmo IP)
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
# Política SameSite do cookie de refresh token ("strict" = proteção máxima contra CSRF na mesma origem)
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
# Senha forte do PostgreSQL (use o valor gerado no passo 5 da etapa 6.1 — deve ser idêntica à senha na DATABASE_URL)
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
# Chave secreta usada para assinar e validar tokens JWT (passo 1 da etapa 6.1)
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
# Chave AES-256 para criptografar os segredos de 2FA (Google Authenticator) no banco — passo 2 da etapa 6.1
TWO_FACTOR_ENCRYPTION_KEY="<CHAVE_HEX_DO_PASSO_2>"
# Chave anterior usada apenas durante rotação planejada de chaves (normalmente vazio)
TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY=""
# Nome exibido no aplicativo autenticador (Google Authenticator / Authy)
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
# Senha obrigatória do Redis em produção (passo 6 da etapa 6.1)
REDIS_PASSWORD="<SENHA_HEX_DO_PASSO_6>"
# Desativado porque a conexão ocorre localmente em 127.0.0.1 dentro da própria VPS
REDIS_TLS="false"
# Tempo máximo em ms esperando resposta de um comando do Redis (evita travar requisições em falhas)
REDIS_COMMAND_TIMEOUT_MS=1500
# Tempo máximo em ms para estabelecer a conexão inicial com o Redis no boot da API
REDIS_CONNECT_TIMEOUT_MS=3000

# =========================
# 6. E-mail (SMTP + Outbox)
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
# Remetente verificado no seu provedor SMTP (ex.: Clínica <noreply@seudominio-verificado.com>)
SMTP_FROM="Clínica <seu-remetente-verificado>"
# Chave AES-256 para criptografar e-mails pendentes na fila do banco (distinta da 2FA — passo 3 da etapa 6.1)
MAIL_OUTBOX_ENCRYPTION_KEY="<CHAVE_HEX_DO_PASSO_3>"
# Chave anterior usada apenas durante rotação planejada da chave de e-mail (normalmente vazio)
MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY=""
# Intervalo em ms entre verificações da fila de e-mails
MAIL_WORKER_POLL_INTERVAL_MS=10000
# Quantidade máxima de e-mails buscados por lote na fila
MAIL_WORKER_BATCH_SIZE=10
# Quantidade máxima de envios SMTP simultâneos dentro de um lote
MAIL_WORKER_CONCURRENCY=5

# =========================
# 7. Storage (Cloudflare R2)
# =========================
# "s3" usa Cloudflare R2; para testar sem R2 no disco da VPS, mude para "local"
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
# 10. WhatsApp (Worker Dedicado)
# =========================
# Habilita o módulo e o worker dedicado de WhatsApp em produção
WHATSAPP_ENABLED="true"
# Chave AES-256 para criptografar payloads na fila de saída do WhatsApp (distinta das demais — passo 4 da etapa 6.1)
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

#### 6.3. Variáveis de Ambiente do Frontend (`/var/www/clinical-system/frontend/.env.production`)

No Vite, essas variáveis ficam embutidas nos arquivos finais durante o `npm run build` (se mudar alguma depois, rode `npm run build` novamente no frontend):
```dotenv
# Caminho relativo da API: o navegador usa automaticamente https://IP_DA_SUA_VPS/api via Caddy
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

### Etapa 7 — Subir Banco, Builds e Serviços `systemd`

#### 7.1. Subir PostgreSQL 16 e Redis 7 (Docker)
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

#### 7.2. Compilar Backend, Rodar Migrations e Seed Inicial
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

#### 7.3. Compilar Frontend (gera `frontend/dist/`)
```bash
# Entra na pasta do frontend
cd /var/www/clinical-system/frontend

# Instala exatamente as dependências travadas no package-lock.json
npm ci

# Gera o pacote final estático otimizado dentro de /var/www/clinical-system/frontend/dist
npm run build
```

#### 7.4. Criar pasta da sessão WhatsApp e instalar serviços `systemd`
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

#### 7.5. Ligar Backend API PRIMEIRO e validar `/health`
```bash
# Habilita a API para iniciar sozinha se a VPS reiniciar ("enable") e já liga agora ("--now")
sudo systemctl enable --now clinical-api

# Mostra o estado atual do serviço sem abrir paginador travando o terminal ("--no-pager")
sudo systemctl status clinical-api --no-pager

# Testa a API localmente: "-f" falha em erro HTTP, "-s" modo silencioso, "-S" mostra erro se houver
curl -fsS http://127.0.0.1:3333/health && echo ""
```

#### 7.6. Ligar Worker de E-mail DEPOIS da API
```bash
# Só execute após /health acima responder HTTP 200! Habilita no boot e inicia o worker agora
sudo systemctl enable --now clinical-mail

# Confere se o serviço está "active (running)"
sudo systemctl status clinical-mail --no-pager

# Exibe as últimas 50 linhas de log do worker para confirmar a conexão SMTP e o processamento da fila
sudo journalctl -u clinical-mail -n 50 --no-pager
```

#### 7.7. Ligar Worker de WhatsApp DEPOIS da API
```bash
# Só execute após /health acima responder HTTP 200! Habilita no boot e inicia o worker agora
sudo systemctl enable --now clinical-whatsapp

# Confere se o serviço está "active (running)"
sudo systemctl status clinical-whatsapp --no-pager

# Exibe as últimas 50 linhas de log do worker para confirmar que o Chrome iniciou sem erros
sudo journalctl -u clinical-whatsapp -n 50 --no-pager
```

---

### Etapa 8 — Configurar Caddy com Certificado HTTPS Let's Encrypt no IP (`shortlived`)

Primeiro, garanta que o usuário `caddy` consegue ler os arquivos estáticos compilados do frontend:
```bash
# Permite que outros usuários (incluindo o serviço "caddy") atravessem ("+x") e leiam ("+r") as pastas até frontend/dist
chmod o+rx /var/www /var/www/clinical-system /var/www/clinical-system/frontend

# Concede leitura para todos ("a+rX" — X maiúsculo só adiciona permissão de execução em pastas, não em arquivos)
chmod -R a+rX /var/www/clinical-system/frontend/dist
```

Agora abra o arquivo de configuração do Caddy:
```bash
# Abre o Caddyfile principal no editor nano com permissão de administrador
sudo nano /etc/caddy/Caddyfile
```

Apague o que estiver lá dentro e cole este conteúdo (trocando `seu-email@exemplo.com` e `IP_DA_SUA_VPS`):

```caddyfile
# Bloco global: configurações válidas para todo o servidor Caddy
{
    # E-mail usado pela Let's Encrypt para registrar a conta ACME e enviar avisos técnicos
    email seu-email@exemplo.com
}

# Endereço atendido pelo Caddy: aqui vai o IP público da VPS (sem https:// e sem barra)
IP_DA_SUA_VPS {
    # Configurações de HTTPS (TLS) deste endereço
    tls {
        # Emissor automático de certificados públicos (ACME = Let's Encrypt)
        issuer acme {
            # Obrigatório para IPs: usa o perfil de curta duração (~6 dias), renovado sozinho pelo Caddy
            profile shortlived
        }
    }

    # Compacta respostas HTTP (HTML, JS, CSS, JSON) usando zstd ou gzip para carregar mais rápido
    encode zstd gzip

    # Informa ao navegador para sempre acessar este endereço via HTTPS durante 1 ano (31536000 segundos)
    header Strict-Transport-Security "max-age=31536000"

    # 1) Rota SSE do Painel de TV (conexão contínua em tempo real)
    handle /api/tv-panel/stream {
        # Encaminha para a API Node.js rodando internamente na porta 3333
        reverse_proxy 127.0.0.1:3333 {
            # "-1" desativa o buffer para cada chamada de senha aparecer na TV instantaneamente
            flush_interval -1
        }
    }

    # 2) Todas as demais rotas da API backend
    handle /api/* {
        # Encaminha para a API Node.js rodando internamente na porta 3333
        reverse_proxy 127.0.0.1:3333
    }

    # Rota de verificação de saúde da API
    handle /health {
        # Encaminha para o endpoint /health do backend
        reverse_proxy 127.0.0.1:3333
    }

    # 3) Arquivos JS/CSS com hash gerados pelo Vite (nunca mudam de conteúdo sem mudar o nome)
    handle /assets/* {
        # Define a pasta onde estão os arquivos estáticos compilados do frontend
        root * /var/www/clinical-system/frontend/dist
        # Diz ao navegador para guardar esses arquivos em cache por 1 ano (melhora muito a velocidade)
        header Cache-Control "public, max-age=31536000, immutable"
        # Entrega o arquivo físico correspondente ao caminho pedido
        file_server
    }

    # 4) Todas as outras rotas da interface (SPA React Router)
    handle {
        # Define a pasta raiz do frontend compilado
        root * /var/www/clinical-system/frontend/dist
        # Garante que o index.html seja sempre verificado para pegar novas versões após um deploy
        header Cache-Control "no-cache"
        # Se o arquivo não existir no disco (ex.: /app/pacientes), entrega o index.html para o React Router abrir a tela
        try_files {path} /index.html
        # Ativa o servidor de arquivos estáticos do Caddy
        file_server
    }
}
```

> [!TIP]
> **Se precisar testar sem gastar limite da Let's Encrypt**, adicione temporariamente esta linha dentro de `issuer acme { ... }`:
> ```caddyfile
> # Servidor de testes da Let's Encrypt (emite certificado não confiável apenas para validar se a porta 80 está funcionando)
> dir https://acme-staging-v02.api.letsencrypt.org/directory
> ```
> Depois que confirmar nos logs que a validação passou, **remova essa linha `dir`** e recarregue o Caddy para emitir o certificado real confiável.

Valide e ative o Caddy:
```bash
# Verifica se o Caddyfile não tem nenhum erro de digitação antes de aplicar
sudo caddy validate --config /etc/caddy/Caddyfile

# Habilita o Caddy para iniciar sozinho se a VPS reiniciar ("enable") e liga agora ("--now")
sudo systemctl enable --now caddy

# Recarrega o Caddy aplicando a nova configuração sem derrubar conexões ativas
sudo systemctl reload caddy

# Mostra as últimas 50 linhas de log do Caddy para confirmar que o certificado shortlived do IP foi emitido
sudo journalctl -u caddy -n 50 --no-pager
```

Acesse **`https://IP_DA_SUA_VPS`** — o navegador já deve abrir com **cadeado válido**, e `http://IP_DA_SUA_VPS` redireciona automaticamente para HTTPS.

> [!TIP]
> **Webhook da Autentique (se usar assinatura digital):** Cadastre no painel da Autentique:
> `https://IP_DA_SUA_VPS/api/public/webhooks/autentique`

---

### Etapa 9 — Backups Diários Automatizados do PostgreSQL (R2)

**Por quê?** Backups semanais da VPS inteira não garantem consistência transacional do banco e podem perder até 7 dias de prontuários. Este script gera um `pg_dump` diário consistente, comprime (`gzip`), **criptografa com AES-256** (LGPD — dados de saúde) e envia para o bucket isolado `clinical-db-backups` no R2.

#### 9.1. Configurar o `rclone`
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

#### 9.2. Gerar senha de criptografia dos backups (LGPD)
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

#### 9.3. Instalar e testar o script de backup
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

#### 9.4. Agendar todo dia às 03:00 (Cron)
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

#### 9.5. Como restaurar um backup (em caso de emergência)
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

### Etapa 10 — Instalar o Script de Atualizações Futuras (`deploy.sh`)

```bash
# Copia o script de atualização automática para a home do usuário deploy
cp /var/www/clinical-system/docs/deploy/deploy.sh /home/deploy/deploy.sh

# Torna o script executável ("+x") para poder rodá-lo diretamente
chmod +x /home/deploy/deploy.sh
```
Sempre que enviar código novo para o Git, basta rodar na VPS:
```bash
# Executa o ciclo completo: git pull -> build/migrate backend -> build frontend -> restart API (/health) -> restart workers
/home/deploy/deploy.sh
```
*(Como o Caddy serve `frontend/dist` diretamente do disco e renova o certificado sozinho em segundo plano, o `deploy.sh` funciona sem alterações.)*

---

## 6. Checklist de Validação Pós-Deploy

- [ ] **Docker isolado:** `sudo ss -tulpn | grep -E '5432|6379'` mostra **apenas `127.0.0.1`**.
- [ ] **HTTPS válido no IP:** `https://IP_DA_SUA_VPS` abre com **cadeado válido** sem aviso; `http://IP_DA_SUA_VPS` redireciona para `https://`.
- [ ] **Renovação automática do Caddy:** `sudo journalctl -u caddy -n 50 --no-pager` confirma certificado emitido com perfil `shortlived`.
- [ ] **Health Check:** `curl -s https://IP_DA_SUA_VPS/health` retorna HTTP `200`.
- [ ] **Login + Cookie `Secure`:** login com Super Admin + F5 mantém sessão autenticada (em DevTools → Application → Cookies, `refreshToken` exibe `HttpOnly` + `Secure` + `SameSite: Strict`).
- [ ] **Recursos *Secure Context*:** ditado por voz, cópia de CPF/telefone e Wake Lock do Painel de TV funcionam normalmente.
- [ ] **Upload Cloudflare R2:** enviar avatar ou anexo retorna `200` sem erro de CORS.
- [ ] **Painel de TV (SSE):** permanece conectado por mais de 2 minutos sem queda.
- [ ] **E-mail transacional:** `sudo journalctl -u clinical-mail -f` sem erros SMTP.
- [ ] **Worker de WhatsApp:** `sudo journalctl -u clinical-whatsapp -f` inicializa limpo e conecta via QR Code no painel.
- [ ] **Backup no R2:** arquivo `.sql.gz.gpg` aparece em `rclone ls r2backups:clinical-db-backups/daily`.

---

## 7. Como Migrar Depois para Domínio Próprio (3 Passos)

Quando quiser usar um domínio (ex.: `app.suaclinica.com.br`), como o **Caddy** já está instalado, a migração leva menos de 2 minutos:

1. **DNS:** crie um registro `A` apontando `app.suaclinica.com.br` → `IP_DA_SUA_VPS` (nuvem cinza se usar Cloudflare).
2. **`Caddyfile`:** abra `sudo nano /etc/caddy/Caddyfile`, troque `IP_DA_SUA_VPS {` por `app.suaclinica.com.br {`, **remova o bloco `tls { issuer acme { profile shortlived } }`** (o Caddy passa a emitir automaticamente o certificado padrão de 90 dias) e aplique:
   ```bash
   # Confere se o Caddyfile editado não tem erros de sintaxe
   sudo caddy validate --config /etc/caddy/Caddyfile

   # Recarrega o Caddy para emitir o certificado do novo domínio sem derrubar o servidor
   sudo systemctl reload caddy
   ```
3. **Atualize origens e reinicie a API:**
   - Em `/var/www/clinical-system/backend/.env`, mude `FRONTEND_URL="https://app.suaclinica.com.br"`.
   - No **CORS Policy** do bucket `clinical-uploads` no R2, troque `https://IP_DA_SUA_VPS` por `https://app.suaclinica.com.br`.
   - Reinicie a API para ler o novo `.env`:
   ```bash
   # Reinicia o serviço da API para carregar a nova FRONTEND_URL
   sudo systemctl restart clinical-api

   # Confirma que a API responde corretamente pelo novo domínio em HTTPS
   curl -s https://app.suaclinica.com.br/health && echo ""
   ```
