# Guia de Monitoramento no Dia a Dia (Status, Logs e Diagnóstico)

Este guia reúne, em linguagem simples, todos os comandos que você precisa para **conferir se a aplicação está saudável**, **ler os logs de cada serviço** e **diagnosticar problemas comuns** nas duas VPS.

> **Dica rápida:** em todos os comandos de acompanhamento contínuo (`-f`), pressione **`Ctrl + C`** para sair da tela de logs (isso **não** para o serviço!).

---

## 1. Checkup Rápido em 30 Segundos

Sempre que entrar na VPS (`ssh deploy@IP_DA_VPS`), cole este bloco para ter um raio-X completo de uma vez:

```bash
echo "=== SERVIÇOS NATIVOS ==="
systemctl is-active clinical-api clinical-mail clinical-whatsapp nginx

echo "=== CONTAINERS DOCKER (POSTGRES / REDIS) ==="
docker compose -f /var/www/clinical-system/backend/docker-compose.prod.yml ps

echo "=== HEALTH CHECK DA API ==="
curl -sS -w "\nHTTP %{http_code}\n" http://127.0.0.1:3333/health

echo "=== MEMÓRIA RAM & SWAP ==="
free -h

echo "=== ESPAÇO EM DISCO ==="
df -h /
```

### O que você espera ver:
- Os 4 serviços nativos (`clinical-api`, `clinical-mail`, `clinical-whatsapp`, `nginx`): **`active`**.
- `postgres` e `redis`: **`Up ... (healthy)`**.
- `/health`: **`HTTP 200`**.
- Disco (`/`): idealmente abaixo de **80%** (mantenha sempre **≥ 20 GB livres** por causa das tomografias DICOM).

---

## 2. Verificando e Controlando o Estado dos Serviços

### 2.1. API Backend (`clinical-api`) e Workers (`clinical-mail` e `clinical-whatsapp`)

```bash
# Ver status detalhado (há quanto tempo está no ar, uso de RAM, últimas linhas de log)
sudo systemctl status clinical-api --no-pager
sudo systemctl status clinical-mail --no-pager
sudo systemctl status clinical-whatsapp --no-pager

# Reiniciar um serviço
sudo systemctl restart clinical-api
sudo systemctl restart clinical-mail
sudo systemctl restart clinical-whatsapp

# Parar / iniciar manualmente (respeite a ordem: parar whatsapp antes da API; ligar API antes dos workers)
sudo systemctl stop clinical-whatsapp
sudo systemctl stop clinical-api
sudo systemctl stop clinical-mail

sudo systemctl start clinical-api
sudo systemctl start clinical-mail
sudo systemctl start clinical-whatsapp
```

> [!NOTE]
> Ao parar ou reiniciar o `clinical-whatsapp`, pode levar alguns segundos (até `75s`) porque o processo encerra envios em andamento e fecha o Google Chrome com segurança antes de desligar.

### 2.2. Nginx (Proxy Reverso e SSL)

```bash
# Status
sudo systemctl status nginx --no-pager

# Sempre teste a configuração ANTES de recarregar
sudo nginx -t
sudo systemctl reload nginx
```

### 2.3. Docker (PostgreSQL 16 e Redis 7)

```bash
# Status e healthcheck dos containers
docker compose -f /var/www/clinical-system/backend/docker-compose.prod.yml ps

# Uso atual de CPU e RAM de cada container (foto instantânea)
docker stats --no-stream

# Conferência de segurança: só pode aparecer 127.0.0.1 para 5432 e 6379!
sudo ss -tulpn | grep -E '5432|6379|3333|80|443'
```

---

## 3. Como Ver e Filtrar Logs de Cada Serviço

### 3.1. Logs da API (`clinical-api`)

A API grava logs estruturados em JSON (Pino) diretamente no `systemd/journald`.

```bash
# Acompanhar logs em tempo real (Ctrl+C para sair)
sudo journalctl -u clinical-api -f

# Ver as últimas 100 linhas
sudo journalctl -u clinical-api -n 100 --no-pager

# Ver logs de um período específico
sudo journalctl -u clinical-api --since "1 hour ago" --no-pager
sudo journalctl -u clinical-api --since today --no-pager
sudo journalctl -u clinical-api --since "2026-12-28 08:00" --until "2026-12-28 12:00" --no-pager

# Filtrar apenas avisos (warn), erros (error) e falhas fatais (fatal)
# Níveis do Pino: 30 = info | 40 = warn | 50 = error | 60 = fatal
sudo journalctl -u clinical-api --since today --no-pager | grep -iE '"level":(40|50|60)|error|fatal'
```

> **Dica de leitura mais fácil (opcional):** se quiser ler os JSONs formatados com cores/quebras de linha, instale `jq` uma vez (`sudo apt install -y jq`) e use:
> ```bash
> sudo journalctl -u clinical-api -n 30 -o cat --no-pager | jq .
> ```

### 3.2. Logs do Worker de E-mail (`clinical-mail`)

```bash
# Em tempo real
sudo journalctl -u clinical-mail -f

# Últimas 100 linhas
sudo journalctl -u clinical-mail -n 100 --no-pager

# Procurar erros de SMTP, dead-letter ou falhas de processamento da outbox
sudo journalctl -u clinical-mail --since today --no-pager | grep -iE '"level":(40|50|60)|smtp|dead|outbox|mail'
```

> Se a fila de e-mails estiver crescendo, confira se `clinical-mail` está `active` e se a outbox está sendo drenada. A API apenas grava os jobs em `mail_outbox`; ela não envia SMTP diretamente.

### 3.3. Logs do Worker de WhatsApp (`clinical-whatsapp`)

```bash
# Em tempo real
sudo journalctl -u clinical-whatsapp -f

# Últimas 100 linhas
sudo journalctl -u clinical-whatsapp -n 100 --no-pager

# Procurar erros, quedas, circuit breaker ou problemas com Chrome/lock
sudo journalctl -u clinical-whatsapp --since today --no-pager | grep -iE '"level":(40|50|60)|circuit breaker|advisory|chrome|puppeteer|disconnected|auth_failure'
```

### 3.4. Logs do PostgreSQL e do Redis (Docker)

```bash
# PostgreSQL (últimas 100 linhas + acompanhar ao vivo)
docker logs --tail 100 -f postgres

# Redis (últimas 100 linhas + acompanhar ao vivo)
docker logs --tail 100 -f redis
```

### 3.5. Logs do Nginx (Tráfego HTTP e Erros de Proxy)

```bash
# Erros do Nginx (ex.: 502 Bad Gateway, timeouts, SSE)
sudo tail -n 100 -f /var/log/nginx/error.log

# Acessos HTTP em tempo real
sudo tail -n 50 -f /var/log/nginx/access.log

# Filtrar apenas respostas de erro do servidor (HTTP 500 a 504)
sudo grep -E ' 50[0-4] ' /var/log/nginx/access.log | tail -n 50
```

### 3.5. Logs dos Backups Diários (Cloudflare R2)

```bash
# Ver resultado dos últimos backups executados pelo cron
tail -n 50 /home/deploy/backups/backup.log

# Confirmar arquivos reais salvos no bucket daquela VPS
# (troque pelo nome do bucket da unidade: cidade1-db-backups ou cidade2-db-backups)
rclone ls r2backups:cidade1-db-backups/daily
```

### 3.6. Status do Certificado SSL (HTTPS)

```bash
# Ver validade e data de expiração do certificado
sudo certbot certificates

# Confirmar que a renovação automática está ativa
sudo systemctl status certbot.timer --no-pager
```

---

## 4. Monitoramento de Recursos (Disco, RAM, Banco e Redis)

### 4.1. Disco NVMe e limpeza segura de logs

```bash
# Uso geral de disco
df -h

# Ver quanto espaço os logs do sistema (journalctl) estão ocupando
sudo journalctl --disk-usage

# Limpar logs antigos do journald (mantém os últimos 14 dias — totalmente seguro)
sudo journalctl --vacuum-time=14d

# Ver as maiores pastas dentro de /var/www/clinical-system (útil se disco subir)
du -sh /var/www/clinical-system/* /var/www/clinical-system/backend/* 2>/dev/null
```

### 4.2. Memória RAM e CPU ao vivo

```bash
# Visão resumida de RAM e Swap
free -h

# Monitor interativo de processos (pressione 'q' para sair)
top
# (Se preferir uma tela mais bonita: sudo apt install -y htop && htop)
```

### 4.3. Saúde rápida do PostgreSQL e do Redis

```bash
# Carregar variáveis do banco na sessão atual do terminal (não altera nenhum arquivo)
set -a && source /var/www/clinical-system/backend/.env && set +a

# Ver número de conexões ativas no PostgreSQL (idealmente bem abaixo de 100)
docker exec postgres psql -U "${DB_USER}" -d "${DB_NAME}" -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"

# Ver tamanho atual do banco de dados
docker exec postgres psql -U "${DB_USER}" -d "${DB_NAME}" -c "SELECT pg_size_pretty(pg_database_size('${DB_NAME}'));"

# Testar resposta do Redis e ver consumo de memória
docker exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping'
docker exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli info memory | grep used_memory_human'
```

---

## 5. Monitoramento Externo Gratuito (Para Não Depender de Olhar a VPS)

Em vez de entrar na VPS todo dia para checar se caiu, configure dois alertas automáticos gratuitos:

1. **Uptime (aviso se o site ou a API cair):**
   - Crie uma conta gratuita no **UptimeRobot** ou **Better Stack**.
   - Cadastre dois monitores HTTP (intervalo de 5 minutos):
     - `https://cidade1.suaclinica.com.br/health`
     - `https://cidade2.suaclinica.com.br/health`
   - Configure alerta por e-mail / Telegram / WhatsApp caso retorne diferente de HTTP `200`.
2. **Erros de código (Sentry):**
   - Preencha `SENTRY_DSN` no `.env` do backend (já está integrado nativamente na API e no Worker de WhatsApp).
   - Assim, qualquer exceção crítica, queda de *circuit breaker* do WhatsApp ou falha de conexão gera alerta instantâneo com detalhes (já sanitizados contra vazamento de dados pessoais).

---

## 6. Guia Rápido: "O que fazer quando..."

| Sintoma | Onde olhar primeiro | Ação mais comum |
| :--- | :--- | :--- |
| **Site mostra `502 Bad Gateway`** | `sudo systemctl status clinical-api --no-pager` e `sudo journalctl -u clinical-api -n 50 --no-pager` | Se estiver parado/erro: conferir se `postgres` e `redis` estão `healthy` e rodar `sudo systemctl restart clinical-api`. |
| **WhatsApp parou de enviar mensagens** | `sudo journalctl -u clinical-whatsapp -n 100 --no-pager` e tela de WhatsApp no sistema | Verificar se a sessão foi pausada por *circuit breaker* (3 falhas seguidas) ou desconectada do celular (escanear QR Code novamente). |
| **Uploads falhando no navegador** | Console do navegador (F12 → Rede/Network) | Quase sempre é CORS ou token expirado/errado do bucket `*-uploads` no Cloudflare R2, ou relógio da VPS dessincronizado. |
| **Painel de TV fica desconectando** | `sudo tail -n 50 /var/log/nginx/error.log` | Conferir se o bloco `location = /api/tv-panel/stream` está ativo com `proxy_buffering off;` e `proxy_read_timeout 3600s;`. |
| **E-mails não estão chegando** | `sudo systemctl status clinical-mail --no-pager` e `sudo journalctl -u clinical-mail --since today --no-pager` | Verificar se o worker dedicado está ativo, credenciais SMTP, limite de envio do provedor ou porta bloqueada pelo provedor da VPS. |
| **Disco acima de 85%** | `df -h` e `sudo journalctl --disk-usage` | Rodar `sudo journalctl --vacuum-time=14d` e checar se há arquivos temporários presos em `/tmp` ou `backup.log` gigante. |

> [!CAUTION]
> **NUNCA rode `docker system prune --volumes`!** Esse comando apaga volumes Docker sem uso e pode **destruir permanentemente** o banco PostgreSQL ou o Redis se os containers estiverem parados.

---

## 7. Rotina Recomendada (5 minutos por semana)

- **Diário (automático):** UptimeRobot/Better Stack monitorando `/health` + Sentry para erros + Cron às 03:00 enviando backups ao R2.
- **Semanal (5 min):** Conferir `tail -n 20 /home/deploy/backups/backup.log` nas duas VPS e dar uma olhada em `df -h` / `free -h`.
- **Mensal (5 min):**
  - Conferir validade do SSL (`sudo certbot certificates`);
  - Conferir atualizações de segurança do Ubuntu (`sudo apt update && sudo apt upgrade -y` em horário fora de atendimento, reiniciando primeiro uma VPS e depois a outra se houver atualização de kernel);
  - Periodicamente, testar a restauração de um backup (Etapa 10.5 do [README.md](./README.md)) para ter certeza de que o arquivo está íntegro e sua `.backup-passphrase` funciona.
