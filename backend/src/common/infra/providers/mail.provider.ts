import type { MailLayoutPayload } from '@/common/mail/mail-layout';
import { renderOutboxMailHtml } from '@/common/mail/mail-renderer';
import type { MailTemplatePayload } from '@/common/mail/mail-templates';
import { logger } from '@/common/utils/logger';
import { TransactionClient } from '@/database';
import { env } from '@/env';
import nodemailer from 'nodemailer';

export interface SendMailOptions {
    text?: string;
    replyTo?: string;
    /** Documento HTML completo ou fragmento HTML do corpo (alternativo ao parâmetro `body`). */
    html?: string;
    /** Template transacional nomeado renderizado no worker/layout compartilhado. */
    template?: MailTemplatePayload;
    /** Opções visuais do layout compartilhado (preheader, rodapé, nome da clínica). */
    layout?: MailLayoutPayload;
    /** Quando informado, grava o e-mail na outbox dentro da mesma transação SQL */
    tx?: TransactionClient;
    /** Permite agendar o disparo para uma data/hora futura (ex.: lembretes de consulta) */
    scheduledFor?: Date;
    maxAttempts?: number;
}

export interface IMailProvider {
    sendMail(to: string, subject: string, body: string | undefined, options?: SendMailOptions): Promise<void>;
    /** Notifica o worker de e-mail após o commit de uma transação que usou `options.tx` */
    notifyEnqueued?(): void;
}

/**
 * Converte HTML simples em texto puro preservando URLs de links (`<a href="...">`)
 * para melhorar entregabilidade, anti-spam e leitura em clientes sem HTML.
 */
export function htmlToPlainText(html: string): string {
    return html
        // Remove cabeçalho, estilos, scripts e comentários (inclui condicionais MSO do MJML)
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<head[\s\S]*?<\/head>/gi, '')
        .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
        .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi, '$2 ($1)')
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replaceAll('&amp;', '&')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&nbsp;', ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export function resolveSmtpTlsConfig(config: { smtpSecure: 'true' | 'false'; smtpRequireTls?: 'true' | 'false'; nodeEnv: string }): { secure: boolean; requireTLS: boolean } {
    const secure = config.smtpSecure === 'true';
    const requireTLS = !secure && (config.smtpRequireTls ? config.smtpRequireTls === 'true' : config.nodeEnv === 'production');

    return { secure, requireTLS };
}

export const mailTransporter = () => {
    const { secure, requireTLS } = resolveSmtpTlsConfig({
        smtpSecure: env.SMTP_SECURE,
        smtpRequireTls: env.SMTP_REQUIRE_TLS,
        nodeEnv: env.NODE_ENV,
    });

    return nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure, // true para 465 (SMTPS), false para 587 (STARTTLS)
        requireTLS, // impede downgrade para texto claro na porta 587
        auth: {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
        },
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
    });
};

export class MailProvider implements IMailProvider {
    constructor(private readonly transporter: ReturnType<typeof mailTransporter>) {}

    async checkConnection(): Promise<boolean> {
        try {
            await this.transporter.verify();
            return true;
        } catch (error) {
            if (env.NODE_ENV === 'development') console.error('Falha ao conectar ao servidor SMTP:', error);
            logger.error({ err: error }, 'Falha ao conectar ao servidor SMTP.');
            return false;
        }
    }

    async sendMail(to: string, subject: string, body: string | undefined, options?: SendMailOptions): Promise<void> {
        try {
            const html = await renderOutboxMailHtml({
                to,
                subject,
                ...(body !== undefined ? { body } : {}),
                ...(options?.html !== undefined ? { html: options.html } : {}),
                ...(options?.template !== undefined ? { template: options.template } : {}),
                ...(options?.layout !== undefined ? { layout: options.layout } : {}),
            });

            const mailResponse = await this.transporter.sendMail({
                from: env.SMTP_FROM || 'noreply@example.com',
                to,
                subject,
                html,
                text: options?.text ?? htmlToPlainText(html),
                ...(options?.replyTo ? { replyTo: options.replyTo } : {}),
            });

            if (env.NODE_ENV === 'development') {
                const previewUrl = nodemailer.getTestMessageUrl(mailResponse);
                logger.debug({ messageId: mailResponse.messageId, previewUrl: previewUrl || undefined }, '[MailProvider] E-mail enviado');
            }
        } catch (error) {
            if (env.NODE_ENV === 'development') console.error('Erro ao enviar email:', error);
            // O erro é propagado para o MailOutboxWorker, que aplica sanitizeSensitiveErrorText antes de logar/reportar.
            throw error;
        }
    }

    close(): void {
        this.transporter.close();
    }
}
