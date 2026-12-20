import { logger } from '@/common/utils/logger';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_POLICIES, ConsentPolicyDefinition, getRequiredConsentsFingerprint } from '../policies/consent-policies.catalog';
import { persistNonCompliantConsentsInCache, UserConsentsComplianceProvider } from '../providers/consents-compliance-cache.provider';
import { InMemoryConsentsRepository } from './repositories/in-memory-consents.repository';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

class InMemoryCache implements IRedisCache {
    public store = new Map<string, string>();
    public ttls = new Map<string, number>();
    public shouldThrowOnGet = false;
    public shouldThrowOnSet = false;
    public shouldThrowOnDel = false;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrowOnGet) throw new Error('Redis offline');
        return this.store.get(key) ?? null;
    }

    async set(key: string, value: string, _mode?: 'EX', seconds?: number, nx?: 'NX'): Promise<'OK' | null> {
        if (this.shouldThrowOnSet) throw new Error('Redis offline');
        if (nx === 'NX' && this.store.has(key)) return null;
        this.store.set(key, value);
        if (seconds !== undefined) this.ttls.set(key, seconds);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis offline');
        this.ttls.delete(key);
        return this.store.delete(key) ? 1 : 0;
    }
}

describe('[UNIT TEST]: UserConsentsComplianceProvider', () => {
    let consentsRepository: InMemoryConsentsRepository;
    let cache: InMemoryCache;
    let provider: UserConsentsComplianceProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        consentsRepository = new InMemoryConsentsRepository();
        cache = new InMemoryCache();
        provider = new UserConsentsComplianceProvider(consentsRepository, cache);
    });

    it('deve expor o fingerprint determinístico das políticas obrigatórias vigentes', () => {
        expect(provider.getFingerprint()).toBe(getRequiredConsentsFingerprint(CONSENT_POLICIES));
    });

    it('deve retornar false quando faltarem consentimentos obrigatórios e gravar "0" no cache com TTL de 60s e NX', async () => {
        const spyFind = vi.spyOn(consentsRepository, 'findActiveByUserId');
        const setSpy = vi.spyOn(cache, 'set');

        expect(await provider.isCompliant('user-1')).toBe(false);
        expect(await provider.isCompliant('user-1')).toBe(false);
        expect(spyFind).toHaveBeenCalledTimes(1);
        const cacheKey = `user-consents-compliant:user-1:${provider.getFingerprint()}`;
        expect(cache.store.get(cacheKey)).toBe('0');
        expect(cache.ttls.get(cacheKey)).toBe(60);
        expect(setSpy).toHaveBeenCalledWith(cacheKey, '0', 'EX', 60, 'NX');
    });

    it('deve retornar true após aceitar os 3 termos obrigatórios vigentes (marketing opcional não bloqueia)', async () => {
        for (const policy of CONSENT_POLICIES.filter((p) => p.required)) {
            await consentsRepository.grantConsent({
                userId: 'user-1',
                type: policy.type,
                version: policy.version,
                ipAddress: '127.0.0.1',
                userAgent: 'Vitest',
            });
        }

        expect(await provider.isCompliant('user-1')).toBe(true);
    });

    it('deve invalidar automaticamente o cache quando uma política obrigatória subir de versão', async () => {
        for (const policy of CONSENT_POLICIES.filter((p) => p.required)) {
            await consentsRepository.grantConsent({
                userId: 'user-1',
                type: policy.type,
                version: policy.version,
                ipAddress: '127.0.0.1',
                userAgent: 'Vitest',
            });
        }

        expect(await provider.isCompliant('user-1')).toBe(true);

        const upgradedCatalog: ConsentPolicyDefinition[] = CONSENT_POLICIES.map((policy) => (policy.type === 'terms_of_service' ? { ...policy, version: '2.0.0' } : policy));
        const providerV2 = new UserConsentsComplianceProvider(consentsRepository, cache, upgradedCatalog);

        expect(await providerV2.isCompliant('user-1')).toBe(false);
    });

    it('FAIL-OPEN: deve consultar o repositório quando o Redis falhar e suportar invalidação manual', async () => {
        await provider.isCompliant('user-1');
        expect(cache.store.size).toBe(1);

        await provider.invalidate('user-1');
        expect(cache.store.size).toBe(0);

        cache.shouldThrowOnGet = true;
        expect(await provider.isCompliant('user-1')).toBe(false);
    });

    it('RESILIÊNCIA: deve retentar 1 vez em falha transitória no invalidate() sem acionar logger.error nem Sentry', async () => {
        await provider.isCompliant('user-1');
        expect(cache.store.size).toBe(1);

        const originalDel = cache.del.bind(cache);
        const delSpy = vi.spyOn(cache, 'del').mockRejectedValueOnce(new Error('Transient Redis blip')).mockImplementationOnce(originalDel);

        await provider.invalidate('user-1');

        expect(delSpy).toHaveBeenCalledTimes(2);
        expect(cache.store.size).toBe(0);
        expect(logger.error).not.toHaveBeenCalled();
        expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('OBSERVABILIDADE: deve logar erro e alertar Sentry com throttle de 60s quando invalidate() falhar mesmo após retentativas', async () => {
        cache.shouldThrowOnDel = true;

        await expect(provider.invalidate('user-1')).resolves.toBeUndefined();
        await expect(provider.invalidate('user-2')).resolves.toBeUndefined();

        expect(logger.error).toHaveBeenCalledTimes(2);
        expect(Sentry.captureException).toHaveBeenCalledTimes(1);
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: {
                    component: 'consents-compliance-cache',
                    operation: 'invalidate-consents-compliance',
                    stage: 'inline',
                    security_cache_failure: 'true',
                },
            }),
        );
    });

    it('markNonCompliant deve sobrescrever cache para "0" com TTL de 3600s sem consultar o repositório', async () => {
        const cacheKey = `user-consents-compliant:user-1:${provider.getFingerprint()}`;
        await provider.isCompliant('user-1');
        cache.store.set(cacheKey, '1');
        cache.ttls.set(cacheKey, 60);
        const spyFind = vi.spyOn(consentsRepository, 'findActiveByUserId');

        await provider.markNonCompliant('user-1');

        expect(cache.store.get(cacheKey)).toBe('0');
        expect(cache.ttls.get(cacheKey)).toBe(3600);
        expect(await provider.isCompliant('user-1')).toBe(false);
        expect(spyFind).not.toHaveBeenCalled();
    });

    it('markNonCompliant deve ser fail-open e agendar reconciliação em falha do Redis', async () => {
        cache.shouldThrowOnSet = true;

        await expect(provider.markNonCompliant('user-1')).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({
                    component: 'consents-compliance-cache',
                    operation: 'mark-consents-non-compliant',
                    stage: 'inline',
                    security_cache_failure: 'true',
                }),
            }),
        );
    });

    it('persistNonCompliantConsentsInCache deve usar markNonCompliant quando disponível e invalidate como fallback', async () => {
        const markNonCompliant = vi.fn().mockResolvedValue(undefined);
        const invalidate = vi.fn().mockResolvedValue(undefined);

        await persistNonCompliantConsentsInCache({ markNonCompliant, invalidate }, 'user-1');
        expect(markNonCompliant).toHaveBeenCalledWith('user-1');
        expect(invalidate).not.toHaveBeenCalled();

        await persistNonCompliantConsentsInCache({ invalidate }, 'user-2');
        expect(invalidate).toHaveBeenCalledWith('user-2');

        await expect(persistNonCompliantConsentsInCache(undefined, 'user-3')).resolves.toBeUndefined();
    });
});
