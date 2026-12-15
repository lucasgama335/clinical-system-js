import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsRepository } from '@/modules/user-access/repositories/user-permissions.repository';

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
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    del(...keys: string[]): Promise<number>;
    unlink?(...keys: string[]): Promise<number>;
}

export class UserPermissionsProvider implements IUserPermissionsProvider {
    private readonly CACHE_TTL_SECONDS = 300;
    private readonly BATCH_SIZE = 500;
    private readonly runSecurityCacheWrite = createResilientSecurityCacheWriter({
        component: 'user-permissions-cache',
        logPrefix: '[UserPermissions]',
    });

    constructor(
        private readonly userPermissionsRepository: IUserPermissionsRepository,
        private readonly userDepartmentsRepository: IUserDepartmentsRepository,
        private readonly cache: IRedisCache,
    ) {}

    private buildKey(userId: string): string {
        return `user-permissions:${userId}`;
    }

    private async deleteKeysWithRetry(keys: string[], context: Record<string, unknown>): Promise<void> {
        if (keys.length === 0) {
            return;
        }

        await this.runSecurityCacheWrite('invalidate-permissions', context, async () => {
            if (this.cache.unlink) {
                await this.cache.unlink(...keys);
                return;
            }
            if (keys.length === 1) {
                await this.cache.del(keys[0]);
                return;
            }
            await Promise.all(keys.map((key) => this.cache.del(key)));
        });
    }

    async getPermissions(userId: string): Promise<string[]> {
        const cacheKey = this.buildKey(userId);

        // TENTA BUSCAR NO REDIS PRIMEIRO
        try {
            const cached = await this.cache.get(cacheKey);
            if (cached !== null) {
                return JSON.parse(cached) as string[];
            }
        } catch {
            // FAIL-OPEN: Redis fora do ar.
            // Ignoramos a exceção silenciosamente e deixamos o fluxo seguir para o banco.
        }

        // CACHE MISS (Ou Redis indisponível): Busca no Banco de Dados
        const permissions = await this.userPermissionsRepository.getPermissionsCode(userId);

        try {
            await this.cache.set(cacheKey, JSON.stringify(permissions), 'EX', this.CACHE_TTL_SECONDS);
        } catch {
            // FAIL-OPEN: Se o Redis não conseguir gravar, a requisição atual do usuário
            // não deve ser interrompida com um Erro 500. Segue o jogo!
        }

        return permissions;
    }

    async invalidatePermissions(userId: string): Promise<void> {
        await this.deleteKeysWithRetry([this.buildKey(userId)], { userId });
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

        // Se o cliente Redis suporta UNLINK variadic, dispara 1 comando por lote de 500 chaves
        if (this.cache.unlink) {
            for (let i = 0; i < uniqueUserIds.length; i += this.BATCH_SIZE) {
                const batchKeys = uniqueUserIds.slice(i, i + this.BATCH_SIZE).map((userId) => this.buildKey(userId));
                await this.deleteKeysWithRetry(batchKeys, { batchSize: batchKeys.length });
            }
            return;
        }

        for (let i = 0; i < uniqueUserIds.length; i += this.BATCH_SIZE) {
            const batch = uniqueUserIds.slice(i, i + this.BATCH_SIZE);
            await Promise.all(batch.map((userId) => this.invalidatePermissions(userId)));
        }
    }

    async invalidatePermissionsByDepartment(departmentId: string): Promise<void> {
        const userIds = await this.getAffectedUserIdsByDepartment(departmentId);
        await this.invalidatePermissionsForUsers(userIds);
    }

    async invalidatePermissionsByPermission(permissionId: string): Promise<void> {
        const userIds = await this.getAffectedUserIdsByPermission(permissionId);
        await this.invalidatePermissionsForUsers(userIds);
    }
}
