import type { MailOutboxPayload } from '@/common/queues/mail-payload.crypto';
import { encryptMailPayload } from '@/common/queues/mail-payload.crypto';
import { IMailOutboxRepository } from '@/common/queues/mail-outbox.repository';
import { IMailProvider, SendMailOptions } from './mail.provider';

export class OutboxMailProvider implements IMailProvider {
    private onEnqueuedListener?: () => void;

    constructor(private readonly mailOutboxRepository: IMailOutboxRepository) {}

    setOnEnqueuedListener(listener: (() => void) | undefined): void {
        this.onEnqueuedListener = listener;
    }

    async sendMail(to: string, subject: string, body: string | undefined, options?: SendMailOptions): Promise<void> {
        const hasBody = typeof body === 'string' && body.trim().length > 0;
        const hasHtml = typeof options?.html === 'string' && options.html.trim().length > 0;
        const hasTemplate = Boolean(options?.template);
        if (!hasBody && !hasHtml && !hasTemplate) {
            throw new Error('Conteúdo do e-mail ausente: informe body, html ou template.');
        }

        const payload: MailOutboxPayload = {
            to,
            subject,
            ...(hasBody ? { body } : {}),
            ...(hasHtml ? { html: options?.html } : {}),
            ...(hasTemplate ? { template: options?.template } : {}),
            ...(options?.layout ? { layout: options.layout } : {}),
            ...(options?.text !== undefined ? { text: options.text } : {}),
            ...(options?.replyTo !== undefined ? { replyTo: options.replyTo } : {}),
        };

        const encryptedPayload = encryptMailPayload(payload);

        await this.mailOutboxRepository.enqueue(
            {
                encryptedPayload,
                scheduledFor: options?.scheduledFor,
                maxAttempts: options?.maxAttempts,
            },
            options?.tx,
        );

        // Quando não há tx aberta nem agendamento futuro, permite acionar um listener de notificação opcional
        if (!options?.tx && (!options?.scheduledFor || options.scheduledFor.getTime() <= Date.now())) {
            this.onEnqueuedListener?.();
        }
    }

    notifyEnqueued(): void {
        this.onEnqueuedListener?.();
    }
}
