import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_POLICIES, ConsentPolicyDefinition } from '../policies/consent-policies.catalog';
import { UserConsentsComplianceProvider } from '../providers/consents-compliance-cache.provider';
import { InMemoryConsentsRepository } from './repositories/in-memory-consents.repository';

class InMemoryCache implements IRedisCache {
    public store = new Map<string, string>();
    public shouldThrowOnGet = false;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrowOnGet) throw new Error('Redis offline');
        return this.store.get(key) ?? null;
    }

    async set(key: string, value: string): Promise<'OK'> {
        this.store.set(key, value);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        return this.store.delete(key) ? 1 : 0;
    }
}

describe('[UNIT TEST]: UserConsentsComplianceProvider', () => {
    let consentsRepository: InMemoryConsentsRepository;
    let cache: InMemoryCache;
    let provider: UserConsentsComplianceProvider;

    beforeEach(() => {
        consentsRepository = new InMemoryConsentsRepository();
        cache = new InMemoryCache();
        provider = new UserConsentsComplianceProvider(consentsRepository, cache);
    });

    it('deve retornar false quando faltarem consentimentos obrigatórios e gravar "0" no cache', async () => {
        const spyFind = vi.spyOn(consentsRepository, 'findActiveByUserId');

        expect(await provider.isCompliant('user-1')).toBe(false);
        expect(await provider.isCompliant('user-1')).toBe(false);
        expect(spyFind).toHaveBeenCalledTimes(1);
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
});
