import { createAesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { env } from '@/env';
import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';

export interface GeneratedTotpSetup {
    secretBase32: string;
    otpauthUrl: string;
}

export interface ITotpProvider {
    generateSecret(accountEmail: string): GeneratedTotpSetup;
    /**
     * Valida o código de 6 dígitos na janela ±1 step (90s totais).
     * Retorna o número absoluto do time-step validado (para proteção anti-replay) ou null se inválido.
     */
    verifyCode(secretBase32: string, code: string, timestampMs?: number): number | null;
    encryptSecret(secretBase32: string, userId?: string): string;
    decryptSecret(encrypted: string, userId?: string): string | null;
    generateBackupCodes(count?: number): string[];
    hashBackupCode(userId: string, rawCode: string): string;
    /**
     * Retorna os hashes candidatos para validação do código de recuperação (chave atual + chave anterior durante rotação).
     */
    hashBackupCodeCandidates(userId: string, rawCode: string): string[];
}

export interface OtpAuthTotpProviderOptions {
    primaryEncryptionKey?: string;
    previousEncryptionKey?: string;
}

const TOTP_PERIOD_SECONDS = 30;
const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars sem ambíguos (0/O, 1/I)

function generateSingleBackupCode(): string {
    const bytes = crypto.randomBytes(10);
    let chars = '';
    for (let i = 0; i < 10; i++) {
        chars += BACKUP_CODE_ALPHABET[bytes[i] & 31];
    }
    // Formato XXXX-XXXX-XX (50 bits de entropia por código)
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 10)}`;
}

function deriveBackupCodeHmacKey(secret: string): Buffer {
    return Buffer.from(crypto.hkdfSync('sha256', secret, 'auth-backup-code-salt', 'backup-code-v1', 32));
}

export class OtpAuthTotpProvider implements ITotpProvider {
    private readonly secretCrypto;
    private readonly backupCodeHmacKey: Buffer;
    private readonly previousBackupCodeHmacKey: Buffer | null;

    constructor(options: OtpAuthTotpProviderOptions = {}) {
        const primaryKey = options.primaryEncryptionKey ?? env.TWO_FACTOR_ENCRYPTION_KEY;
        const previousKey = options.previousEncryptionKey ?? env.TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY;

        this.secretCrypto = createAesGcmCrypto({
            primarySecret: primaryKey,
            previousSecret: previousKey,
            hkdfSalt: 'auth-totp-secret-salt',
            hkdfInfo: 'totp-secret-v1',
            aadNamespace: 'totp-secret:v1',
        });

        this.backupCodeHmacKey = deriveBackupCodeHmacKey(primaryKey);
        this.previousBackupCodeHmacKey = previousKey && previousKey !== primaryKey ? deriveBackupCodeHmacKey(previousKey) : null;
    }

    private computeBackupCodeHmac(key: Buffer, userId: string, rawCode: string): string {
        const normalized = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        return crypto.createHmac('sha256', key).update(`${userId}:${normalized}`).digest('hex');
    }

    generateSecret(accountEmail: string): GeneratedTotpSetup {
        const secret = new OTPAuth.Secret({ size: 20 }); // 160 bits (RFC 4226 / RFC 6238)
        const totp = new OTPAuth.TOTP({
            issuer: env.TOTP_ISSUER,
            label: accountEmail,
            algorithm: 'SHA1',
            digits: 6,
            period: TOTP_PERIOD_SECONDS,
            secret,
        });

        return {
            secretBase32: secret.base32,
            otpauthUrl: totp.toString(),
        };
    }

    verifyCode(secretBase32: string, code: string, timestampMs = Date.now()): number | null {
        const normalizedCode = code.trim();
        if (!/^\d{6}$/.test(normalizedCode)) {
            return null;
        }

        const totp = new OTPAuth.TOTP({
            issuer: env.TOTP_ISSUER,
            algorithm: 'SHA1',
            digits: 6,
            period: TOTP_PERIOD_SECONDS,
            secret: OTPAuth.Secret.fromBase32(secretBase32),
        });

        const delta = totp.validate({ token: normalizedCode, window: 1, timestamp: timestampMs });
        if (delta === null) {
            return null;
        }

        const currentCounter = Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
        return currentCounter + delta;
    }

    encryptSecret(secretBase32: string, userId?: string): string {
        return this.secretCrypto.encrypt(secretBase32, userId);
    }

    decryptSecret(encrypted: string, userId?: string): string | null {
        return this.secretCrypto.decrypt(encrypted, userId);
    }

    generateBackupCodes(count = 8): string[] {
        const codes = new Set<string>();
        while (codes.size < count) {
            codes.add(generateSingleBackupCode());
        }
        return [...codes];
    }

    hashBackupCode(userId: string, rawCode: string): string {
        return this.computeBackupCodeHmac(this.backupCodeHmacKey, userId, rawCode);
    }

    hashBackupCodeCandidates(userId: string, rawCode: string): string[] {
        const primaryHash = this.computeBackupCodeHmac(this.backupCodeHmacKey, userId, rawCode);
        if (!this.previousBackupCodeHmacKey) {
            return [primaryHash];
        }

        const previousHash = this.computeBackupCodeHmac(this.previousBackupCodeHmacKey, userId, rawCode);
        return previousHash === primaryHash ? [primaryHash] : [primaryHash, previousHash];
    }
}
