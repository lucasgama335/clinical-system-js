import { DatabaseType, TransactionClient } from '@/database';
import { departmentPermissions, permissions, userDeniedPermissions, userDepartments, userPermissions, users } from '@/database/schema';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { UserWith } from '@/modules/users/types/users.types';
import { and, eq, getTableColumns, inArray } from 'drizzle-orm';
import { union } from 'drizzle-orm/pg-core';

export interface IUserPermissionsRepository {
    checkPermissionsExist(ids: string[]): Promise<boolean>;
    getPermissionCodesByIds(ids: string[]): Promise<string[]>;
    getPermissionsByUserId(userId: string, tx?: TransactionClient): Promise<Permission[]>;
    getDirectPermissionsByUserId(userId: string): Promise<Permission[]>;
    getDepartmentPermissionsByUserId(userId: string): Promise<Permission[]>;
    getPermissionsCode(userId: string): Promise<string[]>;
    getUserIdsByPermissionId(permissionId: string): Promise<string[]>;
    setPermissions(userId: string, permissions: string[], grantedById?: string, db?: TransactionClient): Promise<UserWith<'permissions'> | null>;
    addPermission(userId: string, permissionId: string, grantedById?: string, db?: TransactionClient): Promise<boolean>;
    removePermission(userId: string, permissionId: string, db?: TransactionClient): Promise<boolean>;
    removeAllPermissions(userId: string, db?: TransactionClient): Promise<void>;
}

export class DrizzleUserPermissionsRepository implements IUserPermissionsRepository {
    constructor(private readonly db: DatabaseType) {}

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }

        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ id: permissions.id }).from(permissions).where(inArray(permissions.id, uniqueIds));

        return found.length === uniqueIds.length;
    }

    async getPermissionCodesByIds(ids: string[]): Promise<string[]> {
        if (!ids || ids.length === 0) {
            return [];
        }

        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ code: permissions.code }).from(permissions).where(inArray(permissions.id, uniqueIds));
        return found.map((p) => p.code);
    }

    async getDirectPermissionsByUserId(userId: string): Promise<Permission[]> {
        const permissionsColumns = getTableColumns(permissions);
        return this.db
            .select(permissionsColumns)
            .from(userPermissions)
            .innerJoin(permissions, eq(userPermissions.permissionId, permissions.id))
            .where(eq(userPermissions.userId, userId));
    }

    async getDepartmentPermissionsByUserId(userId: string): Promise<Permission[]> {
        const permissionsColumns = getTableColumns(permissions);
        return this.db
            .selectDistinct(permissionsColumns)
            .from(userDepartments)
            .innerJoin(departmentPermissions, eq(userDepartments.departmentId, departmentPermissions.departmentId))
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(eq(userDepartments.userId, userId));
    }

    async getPermissionsByUserId(userId: string, tx?: TransactionClient): Promise<Permission[]> {
        const executor = tx || this.db;

        const [user] = await executor.select({ isSuperUser: users.isSuperUser }).from(users).where(eq(users.id, userId));

        if (user?.isSuperUser) {
            return await executor.select().from(permissions);
        }

        const permissionsColumns = getTableColumns(permissions);
        const manualPerms = executor
            .select(permissionsColumns)
            .from(userPermissions)
            .innerJoin(permissions, eq(userPermissions.permissionId, permissions.id))
            .where(eq(userPermissions.userId, userId));
        const depPerms = executor
            .select(permissionsColumns)
            .from(userDepartments)
            .innerJoin(departmentPermissions, eq(userDepartments.departmentId, departmentPermissions.departmentId))
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(eq(userDepartments.userId, userId));

        const [allowedPermissions, deniedResults] = await Promise.all([
            union(manualPerms, depPerms),
            executor.select({ id: userDeniedPermissions.permissionId }).from(userDeniedPermissions).where(eq(userDeniedPermissions.userId, userId)),
        ]);

        const deniedSet = new Set(deniedResults.map((row) => row.id));
        return allowedPermissions.filter((perm) => !deniedSet.has(perm.id));
    }

    async getPermissionsCode(userId: string): Promise<string[]> {
        // 1. Verifica se o usuário é Super Admin antes de cruzar tabelas
        const [user] = await this.db.select({ isSuperUser: users.isSuperUser }).from(users).where(eq(users.id, userId));
        if (user?.isSuperUser) {
            return ['*'];
        }

        // 2. Códigos concedidos manualmente e herdados de departamentos
        const manualCodes = this.db
            .select({ code: permissions.code })
            .from(userPermissions)
            .innerJoin(permissions, eq(userPermissions.permissionId, permissions.id))
            .where(eq(userPermissions.userId, userId));

        const depCodes = this.db
            .select({ code: permissions.code })
            .from(userDepartments)
            .innerJoin(departmentPermissions, eq(userDepartments.departmentId, departmentPermissions.departmentId))
            .innerJoin(permissions, eq(departmentPermissions.permissionId, permissions.id))
            .where(eq(userDepartments.userId, userId));

        // 3. Executa a união (A + B) e a busca de negações explícitas em paralelo
        const [allowedResults, deniedResults] = await Promise.all([
            union(manualCodes, depCodes),
            this.db
                .select({ code: permissions.code })
                .from(userDeniedPermissions)
                .innerJoin(permissions, eq(userDeniedPermissions.permissionId, permissions.id))
                .where(eq(userDeniedPermissions.userId, userId)),
        ]);

        const deniedSet = new Set(deniedResults.map((row) => row.code));
        return allowedResults.map((row) => row.code).filter((code) => !deniedSet.has(code));
    }

    async getUserIdsByPermissionId(permissionId: string): Promise<string[]> {
        const directUserIds = this.db.select({ userId: userPermissions.userId }).from(userPermissions).where(eq(userPermissions.permissionId, permissionId));

        const inheritedUserIds = this.db
            .select({ userId: userDepartments.userId })
            .from(departmentPermissions)
            .innerJoin(userDepartments, eq(departmentPermissions.departmentId, userDepartments.departmentId))
            .where(eq(departmentPermissions.permissionId, permissionId));

        const results = await union(directUserIds, inheritedUserIds);
        return results.map((row) => row.userId);
    }

    async setPermissions(userId: string, permissionsIds: string[], grantedById?: string, db?: TransactionClient): Promise<UserWith<'permissions'> | null> {
        const execute = async (tx: TransactionClient): Promise<UserWith<'permissions'> | null> => {
            // Bloqueia o registro do usuário antes de reescrever vínculos (evita corrupção ou FK 23503 em exclusão concorrente)
            const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
            if (!user) {
                return null;
            }

            await tx.delete(userPermissions).where(eq(userPermissions.userId, userId));

            const uniqueIds = [...new Set(permissionsIds)];
            if (uniqueIds.length > 0) {
                const relationsToInsert = uniqueIds.map((permissionId) => ({
                    permissionId,
                    userId,
                    grantedById: grantedById ?? null,
                }));

                await tx.insert(userPermissions).values(relationsToInsert);
            }

            const userPerms = await this.getPermissionsByUserId(userId, tx);

            return { ...user, permissions: userPerms };
        };

        if (db) {
            return execute(db);
        }

        return await this.db.transaction(async (tx) => execute(tx));
    }

    async addPermission(userId: string, permissionId: string, grantedById?: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const inserted = await executor
            .insert(userPermissions)
            .values({ userId, permissionId, grantedById: grantedById ?? null })
            .onConflictDoNothing()
            .returning({ id: userPermissions.id });

        return inserted.length > 0;
    }

    async removePermission(userId: string, permissionId: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const conditions = [eq(userPermissions.userId, userId), eq(userPermissions.permissionId, permissionId)];
        const deleted = await executor
            .delete(userPermissions)
            .where(and(...conditions))
            .returning({ id: userPermissions.id });

        return deleted.length > 0;
    }

    async removeAllPermissions(userId: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(userPermissions).where(eq(userPermissions.userId, userId));
    }
}
