import { TransactionClient } from '@/database';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { IUserDeniedPermissionsRepository } from '../../repositories/user-denied-permissions.repository';

export class InMemoryUserDeniedPermissionsRepository implements IUserDeniedPermissionsRepository {
    public permissions: Permission[] = [];
    public userDeniedPermissionsMap: Map<string, string[]> = new Map();

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }

        const existingIds = this.permissions.map((p) => p.id);
        return ids.every((id) => existingIds.includes(id));
    }

    async getRawDeniedPermissions(userId: string, _tx?: TransactionClient): Promise<Permission[]> {
        const deniedPermIds = this.userDeniedPermissionsMap.get(userId) || [];
        return this.permissions.filter((p) => deniedPermIds.includes(p.id));
    }

    async setDeniedPermissions(userId: string, permissionsIds: string[], _deniedById?: string, _db?: TransactionClient): Promise<void> {
        this.userDeniedPermissionsMap.set(userId, [...new Set(permissionsIds)]);
    }

    async addDeniedPermission(userId: string, permissionId: string, _deniedById?: string, _db?: TransactionClient): Promise<boolean> {
        const currentDenied = this.userDeniedPermissionsMap.get(userId) || [];
        if (currentDenied.includes(permissionId)) {
            return false;
        }

        this.userDeniedPermissionsMap.set(userId, [...currentDenied, permissionId]);
        return true;
    }

    async removeBlockedPermission(userId: string, permissionId: string, _db?: TransactionClient): Promise<boolean> {
        const currentDenied = this.userDeniedPermissionsMap.get(userId) || [];
        if (!currentDenied.includes(permissionId)) {
            return false;
        }

        this.userDeniedPermissionsMap.set(
            userId,
            currentDenied.filter((id) => id !== permissionId),
        );
        return true;
    }

    async removeAllBlockedPermissions(userId: string, _db?: TransactionClient): Promise<void> {
        this.userDeniedPermissionsMap.delete(userId);
    }
}
