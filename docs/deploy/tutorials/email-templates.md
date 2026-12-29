# E-mails e templates — guia de arquitetura e manutenção

Este guia explica como os e-mails do sistema são montados, sanitizados, enfileirados e enviados, e como editar com segurança tanto os **templates transacionais** (código) quanto o **e-mail alternativo dos modelos do WhatsApp** (banco/interface).

---

## 1. Visão geral do fluxo

```text
API / WhatsApp worker
  └─ OutboxMailProvider.sendMail(...)
       └─ criptografa payload e grava em mail_outbox
            └─ PostgreSQL NOTIFY mail_outbox_enqueued (após o COMMIT)
                 └─ Worker dedicado (clinical-mail / npm run dev:mail)
                      ├─ LISTEN mail_outbox_enqueued (acorda imediato) + polling de segurança
                      ├─ renderiza template/layout MJML e sanitiza o HTML
                      └─ envia via SMTP (nodemailer) e marca sent/dead na outbox
```

- A **API não renderiza nem envia SMTP**: apenas enfileira o job criptografado na `mail_outbox`.
- O **worker de e-mail** (`backend/src/workers/mail.worker.ts`) é o único processo que renderiza o layout final e fala com o SMTP.
- A `mail_outbox` guarda o payload criptografado com AES-256-GCM e apaga o payload assim que o envio é confirmado (LGPD).
- O payload da outbox aceita três formatos, de forma retrocompatível:
  - `template`: template transacional nomeado (recomendado para e-mails do sistema);
  - `html`: documento HTML completo (enviado como está) ou fragmento (sanitizado e envolvido no layout);
  - `body`: formato legado em fragmento HTML (sanitizado e envolvido no layout).

---

## 2. Layout compartilhado (MJML)

Arquivo: `backend/src/common/mail/mail-layout.ts`

Todos os e-mails saem com o mesmo layout responsivo gerado por MJML:

- **Preheader** (texto de pré-visualização nos clientes de e-mail);
- **Cabeçalho** com o nome da clínica/sistema (`CLINIC_NAME`, padrão `Vértice`, ou `clinicName` informado no payload);
- **Card principal** com título opcional (`heading`), conteúdo HTML e botão de ação opcional (`cta`);
- **Rodapé** com o nome da clínica e texto fixo/adicional (`footerText`).

Opções de `renderMailLayout`:

| Campo | Descrição |
| --- | --- |
| `contentHtml` | Fragmento HTML **já sanitizado** do corpo do e-mail |
| `preheader` | Texto curto de pré-visualização |
| `heading` | Título exibido no topo do card |
| `cta` | `{ label, url }` — a URL precisa ser `http://` ou `https://` |
| `footerText` | Texto adicional no rodapé (ex.: rodapé configurado no WhatsApp) |
| `clinicName` | Nome exibido no cabeçalho/rodapé (padrão: `env.CLINIC_NAME`) |

Todos os textos do layout são escapados com `escapeHtml`. O `contentHtml` **nunca** deve conter HTML não confiável sem passar pelo sanitizador.

O versão texto puro (`text/plain`) é derivada do HTML final por `htmlToPlainText`, que remove `head`, `style`, scripts e comentários condicionais do MJML antes de extrair o texto e preservar URLs de links.

---

## 3. Sanitização allowlist

Arquivo: `backend/src/common/mail/mail-html.ts`

`sanitizeEmailHtmlFragment` usa `sanitize-html` com allowlist estrita:

- **Tags permitidas:** `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `s`, `a`, `ul`, `ol`, `li`, `h1`, `h2`, `h3`, `blockquote`, `span`, `div`, `hr`.
- **Atributos permitidos em links:** `href`, `title`, `target`, `rel` (o sanitizador força `target="_blank"` e `rel="noopener noreferrer"` quando há `href` seguro).
- **Protocolos permitidos:** `http:`, `https:`, `mailto:`, `tel:`; também são aceitos caminhos relativos/início com `#` e placeholders `{{variavel}}` em templates do WhatsApp.
- **Removidos:** `script`, `iframe`, `object`, `embed`, manipuladores de evento (`onclick`, `onerror`, ...), estilos inline, protocolos perigosos como `javascript:` e `data:`.
- Placeholders `{{nome_da_variavel}}` em texto ou `href` são preservados para substituição posterior.

Regras práticas:

1. Nunca confie em HTML vindo do usuário: salve sempre via `WhatsappTemplatesService` (que sanitiza) ou chame `sanitizeEmailHtmlFragment` explicitamente.
2. O worker também sanitiza `body`/fragmentos de `html` no momento do envio (defesa em profundidade).
3. Documentos HTML completos no campo `html` são considerados conteúdo interno confiável (gerados pelo próprio sistema, como o MJML renderizado) e não passam pelo layout novamente.

---

## 4. Templates transacionais (código)

Arquivo: `backend/src/common/mail/mail-templates.ts`

Templates nomeados atuais:

| Nome | Dados (`data`) | Uso |
| --- | --- | --- |
| `auth-reset-password` | `name`, `resetUrl` | Recuperação de senha |
| `auth-two-factor-lockout` | `name`, `ipAddress` | Bloqueio temporário de 2FA |
| `user-email-confirmation` | `name`, `confirmationUrl` | Confirmação de e-mail |
| `user-email-changed` | `name`, `newEmail` | Alerta de alteração de e-mail |

### Como adicionar um novo template transacional

1. Declare o nome e o formato de `data` em `MailTemplateDataMap`.
2. Adicione o `case` correspondente em `buildTemplate` retornando:
   - `contentHtml`: fragmento HTML com os dados escapados via `escapeHtml`;
   - `layout`: `heading`, `preheader`, `cta` (se houver) e demais opções do layout.
3. Envie pelo `mailProvider` sem corpo HTML manual:

```ts
await mailProvider.sendMail(user.email, 'Assunto do e-mail', undefined, {
    template: {
        name: 'user-email-confirmation',
        data: {
            name: `${user.firstName} ${user.lastName}`.trim(),
            confirmationUrl,
        },
    },
    // Opcional: tx para gravar na outbox dentro da mesma transação SQL
});
```

Observações:

- **Escape sempre os dados** com `escapeHtml` (ou deixe que o `buildTemplate` faça isso antes de montar o HTML).
- O assunto continua sendo definido no serviço que envia; o template cuida do corpo/layout.
- Não coloque dados clínicos sensíveis em e-mails; use apenas o necessário para a ação (link, nome, alerta de segurança).
- O template é renderizado no worker dedicado; se o nome for desconhecido ou o CTA tiver URL inválida, o job falha, aplica retry/backoff e vai para dead-letter sem chamar o SMTP.
- Atualize os testes em `backend/src/common/mail/tests/mail.spec.ts` e os testes de serviço afetados.

---

## 5. E-mail alternativo dos modelos do WhatsApp

O campo `email_html_body` da tabela `whatsapp_templates` é um **fragmento HTML sanitizado** (não um documento completo). O layout MJML é aplicado por cima:

- **No preview** (`POST /api/whatsapp/templates/:id/preview`): a API substitui as variáveis de exemplo, sanitiza o fragmento e retorna:
  - `emailHtmlBody`: fragmento sanitizado com as variáveis substituídas;
  - `emailHtml`: documento completo renderizado no layout para exibição no `iframe` com `sandbox=""`.
- **No envio de fallback** (quando o WhatsApp não consegue entregar): o fragmento é sanitizado, enfileirado na `mail_outbox` e o worker renderiza o layout final.

### Regras ao editar pela interface

- Use o editor rico (Tiptap) do modal de modelos: parágrafos, negrito, itálico, sublinhado, listas e links.
- Insira os dados pelos botões de variável (`{{primeiro_nome}}`, `{{data}}`, `{{hora}}`, `{{dia_semana}}`, `{{profissional}}`, `{{departamento}}`, `{{clinica_nome}}`, `{{clinica_telefone}}`, `{{link_confirmacao}}`, `{{link_avaliacao}}`).
- Assunto e corpo devem ser preenchidos juntos ou deixados ambos vazios.
- Tags/atributos fora da allowlist são removidos ao salvar; o validador emite aviso quando detecta `script`, `iframe`, `on...` ou `javascript:`.
- O assunto tem limite de 200 caracteres e o corpo HTML de 20.000 caracteres.

---

## 6. Seed e templates padrão

Arquivo: `backend/src/database/seed-whatsapp.service.ts`

### Seed (`npm run db:seed`)

- Insere os templates de sistema e regras padrão que ainda não existem, **já com o HTML de e-mail sanitizado** pela allowlist.
- Remove/desativa templates e regras obsoletos.
- **Sincroniza o conteúdo dos templates de sistema já existentes** (`is_system = true`) com a definição atual em `backend/src/modules/whatsapp/whatsapp.system-templates.ts`, preservando `is_active`, autoria e templates personalizados.
  - A sincronização também sanitiza o HTML de e-mail antes de salvar (e remove o assunto se o corpo ficar vazio após a sanitização).
  - Atenção: edições feitas pela interface em um template “Padrão do sistema” serão sobrescritas pelo próximo `db:seed`.
  - Para manter um texto próprio, crie um novo modelo personalizado em vez de editar o de sistema.
- Templates personalizados não são alterados pelo seed; qualquer HTML enviado por eles continua sendo sanitizado ao salvar, no preview e no envio pelo worker.

---

## 7. Desenvolvimento e validação

Em desenvolvimento, a API e o worker de e-mail precisam rodar em processos separados:

```bash
cd backend
npm run dev        # API (apenas enfileira na outbox)
npm run dev:mail   # worker dedicado (renderiza + SMTP)
```

O worker também pode ser iniciado compilado com `npm run start:mail`.

Comandos úteis:

```bash
cd backend
npm run lint
npm test -- --reporter=dot
npm run build
```

Testes relacionados:

- `backend/src/common/mail/tests/mail.spec.ts` — sanitização, layout, templates, renderização e texto puro.
- `backend/src/common/queues/tests/mail-outbox.spec.ts` — fila, retry/backoff, dead-letter, renderização no worker.
- `backend/src/modules/whatsapp/tests/whatsapp-templates.service.spec.ts` — sanitização ao salvar, preview e `emailHtml`.
- `backend/src/modules/whatsapp/tests/whatsapp-email-fallback.service.spec.ts` — fallback por e-mail.
- `backend/src/database/tests/seed-whatsapp.service.spec.ts` — sincronização dos templates de sistema já sanitizados.
- `frontend/src/features/whatsapp/components/tests/EmailBodyEditor.spec.tsx` — editor Tiptap de corpo de e-mail.
