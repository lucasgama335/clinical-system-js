import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsRepository } from '@/modules/user-access/repositories/user-permissions.repository';
import { randomUUID } from 'node:crypto';

export interface IUserPermissionsProvider {
    getPermissions(userId: string): Promise<string[]>;
    invalidatePermissions(userId: string): Promise<void>;
    invalidatePermissionsForUsers(userIds: string[]): Promise<void>;
    getAffectedUserIdsByDepartment(departmentId: string): Promise<string[]>;
    getAffectedUserIdsByPermission(permissionId: string): Promise<string[]>;
    invalidatePermissionsByDepartment(departmentId: string): Promise<void>;
    invalidatePermissionsByPermission(permissionId: string): Promise<void>;
}

export interface IRedisCache {
    get(key: string): Promise<string | null>;
    mget?(...keys: string[]): Promise<(string | null)[]>;
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
    del(...keys: string[]): Promise<number>;
    unlink?(...keys: string[]): Promise<number>;
}

const GLOBAL_VERSION_KEY = 'rbac:permissions-version';
const USER_VERSION_KEY_PREFIX = 'user-permissions-version:';
const CACHE_TTL_SECONDS = 60;
const VERSION_KEY_TTL_SECONDS = 86_400;

export class UserPermissionsProvider implements IUserPermissionsProvider {
    private readonly runSecurityCacheWrite = createResilientSecurityCacheWriter({
        component: 'user-permissions-cache',
        logPrefix: '[UserPermissions]',
    });

    constructor(
        private readonly userPermissionsRepository: IUserPermissionsRepository,
        private readonly userDepartmentsRepository: IUserDepartmentsRepository,
        private readonly cache: IRedisCache,
    ) {}

    private buildUserVersionKey(userId: string): string {
        return `${USER_VERSION_KEY_PREFIX}${userId}`;
    }

    private buildDataKey(userId: string, globalVersion: string, userVersion: string): string {
        return `user-permissions:${userId}:${globalVersion}:${userVersion}`;
    }

    private async readVersions(userId: string): Promise<{ globalVersion: string; userVersion: string } | null> {
        if (this.runSecurityCacheWrite.hasPending('rbac-perm-ver:global') || this.runSecurityCacheWrite.hasPending(`user-perm-ver:${userId}`)) {
            return null;
        }
        const userVersionKey = this.buildUserVersionKey(userId);
        try {
            const values = this.cache.mget
                ? await this.cache.mget(GLOBAL_VERSION_KEY, userVersionKey)
                : await Promise.all([this.cache.get(GLOBAL_VERSION_KEY), this.cache.get(userVersionKey)]);
            return {
                globalVersion: values[0] ?? '0',
                userVersion: values[1] ?? '0',
            };
        } catch {
            return null;
        }
    }

    private async bumpGlobalVersion(context: Record<string, unknown>): Promise<void> {
        const nextVersion = randomUUID();
        await this.runSecurityCacheWrite(
            'invalidate-permissions-global',
            context,
            async () => {
                await this.cache.set(GLOBAL_VERSION_KEY, nextVersion, 'EX', VERSION_KEY_TTL_SECONDS);
            },
            { queueKey: 'rbac-perm-ver:global' },
        );
    }

    async getPermissions(userId: string): Promise<string[]> {
        const versions = await this.readVersions(userId);
        const cacheKey = versions ? this.buildDataKey(userId, versions.globalVersion, versions.userVersion) : null;

        // TENTA BUSCAR NO REDIS PRIMEIRO
        if (cacheKey) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached !== null) {
                    return JSON.parse(cached) as string[];
                }
            } catch {
                // FAIL-OPEN: Redis fora do ar.
                // Ignoramos a exceção silenciosamente e deixamos o fluxo seguir para o banco.
            }
        }

        // CACHE MISS (Ou Redis indisponível): Busca no Banco de Dados
        const permissions = await this.userPermissionsRepository.getPermissionsCode(userId);

        if (cacheKey) {
            try {
                await this.cache.set(cacheKey, JSON.stringify(permissions), 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // FAIL-OPEN: Se o Redis não conseguir gravar, a requisição atual do usuário
                // não deve ser interrompida com um Erro 500. Segue o jogo!
            }
        }

        return permissions;
    }

    async invalidatePermissions(userId: string): Promise<void> {
        const nextVersion = randomUUID();
        await this.runSecurityCacheWrite(
            'invalidate-permissions',
            { userId },
            async () => {
                await this.cache.set(this.buildUserVersionKey(userId), nextVersion, 'EX', VERSION_KEY_TTL_SECONDS);
            },
            { queueKey: `user-perm-ver:${userId}` },
        );
    }

    async getAffectedUserIdsByDepartment(departmentId: string): Promise<string[]> {
        return this.userDepartmentsRepository.getDepartmentUsers(departmentId);
    }

    async getAffectedUserIdsByPermission(permissionId: string): Promise<string[]> {
        return this.userPermissionsRepository.getUserIdsByPermissionId(permissionId);
    }

    async invalidatePermissionsForUsers(userIds: string[]): Promise<void> {
        const uniqueUserIds = [...new Set(userIds)];
        if (uniqueUserIds.length === 0) {
            return;
        }
        if (uniqueUserIds.length === 1) {
            await this.invalidatePermissions(uniqueUserIds[0]);
            return;
        }
        await this.bumpGlobalVersion({ affectedUsersCount: uniqueUserIds.length });
    }

    async invalidatePermissionsByDepartment(departmentId: string): Promise<void> {
        await this.bumpGlobalVersion({ departmentId });
    }

    async invalidatePermissionsByPermission(permissionId: string): Promise<void> {
        await this.bumpGlobalVersion({ permissionId });
    }
}
