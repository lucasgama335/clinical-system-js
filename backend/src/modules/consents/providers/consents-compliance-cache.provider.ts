import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { computePendingRequiredPolicies, CONSENT_POLICIES, ConsentPolicyDefinition, getRequiredConsentsFingerprint } from '../policies/consent-policies.catalog';
import { IConsentsRepository } from '../repositories/consents.repository';

export interface IUserConsentsComplianceProvider {
    isCompliant(userId: string): Promise<boolean>;
    invalidate(userId: string): Promise<void>;
    getFingerprint?(): string;
}

export class UserConsentsComplianceProvider implements IUserConsentsComplianceProvider {
    private readonly CACHE_TTL_SECONDS = 300;
    private readonly fingerprint: string;
    private readonly runSecurityCacheWrite = createResilientSecurityCacheWriter({
        component: 'consents-compliance-cache',
        logPrefix: '[ConsentsCompliance]',
    });

    constructor(
        private readonly consentsRepository: IConsentsRepository,
        private readonly cache: IRedisCache,
        private readonly catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES,
    ) {
        this.fingerprint = getRequiredConsentsFingerprint(catalog);
    }

    getFingerprint(): string {
        return this.fingerprint;
    }

    private buildKey(userId: string): string {
        return `user-consents-compliant:${userId}:${this.fingerprint}`;
    }

    async isCompliant(userId: string): Promise<boolean> {
        const cacheKey = this.buildKey(userId);

        try {
            const cached = await this.cache.get(cacheKey);
            if (cached === '1') return true;
            if (cached === '0') return false;
        } catch {
            // Fail-open: Redis indisponível cai direto para o PostgreSQL
        }

        const activeConsents = await this.consentsRepository.findActiveByUserId(userId);
        const pending = computePendingRequiredPolicies(activeConsents, this.catalog);
        const compliant = pending.length === 0;

        try {
            await this.cache.set(cacheKey, compliant ? '1' : '0', 'EX', this.CACHE_TTL_SECONDS);
        } catch {
            // Falha ao popular cache não interrompe a requisição
        }

        return compliant;
    }

    async invalidate(userId: string): Promise<void> {
        await this.runSecurityCacheWrite('invalidate-consents-compliance', { userId }, async () => {
            await this.cache.del(this.buildKey(userId));
        });
    }
}
