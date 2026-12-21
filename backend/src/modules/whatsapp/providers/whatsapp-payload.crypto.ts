import { AppError } from '@/common/exceptions/AppError';
import { createAesGcmCrypto, type AesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { env } from '@/env';

export interface WhatsappAdhocPayload {
    phone: string;
    text: string;
}

function createCrypto(primarySecret: string, previousSecret?: string): AesGcmCrypto {
    return createAesGcmCrypto({
        primarySecret,
        previousSecret,
        hkdfSalt: 'whatsapp-outbox-payload-salt',
        hkdfInfo: 'whatsapp-outbox-v1',
        aadNamespace: 'whatsapp-outbox:v1',
    });
}

let cachedCrypto: AesGcmCrypto | null = null;
let cachedKey: string | null = null;

function getCrypto(): AesGcmCrypto {
    const key = env.WHATSAPP_OUTBOX_ENCRYPTION_KEY;
    if (!key) {
        throw new AppError('WHATSAPP_OUTBOX_ENCRYPTION_KEY não configurada.', 503);
    }
    if (!cachedCrypto || cachedKey !== key) {
        cachedCrypto = createCrypto(key, env.WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY);
        cachedKey = key;
    }
    return cachedCrypto;
}

export function encryptWhatsappPayload(payload: WhatsappAdhocPayload): string {
    return getCrypto().encrypt(JSON.stringify(payload));
}

export function decryptWhatsappPayload(raw: string): WhatsappAdhocPayload | null {
    const key = env.WHATSAPP_OUTBOX_ENCRYPTION_KEY;
    if (!key) {
        return null;
    }
    const aes = cachedCrypto && cachedKey === key ? cachedCrypto : createCrypto(key, env.WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY);
    cachedCrypto = aes;
    cachedKey = key;
    const plain = aes.decrypt(raw);
    if (!plain) {
        return null;
    }
    try {
        const parsed = JSON.parse(plain) as WhatsappAdhocPayload;
        if (typeof parsed.phone !== 'string' || typeof parsed.text !== 'string') {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function isWhatsappPayloadEncryptionConfigured(): boolean {
    return Boolean(env.WHATSAPP_OUTBOX_ENCRYPTION_KEY);
}
