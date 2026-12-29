import { escapeHtml } from '@/common/utils/escape-html';
import { env } from '@/env';
import mjml2html from 'mjml';

export interface MailLayoutCta {
    label: string;
    url: string;
}

export interface MailLayoutOptions {
    /** Texto curto exibido na pré-visualização do cliente de e-mail (não aparece no corpo). */
    preheader?: string;
    /** Título opcional dentro do card principal. */
    heading?: string;
    /** Fragmento HTML já sanitizado que forma o corpo do e-mail. */
    contentHtml: string;
    cta?: MailLayoutCta;
    /** Texto adicional do rodapé (ex.: rodapé configurado no WhatsApp). */
    footerText?: string;
    /** Nome da clínica/sistema exibido no cabeçalho e rodapé. */
    clinicName?: string;
}

export type MailLayoutPayload = Pick<MailLayoutOptions, 'preheader' | 'footerText' | 'clinicName'>;

const ALLOWED_CTA_PROTOCOLS = new Set(['http:', 'https:']);

function assertSafeCtaUrl(url: string): string {
    try {
        const parsed = new URL(url);
        if (!ALLOWED_CTA_PROTOCOLS.has(parsed.protocol)) {
            throw new Error('protocolo não permitido');
        }
        return url;
    } catch {
        throw new Error('URL de botão inválida no template de e-mail.');
    }
}

/**
 * Renderiza um e-mail completo e responsivo com MJML usando o layout visual compartilhado
 * (preheader, cabeçalho, card de conteúdo, CTA opcional e rodapé).
 * Todos os textos do layout são escapados; `contentHtml` deve chegar previamente sanitizado.
 */
export async function renderMailLayout(options: MailLayoutOptions): Promise<string> {
    const clinicName = options.clinicName?.trim() || env.CLINIC_NAME;
    const preheader = options.preheader?.trim() || '';
    const footerText =
        options.footerText?.trim() ||
        'Esta mensagem foi enviada automaticamente. Se você não reconhece este contato, ignore este e-mail.';

    const ctaHtml = options.cta
        ? `<mj-button href="${escapeHtml(assertSafeCtaUrl(options.cta.url))}" background-color="#0f766e" color="#ffffff" border-radius="8px" font-size="15px" font-weight="700" inner-padding="12px 24px" padding="8px 0 0">${escapeHtml(options.cta.label)}</mj-button>`
        : '';

    const headingHtml = options.heading?.trim()
        ? `<mj-text font-size="20px" font-weight="700" line-height="1.3" color="#0f172a" padding-bottom="12px">${escapeHtml(options.heading.trim())}</mj-text>`
        : '';

    const mjml = `
<mjml>
    <mj-head>
        <mj-title>${escapeHtml(options.heading?.trim() || clinicName)}</mj-title>
        <mj-preview>${escapeHtml(preheader)}</mj-preview>
        <mj-attributes>
            <mj-all font-family="Arial, Helvetica, sans-serif" />
            <mj-text font-size="15px" line-height="1.6" color="#334155" padding="0 0 12px" />
        </mj-attributes>
    </mj-head>
    <mj-body background-color="#f1f5f9" width="600px">
        <mj-section padding="24px 0 12px">
            <mj-column>
                <mj-text align="center" font-size="14px" font-weight="700" letter-spacing="0.06em" color="#0f766e" padding="0">${escapeHtml(clinicName)}</mj-text>
            </mj-column>
        </mj-section>
        <mj-section background-color="#ffffff" border-radius="12px" padding="28px 28px 20px">
            <mj-column>
                ${headingHtml}
                <mj-text>${options.contentHtml}</mj-text>
                ${ctaHtml}
            </mj-column>
        </mj-section>
        <mj-section padding="18px 24px 32px">
            <mj-column>
                <mj-text align="center" font-size="12px" line-height="1.5" color="#64748b" padding="0">${escapeHtml(clinicName)} — ${escapeHtml(footerText)}</mj-text>
            </mj-column>
        </mj-section>
    </mj-body>
</mjml>`;

    const result = await mjml2html(mjml);
    if (!result.html) {
        throw new Error('Falha ao renderizar o layout MJML do e-mail.');
    }
    return result.html;
}
