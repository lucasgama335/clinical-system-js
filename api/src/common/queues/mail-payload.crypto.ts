import { createAesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { env } from '@/env';

export interface MailOutboxPayload {
    to: string;
    subject: string;
    body: string;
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
