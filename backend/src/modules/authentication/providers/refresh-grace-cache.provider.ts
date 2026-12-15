import { createAesGcmCrypto } from '@/common/utils/aes-gcm.crypto';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import { IRedisCache } from './authentication.provider';

export interface GraceRotationEntry {
    sessionId: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: string;
    isPersistent: boolean;
}

export interface IRefreshGraceCacheProvider {
    get(previousTokenHash: string): Promise<GraceRotationEntry | null>;
    set(previousTokenHash: string, entry: GraceRotationEntry, ttlSeconds: number): Promise<void>;
    del(previousTokenHash: string): Promise<void>;
}

const graceCrypto = createAesGcmCrypto({
    primarySecret: env.JWT_SECRET,
    hkdfSalt: 'auth-refresh-grace-salt',
    hkdfInfo: 'refresh-grace-cache-v1',
    aadNamespace: 'refresh-grace:v1',
});

export class RefreshGraceCacheProvider implements IRefreshGraceCacheProvider {
    private buildKey(previousTokenHash: string): string {
        return `refresh-grace:${previousTokenHash}`;
    }

    constructor(private readonly cache: IRedisCache) {}

    async get(previousTokenHash: string): Promise<GraceRotationEntry | null> {
        try {
            const raw = await this.cache.get(this.buildKey(previousTokenHash));
            if (!raw) return null;

            const plain = graceCrypto.decrypt(raw, previousTokenHash);
            if (!plain) return null;

            return JSON.parse(plain) as GraceRotationEntry;
        } catch (error) {
            logger.warn({ err: error }, '[RefreshGraceCache] Falha ao ler grace cache no Redis (fail-open)');
            return null;
        }
    }

    async set(previousTokenHash: string, entry: GraceRotationEntry, ttlSeconds: number): Promise<void> {
        try {
            const encrypted = graceCrypto.encrypt(JSON.stringify(entry), previousTokenHash);
            await this.cache.set(this.buildKey(previousTokenHash), encrypted, 'EX', ttlSeconds);
        } catch (error) {
            logger.warn({ err: error }, '[RefreshGraceCache] Falha ao gravar grace cache no Redis (fail-open)');
        }
    }

    async del(previousTokenHash: string): Promise<void> {
        try {
            await this.cache.del(this.buildKey(previousTokenHash));
        } catch (error) {
            logger.warn({ err: error }, '[RefreshGraceCache] Falha ao remover grace cache no Redis (fail-open)');
        }
    }
}
