import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';

export type EmailConfirmationStatus = 'confirmed' | 'unconfirmed' | 'not_found';

export interface IUserEmailConfirmationProvider {
    getStatus(userId: string): Promise<EmailConfirmationStatus>;
    invalidate(userId: string): Promise<void>;
    markUnconfirmed?(userId: string): Promise<void>;
}

const CACHE_TTL_SECONDS = 60;
const UNCONFIRMED_CACHE_TTL_SECONDS = 3600;

export class UserEmailConfirmationProvider implements IUserEmailConfirmationProvider {
    private readonly runSecurityCacheWrite = createResilientSecurityCacheWriter({
        component: 'email-confirmation-cache',
        logPrefix: '[EmailConfirmation]',
    });

    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly cache: IRedisCache,
    ) {}

    private buildKey(userId: string): string {
        return `user-email-confirmed:${userId}`;
    }

    private buildQueueKey(userId: string): string {
        return `email-confirmed:${userId}`;
    }

    hasPending(userId: string): boolean {
        return this.runSecurityCacheWrite.hasPending(this.buildQueueKey(userId));
    }

    async getStatus(userId: string): Promise<EmailConfirmationStatus> {
        const cacheKey = this.buildKey(userId);
        const hasPendingWrite = this.runSecurityCacheWrite.hasPending(this.buildQueueKey(userId));
        if (!hasPendingWrite) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached === '1') return 'confirmed';
                if (cached === '0') return 'unconfirmed';
            } catch {
                // Fail-open: Redis indisponível cai direto para o PostgreSQL
            }
        }
        const user = await this.userRepository.findById(userId);
        if (!user) {
            return 'not_found';
        }
        const status: EmailConfirmationStatus = user.isEmailConfirmed ? 'confirmed' : 'unconfirmed';
        if (!hasPendingWrite) {
            try {
                await this.cache.set(cacheKey, user.isEmailConfirmed ? '1' : '0', 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // Falha ao popular cache não interrompe a requisição
            }
        }
        return status;
    }

    async markUnconfirmed(userId: string): Promise<void> {
        const cacheKey = this.buildKey(userId);
        const queueKey = this.buildQueueKey(userId);
        this.runSecurityCacheWrite.cancelPending(queueKey);
        await this.runSecurityCacheWrite(
            'mark-email-unconfirmed',
            { userId },
            async () => {
                await this.cache.set(cacheKey, '0', 'EX', UNCONFIRMED_CACHE_TTL_SECONDS);
            },
            { queueKey },
        );
    }

    async invalidate(userId: string): Promise<void> {
        const cacheKey = this.buildKey(userId);
        const queueKey = this.buildQueueKey(userId);
        this.runSecurityCacheWrite.cancelPending(queueKey);
        await this.runSecurityCacheWrite(
            'invalidate-email-confirmed',
            { userId },
            async () => {
                await this.cache.del(cacheKey);
            },
            { queueKey },
        );
    }
}

export async function persistEmailUnconfirmedInCache(provider: Pick<IUserEmailConfirmationProvider, 'markUnconfirmed' | 'invalidate'> | undefined, userId: string): Promise<void> {
    if (!provider) {
        return;
    }
    if (provider.markUnconfirmed) {
        await provider.markUnconfirmed(userId);
        return;
    }
    await provider.invalidate(userId);
}
