import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { computePendingRequiredPolicies, CONSENT_POLICIES, ConsentPolicyDefinition, getRequiredConsentsFingerprint } from '../policies/consent-policies.catalog';
import { IConsentsRepository } from '../repositories/consents.repository';

export interface IUserConsentsComplianceProvider {
    isCompliant(userId: string): Promise<boolean>;
    invalidate(userId: string): Promise<void>;
    markNonCompliant?(userId: string): Promise<void>;
    getFingerprint?(): string;
}

const CACHE_TTL_SECONDS = 60;
const NON_COMPLIANT_CACHE_TTL_SECONDS = 3600;

export class UserConsentsComplianceProvider implements IUserConsentsComplianceProvider {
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

    private buildQueueKey(userId: string): string {
        return `consents-compliant:${userId}:${this.fingerprint}`;
    }

    hasPending(userId: string): boolean {
        return this.runSecurityCacheWrite.hasPending(this.buildQueueKey(userId));
    }

    async isCompliant(userId: string): Promise<boolean> {
        const cacheKey = this.buildKey(userId);
        const hasPendingWrite = this.runSecurityCacheWrite.hasPending(this.buildQueueKey(userId));
        if (!hasPendingWrite) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached === '1') return true;
                if (cached === '0') return false;
            } catch {
                // Fail-open: Redis indisponível cai direto para o PostgreSQL
            }
        }
        const activeConsents = await this.consentsRepository.findActiveByUserId(userId);
        const pending = computePendingRequiredPolicies(activeConsents, this.catalog);
        const compliant = pending.length === 0;
        if (!hasPendingWrite) {
            try {
                await this.cache.set(cacheKey, compliant ? '1' : '0', 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // Falha ao popular cache não interrompe a requisição
            }
        }
        return compliant;
    }

    async markNonCompliant(userId: string): Promise<void> {
        const cacheKey = this.buildKey(userId);
        const queueKey = this.buildQueueKey(userId);
        this.runSecurityCacheWrite.cancelPending(queueKey);
        await this.runSecurityCacheWrite(
            'mark-consents-non-compliant',
            { userId },
            async () => {
                await this.cache.set(cacheKey, '0', 'EX', NON_COMPLIANT_CACHE_TTL_SECONDS);
            },
            { queueKey },
        );
    }

    async invalidate(userId: string): Promise<void> {
        const cacheKey = this.buildKey(userId);
        const queueKey = this.buildQueueKey(userId);
        this.runSecurityCacheWrite.cancelPending(queueKey);
        await this.runSecurityCacheWrite(
            'invalidate-consents-compliance',
            { userId },
            async () => {
                await this.cache.del(cacheKey);
            },
            { queueKey },
        );
    }
}

export async function persistNonCompliantConsentsInCache(
    provider: Pick<IUserConsentsComplianceProvider, 'markNonCompliant' | 'invalidate'> | undefined,
    userId: string,
): Promise<void> {
    if (!provider) {
        return;
    }
    if (provider.markNonCompliant) {
        await provider.markNonCompliant(userId);
        return;
    }
    await provider.invalidate(userId);
}
