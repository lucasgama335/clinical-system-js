import { logger } from '@/common/utils/logger';
import { InMemoryUserDepartmentsRepository } from '@/modules/departments/tests/repositories/in-memory-user-departments.repository';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { IRedisCache, UserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { InMemoryUserPermissionsRepository } from '@/modules/user-access/tests/repositories/in-memory-user-permissions.repository';
import { User } from '@/modules/users/types/users.types';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    private readonly store = new Map<string, string>();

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

    async del(...keys: string[]): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis indisponível (simulado)');
        let removed = 0;
        for (const key of keys) {
            if (this.store.delete(key)) {
                removed += 1;
            }
        }
        return removed;
    }

    public has(key: string): boolean {
        return this.store.has(key);
    }

    public seed(key: string, value: string): void {
        this.store.set(key, value);
    }
}

class InMemoryRedisCacheWithUnlink extends InMemoryRedisCache {
    public unlinkCalls: string[][] = [];
    public shouldThrowOnUnlink = false;

    async unlink(...keys: string[]): Promise<number> {
        this.unlinkCalls.push(keys);
        if (this.shouldThrowOnUnlink) throw new Error('Redis UNLINK falhou (simulado)');
        return super.del(...keys);
    }
}

function buildUser(overrides: Partial<User> = {}): User {
    return {
        id: 'user-1',
        firstName: 'John',
        lastName: 'Doe',
        phone: null,
        avatarUploadId: null,
        professionalCouncilType: null,
        professionalCouncilState: null,
        professionalCouncilNumber: null,
        professionalRqe: null,
        email: 'john@example.com',
        passwordHash: 'hash',
        isEmailConfirmed: true,
        isSuperUser: false,
        isActive: true,
        totpSecret: null,
        isTwoFactorEnabled: false,
        tokensRevokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastLoginAt: null,
        ...overrides,
    };
}

function buildPermission(overrides: Partial<Permission> = {}): Permission {
    return {
        id: 'perm-1',
        code: 'users:show',
        description: 'Ver usuário',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

describe('[UNIT TEST]: UserPermissionsProvider', () => {
    let userPermissionsRepository: InMemoryUserPermissionsRepository;
    let userDepartmentsRepository: InMemoryUserDepartmentsRepository;
    let cache: InMemoryRedisCache;

    let service: UserPermissionsProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        userPermissionsRepository = new InMemoryUserPermissionsRepository();
        userDepartmentsRepository = new InMemoryUserDepartmentsRepository();
        cache = new InMemoryRedisCache();

        service = new UserPermissionsProvider(userPermissionsRepository, userDepartmentsRepository, cache);
    });

    describe('[method]: #getPermissions', () => {
        it('deve retornar do cache (cache hit) sem consultar o repositório', async () => {
            cache.seed('user-permissions:user-1', JSON.stringify(['users:show']));
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:show']);
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('deve consultar o repositório e gravar no cache quando houver cache miss', async () => {
            userPermissionsRepository.users.push(buildUser({ id: 'user-1' }));
            userPermissionsRepository.permissions.push(buildPermission({ id: 'perm-1', code: 'users:show' }));
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:show']);
            expect(cache.has('user-permissions:user-1')).toBe(true);
        });

        it('deve cair para o repositório (fail-open) quando o Redis falha na leitura', async () => {
            userPermissionsRepository.users.push(buildUser({ id: 'user-1' }));
            userPermissionsRepository.permissions.push(buildPermission({ id: 'perm-1', code: 'users:show' }));
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);
            cache.shouldThrowOnGet = true;

            await expect(service.getPermissions('user-1')).resolves.toEqual(['users:show']);
        });

        it('não deve lançar erro (fail-open) quando o Redis falha ao gravar no cache', async () => {
            userPermissionsRepository.users.push(buildUser({ id: 'user-1' }));
            userPermissionsRepository.permissions.push(buildPermission({ id: 'perm-1', code: 'users:show' }));
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);
            cache.shouldThrowOnSet = true;

            await expect(service.getPermissions('user-1')).resolves.toEqual(['users:show']);
        });
    });

    describe('[method]: #invalidatePermissions', () => {
        it('deve apagar a chave do usuário, forçando um cache miss na próxima consulta', async () => {
            cache.seed('user-permissions:user-1', JSON.stringify(['users:show']));

            await service.invalidatePermissions('user-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
        });

        it('RESILIÊNCIA: deve retentar 1 vez em falha transitória do Redis sem acionar logger.error nem Sentry', async () => {
            cache.seed('user-permissions:user-1', JSON.stringify(['users:show']));
            const originalDel = cache.del.bind(cache);
            const delSpy = vi.spyOn(cache, 'del').mockRejectedValueOnce(new Error('Transient Redis error')).mockImplementationOnce(originalDel);

            await service.invalidatePermissions('user-1');

            expect(delSpy).toHaveBeenCalledTimes(2);
            expect(cache.has('user-permissions:user-1')).toBe(false);
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });

        it('OBSERVABILIDADE: não deve lançar erro (fail-open), mas deve logar erro e alertar Sentry com throttle quando a invalidação falhar após retentativa', async () => {
            cache.shouldThrowOnDel = true;

            await expect(service.invalidatePermissions('user-1')).resolves.toBeUndefined();
            await expect(service.invalidatePermissions('user-2')).resolves.toBeUndefined();

            expect(logger.error).toHaveBeenCalledTimes(2);
            expect(Sentry.captureException).toHaveBeenCalledTimes(1);
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({
                    tags: { component: 'user-permissions-cache', operation: 'invalidate-permissions' },
                }),
            );
        });
    });

    describe('[method]: #invalidatePermissionsByDepartment', () => {
        it('deve invalidar o cache de todos os usuários vinculados ao departamento', async () => {
            userDepartmentsRepository.userDepartmentsMap.set('user-1', ['dep-1']);
            userDepartmentsRepository.userDepartmentsMap.set('user-2', ['dep-1']);
            cache.seed('user-permissions:user-1', JSON.stringify(['x']));
            cache.seed('user-permissions:user-2', JSON.stringify(['x']));

            await service.invalidatePermissionsByDepartment('dep-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
            expect(cache.has('user-permissions:user-2')).toBe(false);
        });

        it('não deve invalidar o cache de usuários de outros departamentos', async () => {
            userDepartmentsRepository.userDepartmentsMap.set('user-1', ['dep-1']);
            userDepartmentsRepository.userDepartmentsMap.set('user-2', ['dep-2']);
            cache.seed('user-permissions:user-1', JSON.stringify(['x']));
            cache.seed('user-permissions:user-2', JSON.stringify(['x']));

            await service.invalidatePermissionsByDepartment('dep-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
            expect(cache.has('user-permissions:user-2')).toBe(true); // preservado
        });

        it('não deve lançar erro quando o departamento não tem nenhum usuário vinculado', async () => {
            await expect(service.invalidatePermissionsByDepartment('dep-vazio')).resolves.toBeUndefined();
        });

        it('🔒 deve invalidar TODOS os usuários mesmo quando excedem um único lote de batching (> 500)', async () => {
            const TOTAL_USERS = 501; // cruza o BATCH_SIZE (500) por uma unidade
            for (let i = 0; i < TOTAL_USERS; i++) {
                const userId = `user-${i}`;
                userDepartmentsRepository.userDepartmentsMap.set(userId, ['dep-1']);
                cache.seed(`user-permissions:${userId}`, JSON.stringify(['x']));
            }

            await service.invalidatePermissionsByDepartment('dep-1');

            expect(cache.has('user-permissions:user-0')).toBe(false); // primeiro lote
            expect(cache.has('user-permissions:user-499')).toBe(false); // fim do primeiro lote
            expect(cache.has('user-permissions:user-500')).toBe(false); // início do segundo lote
        });

        it('PERFORMANCE (UNLINK variadic): deve usar 1 chamada unlink por lote de 500 chaves, deduplicar IDs e retentar em falha transitória', async () => {
            const unlinkCache = new InMemoryRedisCacheWithUnlink();
            const serviceWithUnlink = new UserPermissionsProvider(userPermissionsRepository, userDepartmentsRepository, unlinkCache);

            const userIds: string[] = [];
            for (let i = 0; i < 501; i++) {
                const userId = `user-${i}`;
                userIds.push(userId);
                unlinkCache.seed(`user-permissions:${userId}`, JSON.stringify(['x']));
            }
            // Duplicatas devem ser removidas antes de montar os lotes
            userIds.push('user-0', 'user-1');

            const originalUnlink = unlinkCache.unlink.bind(unlinkCache);
            vi.spyOn(unlinkCache, 'unlink').mockRejectedValueOnce(new Error('Transient Redis UNLINK blip')).mockImplementation(originalUnlink);

            await serviceWithUnlink.invalidatePermissionsForUsers(userIds);

            // 1º lote falhou e foi retentado (2 chamadas com 500 chaves) + 2º lote (1 chamada com 1 chave)
            expect(unlinkCache.unlinkCalls).toHaveLength(2);
            expect(unlinkCache.unlinkCalls[0]).toHaveLength(500);
            expect(unlinkCache.unlinkCalls[1]).toEqual(['user-permissions:user-500']);
            expect(unlinkCache.has('user-permissions:user-0')).toBe(false);
            expect(unlinkCache.has('user-permissions:user-500')).toBe(false);
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #invalidatePermissionsByPermission', () => {
        it('deve invalidar o cache de um usuário que tem a permissão concedida diretamente', async () => {
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);
            cache.seed('user-permissions:user-1', JSON.stringify(['x']));

            await service.invalidatePermissionsByPermission('perm-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
        });

        it('deve invalidar o cache de todos os usuários que herdam a permissão via departamento', async () => {
            userPermissionsRepository.departmentPermissionsMap.set('dep-1', ['perm-1']);
            userPermissionsRepository.userDepartmentsMap.set('user-1', ['dep-1']);
            userPermissionsRepository.userDepartmentsMap.set('user-2', ['dep-1']);
            cache.seed('user-permissions:user-1', JSON.stringify(['x']));
            cache.seed('user-permissions:user-2', JSON.stringify(['x']));

            await service.invalidatePermissionsByPermission('perm-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
            expect(cache.has('user-permissions:user-2')).toBe(false);
        });

        it('deve invalidar apenas uma vez quando o usuário tem a mesma permissão direta E herdada (sem duplicar a chamada)', async () => {
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);
            userPermissionsRepository.departmentPermissionsMap.set('dep-1', ['perm-1']);
            userPermissionsRepository.userDepartmentsMap.set('user-1', ['dep-1']);
            const spyInvalidate = vi.spyOn(service, 'invalidatePermissions');

            await service.invalidatePermissionsByPermission('perm-1');

            expect(spyInvalidate).toHaveBeenCalledTimes(1);
            expect(spyInvalidate).toHaveBeenCalledWith('user-1');
        });

        it('não deve invalidar o cache de usuários que não têm relação nenhuma com a permissão', async () => {
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);
            userPermissionsRepository.userPermissionsMap.set('user-2', ['perm-outra']);
            cache.seed('user-permissions:user-1', JSON.stringify(['x']));
            cache.seed('user-permissions:user-2', JSON.stringify(['x']));

            await service.invalidatePermissionsByPermission('perm-1');

            expect(cache.has('user-permissions:user-1')).toBe(false);
            expect(cache.has('user-permissions:user-2')).toBe(true); // preservado
        });

        it('não deve lançar erro quando nenhum usuário possui a permissão (direta ou herdada)', async () => {
            const spyInvalidate = vi.spyOn(service, 'invalidatePermissions');

            await expect(service.invalidatePermissionsByPermission('perm-sem-uso')).resolves.toBeUndefined();
            expect(spyInvalidate).not.toHaveBeenCalled();
        });
    });
});
