import type { MailOutboxPayload } from '@/common/queues/mail-payload.crypto';
import { sanitizeEmailHtmlFragment } from './mail-html';
import { renderMailLayout } from './mail-layout';
import { renderMailTemplate, type MailTemplatePayload } from './mail-templates';

export function isFullHtmlDocument(html: string): boolean {
    const trimmed = html.trimStart();
    return /^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed);
}

/**
 * Resolve o HTML final de um e-mail da outbox:
 * - `template`: renderiza um template transacional nomeado (MJML + layout compartilhado);
 * - `html`: documento HTML completo é enviado como está; fragmento é sanitizado e envolvido no layout;
 * - `body` (legado): fragmento HTML sanitizado e envolvido no layout compartilhado.
 */
export async function renderOutboxMailHtml(payload: MailOutboxPayload): Promise<string> {
    const layout = payload.layout;

    if (payload.template) {
        return renderMailTemplate(payload.template as MailTemplatePayload);
    }

    if (typeof payload.html === 'string' && payload.html.trim()) {
        if (isFullHtmlDocument(payload.html)) {
            return payload.html;
        }
        const safeFragment = sanitizeEmailHtmlFragment(payload.html);
        if (!safeFragment) {
            throw new Error('Conteúdo HTML do e-mail ficou vazio após a sanitização.');
        }
        return renderMailLayout({
            contentHtml: safeFragment,
            preheader: layout?.preheader ?? payload.subject,
            footerText: layout?.footerText,
            clinicName: layout?.clinicName,
        });
    }

    if (typeof payload.body === 'string' && payload.body.trim()) {
        // O worker pode repassar um HTML já renderizado no parâmetro `body` ao MailProvider.
        if (isFullHtmlDocument(payload.body)) {
            return payload.body;
        }
        const safeFragment = sanitizeEmailHtmlFragment(payload.body);
        if (!safeFragment) {
            throw new Error('Conteúdo HTML do e-mail ficou vazio após a sanitização.');
        }
        return renderMailLayout({
            contentHtml: safeFragment,
            preheader: layout?.preheader ?? payload.subject,
            footerText: layout?.footerText,
            clinicName: layout?.clinicName,
        });
    }

    throw new Error('Payload de e-mail sem conteúdo (body, html ou template).');
}
