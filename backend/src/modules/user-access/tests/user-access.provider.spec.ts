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

const GLOBAL_VERSION_KEY = 'rbac:permissions-version';
const userVersionKey = (userId: string) => `user-permissions-version:${userId}`;
const dataKey = (userId: string, globalVersion = '0', userVersion = '0') => `user-permissions:${userId}:${globalVersion}:${userVersion}`;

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

    async del(...keys: string[]): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis indisponível (simulado)');
        let removed = 0;
        for (const key of keys) {
            this.ttls.delete(key);
            if (this.store.delete(key)) {
                removed += 1;
            }
        }
        return removed;
    }

    public has(key: string): boolean {
        return this.store.has(key);
    }

    public getTtl(key: string): number | undefined {
        return this.ttls.get(key);
    }

    public seed(key: string, value: string, ttlSeconds?: number): void {
        this.store.set(key, value);
        if (ttlSeconds !== undefined) this.ttls.set(key, ttlSeconds);
    }
}

function buildUser(overrides: Partial<User> = {}): User {
    return {
        id: 'user-1',
        firstName: 'John',
        lastName: 'Doe',
        phone: null,
        birthDate: null,
        avatarUploadId: null,
        professionalCouncilDocumentUploadId: null,
        professionalCouncilType: null,
        professionalCouncilState: null,
        professionalCouncilNumber: null,
        professionalRqe: null,
        email: 'john@example.com',
        passwordHash: 'hash',
        isEmailConfirmed: true,
        isSuperUser: false,
        isActive: true,
        defaultDashboard: 'professional',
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

    const seedUserWithPermission = (userId: string, permission: Permission) => {
        if (!userPermissionsRepository.users.some((user) => user.id === userId)) {
            userPermissionsRepository.users.push(buildUser({ id: userId }));
        }
        if (!userPermissionsRepository.permissions.some((item) => item.id === permission.id)) {
            userPermissionsRepository.permissions.push(permission);
        }
        userPermissionsRepository.userPermissionsMap.set(userId, [permission.id]);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        userPermissionsRepository = new InMemoryUserPermissionsRepository();
        userDepartmentsRepository = new InMemoryUserDepartmentsRepository();
        cache = new InMemoryRedisCache();

        service = new UserPermissionsProvider(userPermissionsRepository, userDepartmentsRepository, cache);
    });

    describe('[method]: #getPermissions', () => {
        it('deve retornar do cache (cache hit) sem consultar o repositório quando a versão atual bate', async () => {
            cache.seed(dataKey('user-1'), JSON.stringify(['users:show']));
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:show']);
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('deve compor a chave de cache com versão global e versão do usuário', async () => {
            cache.seed(GLOBAL_VERSION_KEY, 'global-v1');
            cache.seed(userVersionKey('user-1'), 'user-v2');
            cache.seed(dataKey('user-1', 'global-v1', 'user-v2'), JSON.stringify(['users:show']));
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:show']);
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('deve consultar o repositório e gravar no cache com TTL de 60s e NX quando houver cache miss', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            const setSpy = vi.spyOn(cache, 'set');

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:show']);
            expect(cache.store.get(dataKey('user-1'))).toBe(JSON.stringify(['users:show']));
            expect(cache.getTtl(dataKey('user-1'))).toBe(60);
            expect(setSpy).toHaveBeenCalledWith(dataKey('user-1'), JSON.stringify(['users:show']), 'EX', 60, 'NX');
        });

        it('CONCORRÊNCIA: escrita NX não sobrescreve valor mais novo já cacheado por outra requisição', async () => {
            const setSpy = vi.spyOn(cache, 'set');
            vi.spyOn(userPermissionsRepository, 'getPermissionsCode').mockImplementationOnce(async () => {
                cache.seed(dataKey('user-1'), JSON.stringify(['users:newer']));
                return ['users:stale'];
            });

            const result = await service.getPermissions('user-1');

            expect(result).toEqual(['users:stale']);
            expect(cache.store.get(dataKey('user-1'))).toBe(JSON.stringify(['users:newer']));
            expect(setSpy).toHaveBeenCalledWith(dataKey('user-1'), JSON.stringify(['users:stale']), 'EX', 60, 'NX');
        });

        it('deve cair para o repositório (fail-open) quando o Redis falha na leitura sem tentar gravar cache', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            cache.shouldThrowOnGet = true;
            const setSpy = vi.spyOn(cache, 'set');

            await expect(service.getPermissions('user-1')).resolves.toEqual(['users:show']);
            expect(setSpy).not.toHaveBeenCalled();
        });

        it('não deve lançar erro (fail-open) quando o Redis falha ao gravar no cache', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            cache.shouldThrowOnSet = true;

            await expect(service.getPermissions('user-1')).resolves.toEqual(['users:show']);
        });
    });

    describe('[method]: #invalidatePermissions', () => {
        it('deve incrementar a versão do usuário (TTL de 24h), forçando cache miss na próxima consulta sem afetar outros usuários', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            seedUserWithPermission('user-2', buildPermission({ id: 'perm-1', code: 'users:show' }));
            await service.getPermissions('user-1');
            await service.getPermissions('user-2');
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');
            spyRepo.mockClear();

            await service.invalidatePermissions('user-1');

            expect(cache.has(userVersionKey('user-1'))).toBe(true);
            expect(cache.store.get(userVersionKey('user-1'))).not.toBe('0');
            expect(cache.getTtl(userVersionKey('user-1'))).toBe(86_400);

            await expect(service.getPermissions('user-1')).resolves.toEqual(['users:show']);
            expect(spyRepo).toHaveBeenCalledTimes(1);
            await expect(service.getPermissions('user-2')).resolves.toEqual(['users:show']);
            expect(spyRepo).toHaveBeenCalledTimes(1);
        });

        it('RESILIÊNCIA: deve retentar em falha transitória do Redis sem acionar logger.error nem Sentry', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            await service.getPermissions('user-1');
            const originalSet = cache.set.bind(cache);
            const setSpy = vi.spyOn(cache, 'set').mockRejectedValueOnce(new Error('Transient Redis error')).mockImplementation(originalSet);

            await service.invalidatePermissions('user-1');

            expect(setSpy).toHaveBeenCalledTimes(2);
            expect(cache.has(userVersionKey('user-1'))).toBe(true);
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });

        it('OBSERVABILIDADE: não deve lançar erro (fail-open), mas deve logar erro e alertar Sentry com throttle quando a invalidação falhar após retentativas', async () => {
            cache.shouldThrowOnSet = true;

            await expect(service.invalidatePermissions('user-1')).resolves.toBeUndefined();
            await expect(service.invalidatePermissions('user-2')).resolves.toBeUndefined();

            expect(logger.error).toHaveBeenCalledTimes(2);
            expect(Sentry.captureException).toHaveBeenCalledTimes(1);
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({
                    tags: {
                        component: 'user-permissions-cache',
                        operation: 'invalidate-permissions',
                        stage: 'inline',
                        security_cache_failure: 'true',
                    },
                }),
            );
            cache.shouldThrowOnSet = false;
        });
    });

    describe('[method]: #invalidatePermissionsForUsers', () => {
        it('não deve acessar o cache quando a lista estiver vazia', async () => {
            const setSpy = vi.spyOn(cache, 'set');
            const delSpy = vi.spyOn(cache, 'del');

            await expect(service.invalidatePermissionsForUsers([])).resolves.toBeUndefined();
            expect(setSpy).not.toHaveBeenCalled();
            expect(delSpy).not.toHaveBeenCalled();
        });

        it('deve invalidar diretamente a versão do usuário quando houver apenas 1 ID único (deduplicado)', async () => {
            const spyInvalidate = vi.spyOn(service, 'invalidatePermissions');

            await service.invalidatePermissionsForUsers(['user-1', 'user-1']);

            expect(spyInvalidate).toHaveBeenCalledTimes(1);
            expect(spyInvalidate).toHaveBeenCalledWith('user-1');
            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(false);
        });

        it('deve bumpar a versão global (1 única escrita) quando houver múltiplos usuários', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            seedUserWithPermission('user-2', buildPermission({ id: 'perm-1', code: 'users:show' }));
            await service.getPermissions('user-1');
            await service.getPermissions('user-2');
            const setSpy = vi.spyOn(cache, 'set');
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');
            spyRepo.mockClear();

            await service.invalidatePermissionsForUsers(['user-1', 'user-2', 'user-1']);

            expect(setSpy).toHaveBeenCalledTimes(1);
            expect(setSpy).toHaveBeenCalledWith(GLOBAL_VERSION_KEY, expect.any(String), 'EX', 86_400);
            expect(cache.getTtl(GLOBAL_VERSION_KEY)).toBe(86_400);
            await service.getPermissions('user-1');
            await service.getPermissions('user-2');
            expect(spyRepo).toHaveBeenCalledTimes(2);
        });

        it('RESILIÊNCIA: deve retentar em falha transitória do Redis ao bumpar versão global', async () => {
            const originalSet = cache.set.bind(cache);
            const setSpy = vi.spyOn(cache, 'set').mockRejectedValueOnce(new Error('Redis blip')).mockImplementation(originalSet);

            await service.invalidatePermissionsForUsers(['user-1', 'user-2']);

            expect(setSpy).toHaveBeenCalledTimes(2);
            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(true);
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });

        it('OBSERVABILIDADE: deve logar erro e alertar Sentry quando o bump global falhar após retentativas', async () => {
            cache.shouldThrowOnSet = true;

            await expect(service.invalidatePermissionsForUsers(['user-1', 'user-2'])).resolves.toBeUndefined();

            expect(logger.error).toHaveBeenCalledTimes(1);
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({
                    tags: {
                        component: 'user-permissions-cache',
                        operation: 'invalidate-permissions-global',
                        stage: 'inline',
                        security_cache_failure: 'true',
                    },
                    extra: expect.objectContaining({ affectedUsersCount: 2 }),
                }),
            );
            cache.shouldThrowOnSet = false;
        });
    });

    describe('[method]: #invalidatePermissionsByDepartment', () => {
        it('deve invalidar via bump de versão global, forçando cache miss mesmo para usuários de outros departamentos', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            seedUserWithPermission('user-2', buildPermission({ id: 'perm-1', code: 'users:show' }));
            await service.getPermissions('user-1');
            await service.getPermissions('user-2');
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');
            spyRepo.mockClear();

            await service.invalidatePermissionsByDepartment('dep-1');

            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(true);
            expect(cache.getTtl(GLOBAL_VERSION_KEY)).toBe(86_400);
            await service.getPermissions('user-1');
            await service.getPermissions('user-2');
            expect(spyRepo).toHaveBeenCalledTimes(2);
        });

        it('não deve lançar erro e deve bumpar a versão mesmo quando o departamento não tem usuários vinculados', async () => {
            await expect(service.invalidatePermissionsByDepartment('dep-vazio')).resolves.toBeUndefined();
            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(true);
        });

        it('deve invalidar TODOS os usuários com 1 única escrita mesmo quando excedem 500 usuários', async () => {
            for (let i = 0; i < 501; i += 1) {
                cache.seed(dataKey(`user-${i}`), JSON.stringify(['x']));
            }
            const setSpy = vi.spyOn(cache, 'set');

            await service.invalidatePermissionsByDepartment('dep-1');

            expect(setSpy).toHaveBeenCalledTimes(1);
            expect(setSpy).toHaveBeenCalledWith(GLOBAL_VERSION_KEY, expect.any(String), 'EX', 86_400);
            expect(cache.has(userVersionKey('user-0'))).toBe(false);
        });

        it('deve delegar a listagem de usuários do departamento ao repositório', async () => {
            userDepartmentsRepository.userDepartmentsMap.set('user-1', ['dep-1']);

            await expect(service.getAffectedUserIdsByDepartment('dep-1')).resolves.toEqual(['user-1']);
        });
    });

    describe('[method]: #invalidatePermissionsByPermission', () => {
        it('deve invalidar via bump de versão global para usuários com permissão direta', async () => {
            seedUserWithPermission('user-1', buildPermission({ id: 'perm-1', code: 'users:show' }));
            await service.getPermissions('user-1');
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode');
            spyRepo.mockClear();

            await service.invalidatePermissionsByPermission('perm-1');

            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(true);
            await service.getPermissions('user-1');
            expect(spyRepo).toHaveBeenCalledTimes(1);
        });

        it('deve invalidar via bump de versão global usuários que herdam a permissão por departamento', async () => {
            userPermissionsRepository.departmentPermissionsMap.set('dep-1', ['perm-1']);
            userPermissionsRepository.userDepartmentsMap.set('user-1', ['dep-1']);
            userPermissionsRepository.users.push(buildUser({ id: 'user-1' }));
            userPermissionsRepository.permissions.push(buildPermission({ id: 'perm-1', code: 'users:show' }));
            cache.seed(dataKey('user-1'), JSON.stringify(['users:show']));
            const spyRepo = vi.spyOn(userPermissionsRepository, 'getPermissionsCode').mockResolvedValue(['users:show']);

            await service.invalidatePermissionsByPermission('perm-1');

            await service.getPermissions('user-1');
            expect(spyRepo).toHaveBeenCalledTimes(1);
        });

        it('não deve lançar erro quando nenhum usuário possui a permissão', async () => {
            await expect(service.invalidatePermissionsByPermission('perm-sem-uso')).resolves.toBeUndefined();
            expect(cache.has(GLOBAL_VERSION_KEY)).toBe(true);
        });

        it('deve delegar a listagem de usuários afetados pela permissão ao repositório', async () => {
            userPermissionsRepository.users.push(buildUser({ id: 'user-1' }));
            userPermissionsRepository.permissions.push(buildPermission({ id: 'perm-1' }));
            userPermissionsRepository.userPermissionsMap.set('user-1', ['perm-1']);

            await expect(service.getAffectedUserIdsByPermission('perm-1')).resolves.toEqual(['user-1']);
        });
    });
});
