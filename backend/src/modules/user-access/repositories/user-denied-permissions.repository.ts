import { DatabaseType, TransactionClient } from '@/database';
import { permissions, userDeniedPermissions } from '@/database/schema';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { and, eq, getTableColumns, inArray } from 'drizzle-orm';

export interface IUserDeniedPermissionsRepository {
    checkPermissionsExist(ids: string[]): Promise<boolean>;
    getRawDeniedPermissions(userId: string, tx?: TransactionClient): Promise<Permission[]>;
    setDeniedPermissions(userId: string, permissions: string[], deniedById?: string, db?: TransactionClient): Promise<void>;
    addDeniedPermission(userId: string, permissionId: string, deniedById?: string, db?: TransactionClient): Promise<boolean>;
    removeBlockedPermission(userId: string, permissionId: string, db?: TransactionClient): Promise<boolean>;
    removeAllBlockedPermissions(userId: string, db?: TransactionClient): Promise<void>;
}

export class DrizzleUserDeniedPermissionsRepository implements IUserDeniedPermissionsRepository {
    constructor(private readonly db: DatabaseType) {}

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }

        const uniqueIds = [...new Set(ids)];
        const found = await this.db.select({ id: permissions.id }).from(permissions).where(inArray(permissions.id, uniqueIds));

        return found.length === uniqueIds.length;
    }

    async getRawDeniedPermissions(userId: string): Promise<Permission[]> {
        const permissionColumns = getTableColumns(permissions);
        return await this.db
            .select(permissionColumns)
            .from(userDeniedPermissions)
            .innerJoin(permissions, eq(userDeniedPermissions.permissionId, permissions.id))
            .where(eq(userDeniedPermissions.userId, userId));
    }

    async setDeniedPermissions(userId: string, permissionsIds: string[], deniedById?: string, db?: TransactionClient): Promise<void> {
        const execute = async (tx: TransactionClient): Promise<void> => {
            await tx.delete(userDeniedPermissions).where(eq(userDeniedPermissions.userId, userId));

            const uniqueIds = [...new Set(permissionsIds)];
            if (uniqueIds.length > 0) {
                const relationsToInsert = uniqueIds.map((permissionId) => ({
                    permissionId,
                    userId,
                    deniedById: deniedById ?? null,
                }));

                await tx.insert(userDeniedPermissions).values(relationsToInsert);
            }
        };

        if (db) {
            await execute(db);
            return;
        }

        await this.db.transaction(async (tx) => execute(tx));
    }

    async addDeniedPermission(userId: string, permissionId: string, deniedById?: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const inserted = await executor
            .insert(userDeniedPermissions)
            .values({ userId, permissionId, deniedById: deniedById ?? null })
            .onConflictDoNothing()
            .returning({ id: userDeniedPermissions.id });

        return inserted.length > 0;
    }

    async removeBlockedPermission(userId: string, permissionId: string, db?: TransactionClient): Promise<boolean> {
        const executor = db || this.db;
        const conditions = [eq(userDeniedPermissions.userId, userId), eq(userDeniedPermissions.permissionId, permissionId)];
        const deleted = await executor
            .delete(userDeniedPermissions)
            .where(and(...conditions))
            .returning({ id: userDeniedPermissions.id });

        return deleted.length > 0;
    }

    async removeAllBlockedPermissions(userId: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(userDeniedPermissions).where(eq(userDeniedPermissions.userId, userId));
    }
}
