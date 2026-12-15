import crypto from 'node:crypto';

const FORMAT_VERSION = 'v1';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export interface AesGcmCryptoOptions {
    primarySecret: string;
    previousSecret?: string;
    hkdfSalt: string;
    hkdfInfo: string;
    aadNamespace: string;
}

export interface AesGcmCrypto {
    encrypt(plainText: string, aadContext?: string): string;
    decrypt(raw: string, aadContext?: string): string | null;
}

function deriveKey(secret: string, salt: string, info: string): Buffer {
    return Buffer.from(crypto.hkdfSync('sha256', secret, salt, info, 32));
}

function decodeStrictBase64(value: string, allowEmpty = false): Buffer | null {
    if (allowEmpty && value === '') {
        return Buffer.alloc(0);
    }

    if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
        return null;
    }

    const decoded = Buffer.from(value, 'base64');
    return decoded.toString('base64') === value ? decoded : null;
}

function decryptBuffer(iv: Buffer, authTag: Buffer, encrypted: Buffer, key: Buffer, aad: Buffer): string | null {
    try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
            authTagLength: AUTH_TAG_LENGTH_BYTES,
        });
        decipher.setAAD(aad);
        decipher.setAuthTag(authTag);
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        return decrypted.toString('utf8');
    } catch {
        return null;
    }
}

export function createAesGcmCrypto(options: AesGcmCryptoOptions): AesGcmCrypto {
    const primaryKey = deriveKey(options.primarySecret, options.hkdfSalt, options.hkdfInfo);
    const previousKey = options.previousSecret && options.previousSecret !== options.primarySecret ? deriveKey(options.previousSecret, options.hkdfSalt, options.hkdfInfo) : null;

    const buildAad = (aadContext?: string): Buffer => {
        const value = aadContext ? `${options.aadNamespace}:${aadContext}` : options.aadNamespace;
        return Buffer.from(value, 'utf8');
    };

    const tryKeys = (iv: Buffer, authTag: Buffer, encrypted: Buffer, aad: Buffer): string | null => {
        const primaryResult = decryptBuffer(iv, authTag, encrypted, primaryKey, aad);
        if (primaryResult !== null) {
            return primaryResult;
        }

        if (previousKey) {
            return decryptBuffer(iv, authTag, encrypted, previousKey, aad);
        }

        return null;
    };

    const encrypt = (plainText: string, aadContext?: string): string => {
        const iv = crypto.randomBytes(IV_LENGTH_BYTES);
        const cipher = crypto.createCipheriv('aes-256-gcm', primaryKey, iv, {
            authTagLength: AUTH_TAG_LENGTH_BYTES,
        });
        cipher.setAAD(buildAad(aadContext));

        const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();

        return `${FORMAT_VERSION}.${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
    };

    const decrypt = (raw: string, aadContext?: string): string | null => {
        const parts = raw.split('.');
        if (parts.length !== 4) {
            return null;
        }

        const [version, ivB64, tagB64, dataB64] = parts;
        if (version !== FORMAT_VERSION) {
            return null;
        }

        const iv = decodeStrictBase64(ivB64);
        const authTag = decodeStrictBase64(tagB64);
        const encrypted = decodeStrictBase64(dataB64, true);

        if (!iv || !authTag || !encrypted || iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
            return null;
        }

        return tryKeys(iv, authTag, encrypted, buildAad(aadContext));
    };

    return { encrypt, decrypt };
}
