import { htmlToPlainText, MailProvider } from '@/common/infra/providers/mail.provider';
import { describe, expect, it, vi } from 'vitest';
import { sanitizeEmailHtmlFragment } from '../mail-html';
import { renderMailLayout } from '../mail-layout';
import { renderOutboxMailHtml } from '../mail-renderer';
import { renderMailTemplate, type MailTemplateName } from '../mail-templates';

describe('[UNIT TEST]: E-mails transacionais (sanitização, layout MJML e templates)', () => {
    it('sanitiza fragmento HTML com allowlist, removendo scripts/eventos e normalizando links', () => {
        const sanitized = sanitizeEmailHtmlFragment(
            '<p onclick="alert(1)">Olá, {{primeiro_nome}}!</p><script>alert("xss")</script><a href="javascript:alert(1)">Ruim</a><a href="{{link_avaliacao}}" title="Avaliar">Avaliar</a><iframe src="https://evil.test"></iframe>',
        );

        expect(sanitized).toContain('<p>Olá, {{primeiro_nome}}!</p>');
        expect(sanitized).not.toContain('<script');
        expect(sanitized).not.toContain('alert');
        expect(sanitized).not.toContain('javascript:');
        expect(sanitized).not.toContain('<iframe');
        expect(sanitized).not.toContain('onclick');
        expect(sanitized).toContain('<a href="{{link_avaliacao}}"');
        expect(sanitized).toContain('target="_blank"');
        expect(sanitized).toContain('rel="noopener noreferrer"');
        expect(sanitized).toContain('title="Avaliar">Avaliar</a>');
        expect(sanitized).toContain('<a>Ruim</a>');
    });

    it('renderiza template transacional no layout compartilhado com CTA, preheader e escape de dados', async () => {
        const html = await renderMailTemplate({
            name: 'auth-reset-password',
            data: {
                name: '<script>Hack</script> Silva',
                resetUrl: 'https://app.clinica.test/recuperar-senha?token=abc',
            },
        });

        expect(html).toMatch(/^<!doctype html>/i);
        expect(html).toContain('Recuperação de senha');
        expect(html).toContain('&lt;script&gt;Hack&lt;/script&gt; Silva');
        expect(html).not.toContain('<script>Hack</script>');
        expect(html).toContain('Criar nova senha');
        expect(html).toContain('https://app.clinica.test/recuperar-senha?token=abc');
        expect(html).toContain('Crie uma nova senha para sua conta.');
    });

    it('renderiza os demais templates transacionais e rejeita template desconhecido', async () => {
        const lockout = await renderMailTemplate({
            name: 'auth-two-factor-lockout',
            data: { name: 'Maria', ipAddress: '203.0.113.10' },
        });
        expect(lockout).toContain('Alerta de segurança');
        expect(lockout).toContain('203.0.113.10');

        const confirmation = await renderMailTemplate({
            name: 'user-email-confirmation',
            data: { name: 'Maria', confirmationUrl: 'https://app.clinica.test/confirmar-email?token=xyz' },
        });
        expect(confirmation).toContain('Confirme seu e-mail');
        expect(confirmation).toContain('https://app.clinica.test/confirmar-email?token=xyz');

        const changed = await renderMailTemplate({
            name: 'user-email-changed',
            data: { name: 'Maria', newEmail: 'novo@clinica.test' },
        });
        expect(changed).toContain('E-mail da conta alterado');
        expect(changed).toContain('novo@clinica.test');

        await expect(renderMailTemplate({ name: 'template-inexistente' as MailTemplateName, data: {} } as never)).rejects.toThrow(
            'Template de e-mail desconhecido',
        );
    });

    it('rejeita CTA com protocolo inseguro no layout', async () => {
        await expect(
            renderMailLayout({
                contentHtml: '<p>Oi</p>',
                cta: { label: 'Clique', url: 'javascript:alert(1)' },
            }),
        ).rejects.toThrow('URL de botão inválida');
    });

    it('renderOutboxMailHtml envolve body legado sanitizado, preserva documento HTML completo e renderiza template', async () => {
        const legacy = await renderOutboxMailHtml({
            to: 'a@b.com',
            subject: 'Lembrete',
            body: '<p>Consulta amanhã</p><script>alert(1)</script>',
            layout: { clinicName: 'Clínica Teste', footerText: 'Rodapé' },
        });
        expect(legacy).toMatch(/^<!doctype html>/i);
        expect(legacy).toContain('Consulta amanhã');
        expect(legacy).not.toContain('<script');
        expect(legacy).toContain('Clínica Teste');
        expect(legacy).toContain('Rodapé');
        const plainText = htmlToPlainText(legacy);
        expect(plainText).toContain('Consulta amanhã');
        expect(plainText).not.toContain('@media');
        expect(plainText).not.toContain('<!doctype');

        const fullDocument = '<!doctype html><html><body><p>Pronto</p></body></html>';
        await expect(renderOutboxMailHtml({ to: 'a@b.com', subject: 'Oi', html: fullDocument })).resolves.toBe(fullDocument);
        await expect(renderOutboxMailHtml({ to: 'a@b.com', subject: 'Oi', body: fullDocument })).resolves.toBe(fullDocument);

        const template = await renderOutboxMailHtml({
            to: 'a@b.com',
            subject: 'Recuperação',
            template: {
                name: 'user-email-confirmation',
                data: { name: 'Maria', confirmationUrl: 'https://app.clinica.test/confirmar-email?token=1' },
            },
        });
        expect(template).toContain('Confirme seu e-mail');

        await expect(renderOutboxMailHtml({ to: 'a@b.com', subject: 'Vazio' })).rejects.toThrow('sem conteúdo');
        await expect(renderOutboxMailHtml({ to: 'a@b.com', subject: 'Script', body: '<script>alert(1)</script>' })).rejects.toThrow(
            'ficou vazio após a sanitização',
        );
    });

    it('MailProvider não deve envolver duas vezes um HTML completo repassado pelo worker e deve gerar text/plain limpo', async () => {
        const sendMail = vi.fn(async (_message: { html: string; text: string; [key: string]: unknown }) => ({ messageId: 'msg-1' }));
        const provider = new MailProvider({ sendMail, close: vi.fn() } as never);

        const fullDocument = '<!doctype html><html><head><style>@media (max-width: 600px) { .a { color: red; } }</style></head><body><p>Pronto</p></body></html>';
        await provider.sendMail('user@example.com', 'Assunto', fullDocument);
        expect(sendMail).toHaveBeenLastCalledWith(
            expect.objectContaining({
                html: fullDocument,
                text: 'Pronto',
            }),
        );

        sendMail.mockClear();
        await provider.sendMail('user@example.com', 'Assunto', '<p>Olá!</p>');
        const sent = sendMail.mock.calls[0]![0];
        expect(sent.html).toMatch(/^<!doctype html>/i);
        expect(sent.html.match(/<!doctype html>/gi)).toHaveLength(1);
        expect(sent.html).toContain('Olá!');
        expect(sent.text).toContain('Olá!');
        expect(sent.text).not.toContain('@media');
    });
});
