import { logger } from '@/common/utils/logger';
import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserEmailConfirmationProvider, persistEmailUnconfirmedInCache } from '../providers/email-confirmation-cache.provider';
import { makeCreateUser } from './factories/users.factory';
import { InMemoryUsersRepository } from './repositories/in-memory-users.repository';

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

class InMemoryRedisCache implements IRedisCache {
    public store = new Map<string, string>();
    public ttls = new Map<string, number>();
    public shouldThrowOnGet = false;
    public shouldThrowOnSet = false;
    public shouldThrowOnDel = false;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrowOnGet) throw new Error('Redis indisponível (simulado)');
        return this.store.get(key) ?? null;
    }

    async set(key: string, value: string, _mode?: 'EX', seconds?: number, nx?: 'NX'): Promise<'OK' | null> {
        if (this.shouldThrowOnSet) throw new Error('Redis indisponível (simulado)');
        if (nx === 'NX' && this.store.has(key)) return null;
        this.store.set(key, value);
        if (seconds !== undefined) this.ttls.set(key, seconds);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis indisponível (simulado)');
        this.ttls.delete(key);
        return this.store.delete(key) ? 1 : 0;
    }
}

describe('[UNIT TEST]: UserEmailConfirmationProvider', () => {
    let usersRepository: InMemoryUsersRepository;
    let cache: InMemoryRedisCache;
    let provider: UserEmailConfirmationProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        usersRepository = new InMemoryUsersRepository();
        cache = new InMemoryRedisCache();
        provider = new UserEmailConfirmationProvider(usersRepository, cache);
    });

    it('deve retornar confirmed/unconfirmed direto do cache (cache hit) sem consultar o repositório', async () => {
        cache.store.set('user-email-confirmed:u-confirmed', '1');
        cache.store.set('user-email-confirmed:u-pending', '0');
        const spyFindById = vi.spyOn(usersRepository, 'findById');

        expect(await provider.getStatus('u-confirmed')).toBe('confirmed');
        expect(await provider.getStatus('u-pending')).toBe('unconfirmed');
        expect(spyFindById).not.toHaveBeenCalled();
    });

    it('deve consultar o banco em cache miss e gravar o status no Redis com TTL de 60s e NX', async () => {
        const confirmedUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const pendingUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));
        const setSpy = vi.spyOn(cache, 'set');

        expect(await provider.getStatus(confirmedUser.id)).toBe('confirmed');
        expect(cache.store.get(`user-email-confirmed:${confirmedUser.id}`)).toBe('1');
        expect(cache.ttls.get(`user-email-confirmed:${confirmedUser.id}`)).toBe(60);
        expect(setSpy).toHaveBeenCalledWith(`user-email-confirmed:${confirmedUser.id}`, '1', 'EX', 60, 'NX');

        expect(await provider.getStatus(pendingUser.id)).toBe('unconfirmed');
        expect(cache.store.get(`user-email-confirmed:${pendingUser.id}`)).toBe('0');
        expect(setSpy).toHaveBeenCalledWith(`user-email-confirmed:${pendingUser.id}`, '0', 'EX', 60, 'NX');
    });

    it('deve retornar not_found sem gravar chave no cache quando o usuário não existe', async () => {
        expect(await provider.getStatus('usuario-inexistente')).toBe('not_found');
        expect(cache.store.has('user-email-confirmed:usuario-inexistente')).toBe(false);
    });

    it('deve remover a chave do Redis em invalidate()', async () => {
        cache.store.set('user-email-confirmed:user-1', '0');

        await provider.invalidate('user-1');

        expect(cache.store.has('user-email-confirmed:user-1')).toBe(false);
    });

    it('RESILIÊNCIA: deve retentar 1 vez em falha transitória no invalidate() sem acionar logger.error nem Sentry', async () => {
        cache.store.set('user-email-confirmed:user-1', '0');
        const originalDel = cache.del.bind(cache);
        const delSpy = vi.spyOn(cache, 'del').mockRejectedValueOnce(new Error('Transient Redis blip')).mockImplementationOnce(originalDel);

        await provider.invalidate('user-1');

        expect(delSpy).toHaveBeenCalledTimes(2);
        expect(cache.store.has('user-email-confirmed:user-1')).toBe(false);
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
                    component: 'email-confirmation-cache',
                    operation: 'invalidate-email-confirmed',
                    stage: 'inline',
                    security_cache_failure: 'true',
                },
            }),
        );
    });

    it('FAIL-OPEN: deve cair para o banco quando o Redis falha na leitura, escrita ou invalidação', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

        cache.shouldThrowOnGet = true;
        cache.shouldThrowOnSet = true;
        cache.shouldThrowOnDel = true;

        await expect(provider.getStatus(user.id)).resolves.toBe('confirmed');
        await expect(provider.invalidate(user.id)).resolves.toBeUndefined();
    });

    it('markUnconfirmed deve sobrescrever cache para "0" com TTL de 3600s sem consultar o repositório', async () => {
        cache.store.set('user-email-confirmed:user-1', '1');
        cache.ttls.set('user-email-confirmed:user-1', 60);
        const spyFindById = vi.spyOn(usersRepository, 'findById');

        await provider.markUnconfirmed('user-1');

        expect(cache.store.get('user-email-confirmed:user-1')).toBe('0');
        expect(cache.ttls.get('user-email-confirmed:user-1')).toBe(3600);
        expect(await provider.getStatus('user-1')).toBe('unconfirmed');
        expect(spyFindById).not.toHaveBeenCalled();
    });

    it('markUnconfirmed deve ser fail-open e agendar reconciliação em falha do Redis', async () => {
        cache.shouldThrowOnSet = true;

        await expect(provider.markUnconfirmed('user-1')).resolves.toBeUndefined();
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({
                    component: 'email-confirmation-cache',
                    operation: 'mark-email-unconfirmed',
                    stage: 'inline',
                    security_cache_failure: 'true',
                }),
            }),
        );
    });

    it('persistEmailUnconfirmedInCache deve usar markUnconfirmed quando disponível e invalidate como fallback', async () => {
        const markUnconfirmed = vi.fn().mockResolvedValue(undefined);
        const invalidate = vi.fn().mockResolvedValue(undefined);

        await persistEmailUnconfirmedInCache({ markUnconfirmed, invalidate }, 'user-1');
        expect(markUnconfirmed).toHaveBeenCalledWith('user-1');
        expect(invalidate).not.toHaveBeenCalled();

        await persistEmailUnconfirmedInCache({ invalidate }, 'user-2');
        expect(invalidate).toHaveBeenCalledWith('user-2');

        await expect(persistEmailUnconfirmedInCache(undefined, 'user-3')).resolves.toBeUndefined();
    });
});
