import { IRedisCache } from '@/modules/authentication/providers/authentication.provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserEmailConfirmationProvider } from '../providers/email-confirmation-cache.provider';
import { makeCreateUser } from './factories/users.factory';
import { InMemoryUsersRepository } from './repositories/in-memory-users.repository';

class InMemoryRedisCache implements IRedisCache {
    public store = new Map<string, string>();
    public shouldThrowOnGet = false;
    public shouldThrowOnSet = false;
    public shouldThrowOnDel = false;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrowOnGet) throw new Error('Redis indisponível (simulado)');
        return this.store.get(key) ?? null;
    }

    async set(key: string, value: string): Promise<'OK' | null> {
        if (this.shouldThrowOnSet) throw new Error('Redis indisponível (simulado)');
        this.store.set(key, value);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis indisponível (simulado)');
        return this.store.delete(key) ? 1 : 0;
    }
}

describe('[UNIT TEST]: UserEmailConfirmationProvider', () => {
    let usersRepository: InMemoryUsersRepository;
    let cache: InMemoryRedisCache;
    let provider: UserEmailConfirmationProvider;

    beforeEach(() => {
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

    it('deve consultar o banco em cache miss e gravar o status no Redis', async () => {
        const confirmedUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const pendingUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));

        expect(await provider.getStatus(confirmedUser.id)).toBe('confirmed');
        expect(cache.store.get(`user-email-confirmed:${confirmedUser.id}`)).toBe('1');

        expect(await provider.getStatus(pendingUser.id)).toBe('unconfirmed');
        expect(cache.store.get(`user-email-confirmed:${pendingUser.id}`)).toBe('0');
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

    it('FAIL-OPEN: deve cair para o banco quando o Redis falha na leitura, escrita ou invalidação', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

        cache.shouldThrowOnGet = true;
        cache.shouldThrowOnSet = true;
        cache.shouldThrowOnDel = true;

        await expect(provider.getStatus(user.id)).resolves.toBe('confirmed');
        await expect(provider.invalidate(user.id)).resolves.toBeUndefined();
    });
});
