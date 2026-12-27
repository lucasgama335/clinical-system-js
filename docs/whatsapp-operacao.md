# Operação do WhatsApp da clínica

Guia operacional do worker dedicado (`whatsapp-worker`) e do painel **WhatsApp** no dashboard.

## 1. Variáveis de ambiente (processo do worker)

Além das variáveis já usadas pela API (banco, SMTP, e-mail), o worker precisa de:

| Variável | Observação |
|---|---|
| `WHATSAPP_ENABLED` | `true` para o worker iniciar. Com `false` ele encerra com aviso (a API continua normal). |
| `WHATSAPP_OUTBOX_ENCRYPTION_KEY` | ≥ 32 caracteres aleatórios; distinta das chaves de e-mail e 2FA. |
| `WHATSAPP_AUTH_DATA_PATH` | Diretório da sessão (`LocalAuth`). Use um caminho persistente, ex.: `/var/lib/clinical/whatsapp/session`, permissão `700`, dono o usuário do serviço. **Nunca** versione nem coloque em backup público. |
| `WHATSAPP_PUPPETEER_EXECUTABLE_PATH` | Caminho do Chromium do sistema (ex.: `/usr/bin/chromium`). Se vazio, usa o Chromium baixado pelo Puppeteer. |
| `WHATSAPP_WORKER_POLL_INTERVAL_MS` | Intervalo de polling quando o worker está ocioso (padrão 15000). |
| `WHATSAPP_MAX_DAILY_HARD_CAP` | Trava final de envios por dia (padrão 100). Nem o painel consegue passar disso. |
| `WHATSAPP_OUTBOX_RETENTION_DAYS` | Expurgo de itens finalizados do outbox (padrão 90 dias). |
| `WHATSAPP_TEST_ALLOWED_NUMBERS` | Em `NODE_ENV=development`, o worker só envia para números desta lista (CSV). |

O worker também enfileira e-mails de fallback no `mail_outbox`, portanto precisa das chaves `MAIL_OUTBOX_ENCRYPTION_KEY` e `SMTP_*` (a entrega é feita pelo worker de e-mail já existente).

## 2. Instalação na VPS (systemd)

Pré-requisitos no host (Debian/Ubuntu):

```bash
sudo apt-get update
sudo apt-get install -y chromium fonts-liberation libnss3 libatk-bridge2.0-0 libgbm1 libasound2 libxkbcommon0
```

Unit sugerida `/etc/systemd/system/whatsapp-worker.service`:

```ini
[Unit]
Description=Clinical System - WhatsApp Worker (whatsapp-web.js)
After=network-online.target postgresql.service redis.service
Wants=network-online.target

[Service]
Type=simple
User=clinical
WorkingDirectory=/opt/clinical-system/backend
EnvironmentFile=/opt/clinical-system/backend/.env
Environment=WHATSAPP_ENABLED=true
Environment=WHATSAPP_PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ExecStart=/usr/bin/node dist/src/whatsapp-worker.js
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=75
MemoryHigh=1200M
MemoryMax=1536M

[Install]
WantedBy=multi-user.target
```

Boas práticas:

- **Uma única instância** do worker: ele adquire `pg_try_advisory_lock(hashtext('whatsapp-worker'))`; uma segunda instância encerra sozinha. Não use `npm run dev:whatsapp` apontando para o número de produção.
- Deploy: `npm run build`, `sudo systemctl restart clinical-api whatsapp-worker` (o build gera `dist/src/whatsapp-worker.js`).
- Reinício semanal programado fora da janela de envio é opcional para liberar memória do Chromium (`systemctl restart whatsapp-worker` às 03:00).
- Logs via `journalctl -u whatsapp-worker -f`. O worker nunca registra telefone completo nem texto de mensagem.

## 3. Primeiro pareamento e reconexão

1. Acesse **Dashboard → WhatsApp → Conexão** (permissão `whatsapp:session-manage`).
2. Confira "Worker online". Clique em **Conectar**.
3. O QR Code aparece no painel (expira em ~90s e é renovado automaticamente). No celular do número exclusivo: WhatsApp → Dispositivos conectados → Conectar um dispositivo.
4. Status muda para **Conectado** e o final do número aparece.
5. Perdeu a sessão (volume apagado, logout no celular, troca de aparelho)? Basta clicar em **Conectar** e ler um novo QR. Nada da fila se perde; itens vencidos são pulados com motivo `expired`.

## 4. Rotina anti-banimento no painel

- **Pausa de emergência**: botão "Pausar envios" mantém a sessão conectada e para toda a fila. Use em suspeita de bloqueio, denúncias ou manutenção.
- **Circuit breaker**: 3 falhas consecutivas de envio (ou reconexão esgotada após 1/5/15 min) pausam a sessão automaticamente com o motivo no painel. Investigue antes de clicar em **Retomar**.
- **Enviar teste**: use antes de ativar regras/campanhas, sempre para um número de homologação.
- **Configurações** (card inicia colapsado; clique em **Expandir configurações**): rodapé obrigatório em toda mensagem ("Mensagem automática… não recebe respostas… telefone da recepção"), **link de avaliação do Google** (usado na automação de avaliação pós-consulta), janela de envio por dia da semana, limites diário/horário e por categoria (o teto diário efetivo é o menor entre o limite configurado e a trava do ambiente `WHATSAPP_MAX_DAILY_HARD_CAP`), intervalo aleatório e opt-out passivo. Não há mais perfil de aquecimento.
- **Opt-out**: respostas com `PARAR`, `SAIR`, `CANCELAR`, `STOP`, `PARE` ou `DESCADASTRAR` revogam o consentimento na hora, cancelam pendências e registram evento no prontuário. O bot não responde a nenhuma mensagem. A mensagem de ausência nativa do WhatsApp Business no celular deve apontar para o telefone da recepção.

## 5. Consentimento e conteúdo

- Só recebem mensagens pacientes com consentimento ativo registrado no prontuário (aba Cadastro → **Comunicações**). Todo paciente recém-cadastrado já inicia com o consentimento de comunicações (WhatsApp + e-mail de fallback) ativado na versão vigente do termo, registrado com o usuário e o horário do cadastro. A recepção pode revogar ou registrar novamente o aceite a qualquer momento na aba **Comunicações**; para menores/incapazes, o envio vai para o telefone do responsável legal.
- Nunca inclua diagnóstico, resultado de exame ou medicação nas mensagens; use apenas nome, data/hora, profissional, e nome da clínica. Departamentos sensíveis podem ser marcados em **Departamentos → Ocultar nome em mensagens externas** (a variável `{{departamento}}` passa a exibir o nome da clínica).
- **Automações padrão** (criadas pelo `npm run db:seed`, visíveis em **WhatsApp → Automações**; não podem ser excluídas, mas podem ser desativadas e ter antecedência, template e filtros editados):
  - **Aviso de agendamento** (`appointment_created`): enviado imediatamente após a consulta ser criada, com data, horário e profissional.
  - **Confirmação de consulta** (`appointment_confirmation_before`, padrão 1 dia antes): envia link assinado para o paciente confirmar presença. Consultas já confirmadas não recebem o pedido e remarcar invalida o link antigo.
  - **Lembrete de consulta** (`appointment_reminder_before`, padrão 3 horas antes): somente para consultas já **confirmadas**.
  - **Aniversário** (`patient_birthday`, padrão no dia; configurável em dias antes): se a data cair em dia sem janela de envio (fim de semana/feriado), a mensagem sai no último dia útil anterior.
  - **Avaliação pós-consulta** (`appointment_completed_after`, padrão 2 horas após a conclusão): usa o link de avaliação do Google configurado em **Conexão**. Máximo de 1 pedido por paciente a cada 90 dias; sem o link configurado, não envia.
- Templates padrão antigos (`appointment-reminder-24h`, `appointment-reminder-3h`, `post-visit-general`, `recall-periodic`) são removidos pelo seed junto com as regras antigas que os usavam.
- Campanhas de retorno/recomendação: **WhatsApp → Campanhas**. Sempre clique em **Calcular estimativa** antes de iniciar. O envio é gotejado (sub-teto diário de retornos/recomendações), respeita fadiga (45 dias entre retornos, 14 dias entre recomendações, no máximo 2 retornos ignorados) e não repete pacientes já enfileirados na campanha. Cancelar a campanha cancela os itens pendentes.

## 6. Fallback por e-mail

- Só ocorre para **lembretes** e **recomendações** cujo template tenha assunto + corpo HTML de e-mail (Templates → editar/novo). Os templates padrão de lembrete de consulta, aniversário e avaliação pós-consulta já vêm com versão de e-mail; o pedido de avaliação por e-mail também conta para a trava de 90 dias.
- Dispara em falha definitiva do WhatsApp (sem conta no WhatsApp, telefone inválido, falha de envio) e, no watchdog do agendador, quando a sessão está pausada/desconectada e o item está pendente há mais de 20 min.
- Regras: consentimento ativo, e-mail cadastrado no paciente, consulta ainda válida no lembrete com mais de 2h de antecedência; nunca envia dois e-mails para o mesmo item (marca `fallback_email_enqueued_at`).
- Entrega pelo pipeline de e-mail existente (`mail_outbox`). Se o e-mail também falhar, o motivo fica registrado na auditoria.

## 7. Monitoramento e rotina diária

- **WhatsApp → Histórico**: métricas do período (aceitas pelo WhatsApp, % entregue/lida, na fila, falhas, puladas por motivo, fallbacks de e-mail). Itens finalizados são expurgados após `WHATSAPP_OUTBOX_RETENTION_DAYS`; o evento permanente fica na timeline do paciente.
- Alertas no Sentry com tag `component`: `whatsapp-worker`, `whatsapp-session-controller`, `whatsapp-outbox-worker`, `whatsapp-automation-scheduler`, `whatsapp-campaign-dispatcher`, `whatsapp-events-handler`, `whatsapp-email-fallback`, `whatsapp-retention-job`.
- Rotina diária: conferir worker online, status da sessão, cota do dia, % de pulos por `no_whatsapp_account`/`dev_recipient_not_allowed` (este último indica worker apontando para dev), falhas e pedidos de opt-out.

## 8. O que fazer se o número for restringido/banido

1. **Não** fique tentando reconectar em loop. Coloque a sessão em pausa (o circuit breaker já faz isso em falha de autenticação/reconexão).
2. Verifique o aviso no celular do número: restrição temporária (aguarde 24–72h sem enviar) ou banimento permanente.
3. Enquanto isso, os lembretes pendentes caem no fallback por e-mail (se o template tiver versão de e-mail e o paciente tiver e-mail) ou ficam para a recepção contatar por telefone.
4. Banimento temporário: aguarde o prazo, reconecte reduzindo limites diário/horário e por categoria e reative as regras aos poucos.
5. Banimento permanente: solicite revisão pelo app; se não houver retorno, providencie um novo chip exclusivo, com perfil WhatsApp Business completo. A fila e os templates permanecem no sistema; só a sessão muda.
6. Se o volume/risco justificar, avalie migrar o transporte para a **WhatsApp Cloud API oficial**: toda a regra de negócio fica no sistema, apenas o provider precisa ser trocado (interface `IWhatsAppProvider`).
7. Registre o incidente conforme o procedimento de LGPD da clínica se houver exposição indevida de dados.

## 9. Problemas comuns

| Sintoma | Causa provável | Ação |
|---|---|---|
| "Worker offline" no painel | Serviço parado, sem lock (outra instância), `WHATSAPP_ENABLED=false` | `systemctl status whatsapp-worker`, `journalctl -u whatsapp-worker`. |
| Status preso em "Inicializando" | Chromium ausente/dependências faltando | Instalar Chromium/libs ou ajustar `WHATSAPP_PUPPETEER_EXECUTABLE_PATH`. |
| QR não aparece / sessão cai logo após ler | Sessão corrompida ou celular desconectou o dispositivo | Desconectar e reconectar; manter o celular com o app aberto de vez em quando. |
| Sessão pausada com "Circuit breaker" | 3 falhas consecutivas de envio | Ler o último erro no Histórico; corrigir (ex.: template/instância) e clicar em Retomar. |
| Mensagens presas em "Pendente" | Fora da janela de envio, cota esgotada, sessão pausada/desconectada ou worker offline | Verificar Conexão (cota, janela, status) e o worker. |
| Item em "Falha definitiva" | Worker morreu durante o envio (evita duplicidade) ou erro irrecuperável | Conferir no prontuário se o paciente recebeu; se necessário, reenvio manual pela recepção (o reenvio automático não ocorre). |
| Redis fora do ar | Cache/lock auxiliares | O bot continua funcionando (PostgreSQL é a fonte da verdade; o sistema é fail-open no Redis). |
| Regra ativa não gera itens | Template inativo/de categoria diferente, sessão deslogada, regra sem agendamentos na janela | Conferir a regra em Automações e o Histórico (itens `skipped` mostram o motivo). |
