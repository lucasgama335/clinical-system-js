import { logger } from '@/common/utils/logger';
import type Redis from 'ioredis';
import type { INoticesRepository } from '../notices.repository';

const BLOCKING_NOTICE_VERSION_KEY = 'notices:blocking:version';
const BLOCKING_NOTICE_KEY_PREFIX = 'notices:blocking:v';
const BLOCKING_NOTICE_CACHE_TTL_SECONDS = 120;

export interface INoticesBlockingProvider {
    hasPendingBlockingNotice(userId: string): Promise<boolean>;
}

export interface INoticesBlockingCacheInvalidator {
    invalidateAll(): Promise<void>;
    invalidateUser(userId: string): Promise<void>;
}

export class NoticesBlockingProvider implements INoticesBlockingProvider, INoticesBlockingCacheInvalidator {
    constructor(
        private readonly noticesRepository: Pick<INoticesRepository, 'hasPendingBlockingNotice'>,
        private readonly redisClient?: Pick<Redis, 'get' | 'set' | 'incr' | 'del'>,
    ) {}

    private async getVersion(): Promise<string> {
        if (!this.redisClient) {
            return '1';
        }
        try {
            const version = await this.redisClient.get(BLOCKING_NOTICE_VERSION_KEY);
            return version && version.length > 0 ? version : '1';
        } catch (error) {
            logger.warn({ err: error }, '[NoticesBlockingProvider] Falha ao ler versão do cache no Redis (fail-open).');
            return '1';
        }
    }

    private buildUserKey(version: string, userId: string): string {
        return `${BLOCKING_NOTICE_KEY_PREFIX}${version}:${userId}`;
    }

    async hasPendingBlockingNotice(userId: string): Promise<boolean> {
        if (!this.redisClient) {
            return this.noticesRepository.hasPendingBlockingNotice(userId);
        }

        let cacheKey: string | null;
        try {
            const version = await this.getVersion();
            cacheKey = this.buildUserKey(version, userId);
            const cached = await this.redisClient.get(cacheKey);
            if (cached === '1') return true;
            if (cached === '0') return false;
        } catch (error) {
            logger.warn({ err: error }, '[NoticesBlockingProvider] Falha ao consultar cache no Redis (fail-open).');
            cacheKey = null;
        }

        const hasPending = await this.noticesRepository.hasPendingBlockingNotice(userId);

        if (cacheKey) {
            try {
                await this.redisClient.set(cacheKey, hasPending ? '1' : '0', 'EX', BLOCKING_NOTICE_CACHE_TTL_SECONDS);
            } catch (error) {
                logger.warn({ err: error }, '[NoticesBlockingProvider] Falha ao gravar cache no Redis (fail-open).');
            }
        }

        return hasPending;
    }

    async invalidateAll(): Promise<void> {
        if (!this.redisClient) {
            return;
        }
        try {
            await this.redisClient.incr(BLOCKING_NOTICE_VERSION_KEY);
        } catch (error) {
            logger.warn({ err: error }, '[NoticesBlockingProvider] Falha ao invalidar versão global do cache no Redis.');
        }
    }

    async invalidateUser(userId: string): Promise<void> {
        if (!this.redisClient) {
            return;
        }
        try {
            const version = await this.getVersion();
            await this.redisClient.del(this.buildUserKey(version, userId));
        } catch (error) {
            logger.warn({ err: error, userId }, '[NoticesBlockingProvider] Falha ao invalidar cache do usuário no Redis.');
        }
    }
}
