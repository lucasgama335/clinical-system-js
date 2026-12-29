# Guia de CI/CD — Deploy Automático nas 2 VPS com GitHub Actions

Este guia mostra como automatizar a validação (build, lint e testes) e o **deploy sequencial nas duas VPS** usando **GitHub Actions** (gratuito para repositórios públicos e com cota mensal generosa para repositórios privados), evitando entrar manualmente em cada servidor toda vez que você subir código novo.

---

## 1. Visão Geral do Fluxo

```mermaid
flowchart LR
    Push["git push main<br/>(ou disparo manual)"] --> CI["Job 1: ci<br/>Node 22 · Build, Lint e Testes<br/>(backend + frontend)"]
    CI -->|"Passou"| V1["Job 2: deploy-cidade1<br/>SSH → /home/deploy/deploy.sh<br/>(valida /health)"]
    V1 -->|"Passou"| V2["Job 3: deploy-cidade2<br/>SSH → /home/deploy/deploy.sh<br/>(valida /health)"]
```

### Por que esse desenho é seguro e prático?
1. **Barreira de qualidade (CI):** Se qualquer `build`, `lint` ou teste falhar, **nenhuma VPS é tocada**.
2. **Deploy em cascata (canário):** A **Cidade 2 só é atualizada se a Cidade 1 atualizar e responder HTTP 200 em `/health`**. Se algo der errado na VPS 1, a VPS 2 continua intacta no ar.
3. **Sem concorrência destrutiva:** `concurrency` com `cancel-in-progress: false` garante que dois pushes seguidos nunca rodem `deploy.sh` ao mesmo tempo na mesma VPS.
4. **Chave SSH restrita:** A chave usada pelo GitHub Actions é travada no `authorized_keys` para **executar apenas `/home/deploy/deploy.sh`** — mesmo se alguém conseguisse vazar essa chave, não teria acesso a um shell livre no servidor.
5. **Sem Actions de terceiros:** Usamos o comando `ssh` nativo do runner Ubuntu do GitHub, reduzindo riscos de cadeia de suprimentos (*supply chain*).

---

## 2. Pré-requisitos

- As **2 VPS já configuradas** conforme o [README.md](./README.md) (incluindo `/home/deploy/deploy.sh` executável em ambas).
- Repositório hospedado no **GitHub** com branch principal `main`.

> [!NOTE]
> Se você usa GitLab ou Bitbucket, o mesmo conceito funciona (mudando apenas a sintaxe do YAML do pipeline).

---

## 3. Preparação de Segurança nas 2 VPS

Execute os **Passos 1 a 3** tanto na **VPS 1** quanto na **VPS 2**, conectado como usuário `deploy`.

### Passo 1 — Deploy Key somente-leitura para `git pull` (se o repositório for privado)

Como o `deploy.sh` roda `git pull --ff-only` dentro da VPS, se o repositório for **privado**, a VPS precisa de uma chave SSH de leitura para puxar o código sem pedir senha.

Na VPS (como `deploy`):
```bash
ssh-keygen -t ed25519 -C "vps-git-pull" -f ~/.ssh/github_readonly -N ""
cat ~/.ssh/github_readonly.pub
```
1. Copie a saída e vá no GitHub: **Repositório → Settings → Deploy keys → Add deploy key**.
2. Dê um nome (ex.: `VPS Cidade 1 - Read Only`), cole a chave e **mantenha "Allow write access" DESMARCADO**.
3. Repita o processo com uma chave própria na VPS 2.
4. Configure o SSH da VPS para usar essa chave ao falar com o GitHub:
```bash
cat <<'EOF' >> ~/.ssh/config
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/github_readonly
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config

# Garanta que o remote do repositório usa SSH (e não HTTPS)
cd /var/www/clinical-system
git remote -v
# Se começar com https://github.com/..., troque para SSH:
# git remote set-url origin git@github.com:SEU_USUARIO/SEU_REPOSITORIO.git

# Teste a conexão e aceite o host do GitHub
ssh -T git@github.com
```

---

### Passo 2 — Permissão `sudo` restrita sem senha para reiniciar os serviços

O `deploy.sh` chama `sudo systemctl restart clinical-api`, `sudo systemctl restart clinical-mail` e `sudo systemctl restart clinical-whatsapp`. Em uma execução automática via SSH (não-interativa), **não há ninguém para digitar a senha do `sudo`**, então o comando falharia.

Liberamos **somente** esses comandos exatos no `sudoers` (nada além disso!):
```bash
sudo tee /etc/sudoers.d/deploy-services > /dev/null <<'EOF'
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart clinical-api, /usr/bin/systemctl restart clinical-mail, /usr/bin/systemctl restart clinical-whatsapp, /usr/bin/systemctl status clinical-api --no-pager
EOF

sudo chmod 440 /etc/sudoers.d/deploy-services

# VALIDAÇÃO OBRIGATÓRIA (garante que não há erro de sintaxe no sudoers)
sudo visudo -c
```

Teste sem pedir senha:
```bash
sudo -n /usr/bin/systemctl status clinical-api --no-pager
```

---

### Passo 3 — Criar a chave SSH exclusiva do GitHub Actions (travada no `deploy.sh`)

No **seu computador** (não na VPS!), gere um par de chaves exclusivo para o CI/CD:
```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f github_deploy_key -N ""
```
Isso cria dois arquivos:
- `github_deploy_key` (**chave PRIVADA** — vai para os Secrets do GitHub; **apague do seu computador depois!**)
- `github_deploy_key.pub` (**chave PÚBLICA** — vai para as 2 VPS com restrição de comando)

Exiba a chave pública:
```bash
cat github_deploy_key.pub
```

Agora, **em cada VPS** (VPS 1 e VPS 2), adicione essa chave no `/home/deploy/.ssh/authorized_keys` **prefixada com `command="/home/deploy/deploy.sh"`**:
```bash
nano ~/.ssh/authorized_keys
```
Adicione **em uma única linha** no final do arquivo:
```text
command="/home/deploy/deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA... github-actions-deploy
```
*(Substitua `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA... github-actions-deploy` pelo conteúdo exato do seu `github_deploy_key.pub`.)*

> [!IMPORTANT]
> **Por que essa linha é tão segura?**
> O prefixo `command="/home/deploy/deploy.sh"` força o servidor SSH a ignorar qualquer comando enviado pelo cliente e executar **somente** o script `/home/deploy/deploy.sh`, sem abrir terminal interativo nem encaminhar portas.

---

### Passo 4 — Coletar o `known_hosts` das 2 VPS

No seu computador, capture a assinatura oficial dos dois servidores (para o GitHub Actions validar que está conectando na sua VPS real e evitar ataques *man-in-the-middle*):
```bash
ssh-keyscan -H IP_DA_VPS_1
ssh-keyscan -H IP_DA_VPS_2
```
Guarde a saída de cada comando para colar nos Secrets do GitHub no passo seguinte.

---

## 4. Configurar Secrets no GitHub

No GitHub, acesse: **Repositório → Settings → Secrets and variables → Actions → New repository secret**.

Crie os 6 secrets abaixo:

| Nome do Secret | Valor |
| :--- | :--- |
| `VPS_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | Conteúdo completo do arquivo `github_deploy_key` (incluindo `-----BEGIN...` e `-----END...`) |
| `VPS1_HOST` | IP (ou hostname) da VPS da Cidade 1 |
| `VPS1_KNOWN_HOSTS` | Saída completa de `ssh-keyscan -H IP_DA_VPS_1` |
| `VPS2_HOST` | IP (ou hostname) da VPS da Cidade 2 |
| `VPS2_KNOWN_HOSTS` | Saída completa de `ssh-keyscan -H IP_DA_VPS_2` |

> [!CAUTION]
> Depois de salvar `SSH_PRIVATE_KEY` no GitHub, **apague os arquivos `github_deploy_key` e `github_deploy_key.pub` do seu computador**.

> [!TIP]
> **Opcional — Aprovação manual antes da Cidade 2:**
> Se você quiser revisar a Cidade 1 funcionando antes de liberar a Cidade 2, crie dois *Environments* em **Settings → Environments** (`cidade-1` e `cidade-2`) e marque **Required reviewers** (seu usuário) no ambiente `cidade-2`. Depois adicione `environment: cidade-2` no job `deploy-cidade2` do YAML abaixo.

---

## 5. Criar o Workflow `.github/workflows/deploy.yml`

No seu repositório local, crie o arquivo `.github/workflows/deploy.yml` com o conteúdo abaixo:

```yaml
name: CI/CD — Build, Test & Deploy (2 VPS)

on:
  push:
    branches:
      - main
  workflow_dispatch:
    inputs:
      target:
        description: "Onde fazer deploy"
        required: true
        type: choice
        default: all
        options:
          - all
          - cidade1
          - cidade2

permissions:
  contents: read

concurrency:
  group: production-deploy
  cancel-in-progress: false

jobs:
  ci:
    name: Build, Lint e Testes
    runs-on: ubuntu-latest
    steps:
      - name: Baixar código
        uses: actions/checkout@v4

      - name: Configurar Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: |
            backend/package-lock.json
            frontend/package-lock.json

      - name: Backend — instalar, build, lint e testes
        working-directory: backend
        run: |
          npm ci
          npm run build
          npm run lint
          npm test

      - name: Frontend — instalar, lint, build e testes
        working-directory: frontend
        run: |
          npm ci
          npm run lint
          npm run build
          npm test

  deploy-cidade1:
    name: Deploy VPS 1 (Cidade 1)
    needs: ci
    if: github.event_name == 'push' || inputs.target == 'all' || inputs.target == 'cidade1'
    runs-on: ubuntu-latest
    steps:
      - name: Executar deploy.sh na VPS 1
        env:
          SSH_PRIVATE_KEY: ${{ secrets.SSH_PRIVATE_KEY }}
          VPS_USER: ${{ secrets.VPS_USER }}
          VPS_HOST: ${{ secrets.VPS1_HOST }}
          VPS_KNOWN_HOSTS: ${{ secrets.VPS1_KNOWN_HOSTS }}
        run: |
          set -euo pipefail
          install -d -m 700 ~/.ssh
          printf '%s\n' "$SSH_PRIVATE_KEY" > ~/.ssh/deploy_key
          chmod 600 ~/.ssh/deploy_key
          printf '%s\n' "$VPS_KNOWN_HOSTS" > ~/.ssh/known_hosts
          chmod 644 ~/.ssh/known_hosts
          ssh -i ~/.ssh/deploy_key \
            -o BatchMode=yes \
            -o StrictHostKeyChecking=yes \
            -o ConnectTimeout=15 \
            "${VPS_USER}@${VPS_HOST}" "/home/deploy/deploy.sh"

  deploy-cidade2:
    name: Deploy VPS 2 (Cidade 2)
    needs: [ci, deploy-cidade1]
    if: |
      always() &&
      needs.ci.result == 'success' &&
      (
        (github.event_name == 'push' && needs.deploy-cidade1.result == 'success') ||
        (github.event_name == 'workflow_dispatch' && inputs.target == 'all' && needs.deploy-cidade1.result == 'success') ||
        (github.event_name == 'workflow_dispatch' && inputs.target == 'cidade2')
      )
    runs-on: ubuntu-latest
    steps:
      - name: Executar deploy.sh na VPS 2
        env:
          SSH_PRIVATE_KEY: ${{ secrets.SSH_PRIVATE_KEY }}
          VPS_USER: ${{ secrets.VPS_USER }}
          VPS_HOST: ${{ secrets.VPS2_HOST }}
          VPS_KNOWN_HOSTS: ${{ secrets.VPS2_KNOWN_HOSTS }}
        run: |
          set -euo pipefail
          install -d -m 700 ~/.ssh
          printf '%s\n' "$SSH_PRIVATE_KEY" > ~/.ssh/deploy_key
          chmod 600 ~/.ssh/deploy_key
          printf '%s\n' "$VPS_KNOWN_HOSTS" > ~/.ssh/known_hosts
          chmod 644 ~/.ssh/known_hosts
          ssh -i ~/.ssh/deploy_key \
            -o BatchMode=yes \
            -o StrictHostKeyChecking=yes \
            -o ConnectTimeout=15 \
            "${VPS_USER}@${VPS_HOST}" "/home/deploy/deploy.sh"
```

> [!NOTE]
> Como o `authorized_keys` possui `command="/home/deploy/deploy.sh"`, mesmo que alguém alterasse o comando enviado pelo `ssh`, a VPS executaria apenas `/home/deploy/deploy.sh`.

> [!WARNING]
> **Se os testes do backend precisarem de variáveis de ambiente mínimas** no runner do GitHub, basta adicioná-las em `env:` no step do backend — **nunca** use segredos reais de produção no job `ci`.

---

## 6. Testando, Operando e Fazendo Rollback

### Como fazer o primeiro teste
1. Faça commit e push do arquivo `.github/workflows/deploy.yml` para a branch `main`.
2. Abra a aba **Actions** no GitHub e acompanhe a execução de `ci` → `deploy-cidade1` → `deploy-cidade2`.
3. Se quiser re-disparar apenas uma unidade (ex.: após corrigir algo só na Cidade 2), clique em **Run workflow** e escolha `cidade2`.

### Se um deploy falhar
- **Falhou no job `ci`:** nenhuma VPS foi alterada; corrija o erro de build/lint/teste localmente e dê `git push`.
- **Falhou em `deploy-cidade1`:** a **Cidade 2 não foi tocada**. Clique no step para ver o log exato (ex.: falha em `npm run db:migrate` ou `/health`). Se precisar investigar dentro da VPS 1:
  ```bash
  sudo journalctl -u clinical-api -n 100 --no-pager
  sudo journalctl -u clinical-mail -n 100 --no-pager
  sudo journalctl -u clinical-whatsapp -n 100 --no-pager
  ```

### Como fazer rollback (voltar para a versão anterior)
Prefira sempre reverter o commit problemático no Git e deixar o pipeline reimplantar de forma limpa:
```bash
git revert <HASH_DO_COMMIT_RUIM>
git push origin main
```
> [!CAUTION]
> **Atenção a migrations de banco:** `git revert` desfaz o código, mas **não desfaz automaticamente alterações já aplicadas no PostgreSQL**. Sempre faça migrations retrocompatíveis (ex.: adicionar coluna antes de remover a antiga em um deploy posterior) e, em casos extremos, utilize o backup diário criptografado no Cloudflare R2 documentado na Etapa 10 do [README.md](./README.md).

---

## 7. Checklist de Validação do CI/CD

- [ ] Deploy Key *read-only* configurada nas 2 VPS (`ssh -T git@github.com` responde com sucesso).
- [ ] `/etc/sudoers.d/deploy-services` validado com `sudo visudo -c` nas 2 VPS.
- [ ] Chave `github_deploy_key.pub` adicionada com `command="/home/deploy/deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty` nas 2 VPS.
- [ ] 6 Secrets configurados no GitHub (`VPS_USER`, `SSH_PRIVATE_KEY`, `VPS1_HOST`, `VPS1_KNOWN_HOSTS`, `VPS2_HOST`, `VPS2_KNOWN_HOSTS`).
- [ ] Arquivo privado `github_deploy_key` removido do computador local.
- [ ] `.github/workflows/deploy.yml` enviado para `main` e execução concluída com os 3 jobs verdes (`ci`, `deploy-cidade1`, `deploy-cidade2`).
- [ ] Teste manual via **Run workflow** com `target: cidade1` funcionando.
