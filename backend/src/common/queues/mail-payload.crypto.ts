import type { MailLayoutPayload } from '@/common/mail/mail-layout';
import type { MailTemplatePayload } from '@/common/mail/mail-templates';
import { createAesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { env } from '@/env';

export interface MailOutboxTemplatePayload {
    name: string;
    data: Record<string, string>;
}

export interface MailOutboxPayload {
    to: string;
    subject: string;
    /** Fragmento HTML (legado ou já sanitizado) envolvido no layout compartilhado no envio. */
    body?: string;
    /** Documento HTML completo (enviado como está) ou fragmento HTML (sanitizado e envolvido no layout). */
    html?: string;
    /** Template transacional nomeado, renderizado no worker dedicado. */
    template?: MailOutboxTemplatePayload | MailTemplatePayload;
    /** Opções visuais do layout compartilhado (preheader, rodapé, nome da clínica). */
    layout?: MailLayoutPayload;
    text?: string;
    replyTo?: string;
}

export function createMailPayloadCrypto(primarySecret: string, previousSecret?: string) {
    const aes = createAesGcmCrypto({
        primarySecret,
        previousSecret,
        hkdfSalt: 'mail-outbox-payload-salt',
        hkdfInfo: 'mail-outbox-v1',
        aadNamespace: 'mail-outbox:v1',
    });

    const encrypt = (payload: MailOutboxPayload): string => {
        return aes.encrypt(JSON.stringify(payload));
    };

    const decrypt = (raw: string): MailOutboxPayload | null => {
        const plain = aes.decrypt(raw);
        if (!plain) return null;

        try {
            return JSON.parse(plain) as MailOutboxPayload;
        } catch {
            return null;
        }
    };

    return { encrypt, decrypt };
}

const defaultCrypto = createMailPayloadCrypto(env.MAIL_OUTBOX_ENCRYPTION_KEY, env.MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY);

export const encryptMailPayload = defaultCrypto.encrypt;
export const decryptMailPayload = defaultCrypto.decrypt;
