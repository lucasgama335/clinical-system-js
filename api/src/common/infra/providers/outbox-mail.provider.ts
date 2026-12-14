import { IMailOutboxRepository } from '@/common/queues/mail-outbox.repository';
import { encryptMailPayload } from '@/common/queues/mail-payload.crypto';
import { IMailProvider, MailProvider, SendMailOptions } from './mail.provider';

export class OutboxMailProvider implements IMailProvider {
    private onEnqueuedListener?: () => void;

    constructor(
        private readonly mailOutboxRepository: IMailOutboxRepository,
        private readonly smtpMailProvider: Pick<MailProvider, 'checkConnection' | 'close'>,
    ) {}

    setOnEnqueuedListener(listener: (() => void) | undefined): void {
        this.onEnqueuedListener = listener;
    }

    async checkConnection(): Promise<boolean> {
        return this.smtpMailProvider.checkConnection();
    }

    async sendMail(to: string, subject: string, body: string, options?: SendMailOptions): Promise<void> {
        const encryptedPayload = encryptMailPayload({
            to,
            subject,
            body,
            text: options?.text,
            replyTo: options?.replyTo,
        });

        await this.mailOutboxRepository.enqueue(
            {
                encryptedPayload,
                scheduledFor: options?.scheduledFor,
                maxAttempts: options?.maxAttempts,
            },
            options?.tx,
        );

        // Quando não há tx aberta nem agendamento futuro, acorda o worker embutido imediatamente
        if (!options?.tx && !options?.scheduledFor) {
            this.onEnqueuedListener?.();
        }
    }

    close(): void {
        this.smtpMailProvider.close();
    }

    notifyEnqueued(): void {
        this.onEnqueuedListener?.();
    }
}
