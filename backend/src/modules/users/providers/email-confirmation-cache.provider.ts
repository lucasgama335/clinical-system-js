import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';

export type EmailConfirmationStatus = 'confirmed' | 'unconfirmed' | 'not_found';

export interface IUserEmailConfirmationProvider {
    getStatus(userId: string): Promise<EmailConfirmationStatus>;
    invalidate(userId: string): Promise<void>;
}

export class UserEmailConfirmationProvider implements IUserEmailConfirmationProvider {
    private readonly CACHE_TTL_SECONDS = 300;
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

    async getStatus(userId: string): Promise<EmailConfirmationStatus> {
        const cacheKey = this.buildKey(userId);

        try {
            const cached = await this.cache.get(cacheKey);
            if (cached === '1') return 'confirmed';
            if (cached === '0') return 'unconfirmed';
        } catch {
            // Fail-open: Redis indisponível cai direto para o PostgreSQL
        }

        const user = await this.userRepository.findById(userId);
        if (!user) {
            return 'not_found';
        }

        const status: EmailConfirmationStatus = user.isEmailConfirmed ? 'confirmed' : 'unconfirmed';

        try {
            await this.cache.set(cacheKey, user.isEmailConfirmed ? '1' : '0', 'EX', this.CACHE_TTL_SECONDS);
        } catch {
            // Falha ao popular cache não interrompe a requisição
        }

        return status;
    }

    async invalidate(userId: string): Promise<void> {
        await this.runSecurityCacheWrite('invalidate-email-confirmed', { userId }, async () => {
            await this.cache.del(this.buildKey(userId));
        });
    }
}
