import { TransactionClient } from '@/database';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { User, UserWith } from '@/modules/users/types/users.types';
import { IUserPermissionsRepository } from '../../repositories/user-permissions.repository';

export class InMemoryUserPermissionsRepository implements IUserPermissionsRepository {
    public users: User[] = [];
    public permissions: Permission[] = [];

    public userPermissionsMap: Map<string, string[]> = new Map();
    public userDepartmentsMap: Map<string, string[]> = new Map();
    public departmentPermissionsMap: Map<string, string[]> = new Map();
    public userDeniedPermissionsMap: Map<string, string[]> = new Map();

    async checkPermissionsExist(ids: string[]): Promise<boolean> {
        if (!ids || ids.length === 0) {
            return true;
        }

        const existingIds = this.permissions.map((p) => p.id);
        return ids.every((id) => existingIds.includes(id));
    }

    async getPermissionCodesByIds(ids: string[]): Promise<string[]> {
        if (!ids || ids.length === 0) {
            return [];
        }

        const idSet = new Set(ids);
        return this.permissions.filter((p) => idSet.has(p.id)).map((p) => p.code);
    }

    async getDirectPermissionsByUserId(userId: string): Promise<Permission[]> {
        const manualPermIds = this.userPermissionsMap.get(userId) || [];
        return this.permissions.filter((p) => manualPermIds.includes(p.id));
    }

    async getDepartmentPermissionsByUserId(userId: string): Promise<Permission[]> {
        const depIds = this.userDepartmentsMap.get(userId) || [];
        const depPermIds = [...new Set(depIds.flatMap((dId) => this.departmentPermissionsMap.get(dId) || []))];
        return this.permissions.filter((p) => depPermIds.includes(p.id));
    }

    async getPermissionsByUserId(userId: string, _tx?: TransactionClient): Promise<Permission[]> {
        const user = this.users.find((u) => u.id === userId);

        if (user?.isSuperUser) {
            return [...this.permissions];
        }

        const manualPermIds = this.userPermissionsMap.get(userId) || [];
        const depIds = this.userDepartmentsMap.get(userId) || [];
        const depPermIds = depIds.flatMap((dId) => this.departmentPermissionsMap.get(dId) || []);

        const allPermIds = [...new Set([...manualPermIds, ...depPermIds])];
        let allowedPermissions = this.permissions.filter((p) => allPermIds.includes(p.id));

        const deniedPermIds = this.userDeniedPermissionsMap.get(userId) || [];
        const deniedSet = new Set(deniedPermIds);

        allowedPermissions = allowedPermissions.filter((perm) => !deniedSet.has(perm.id));

        return allowedPermissions;
    }

    async getPermissionsCode(userId: string): Promise<string[]> {
        const user = this.users.find((u) => u.id === userId);

        if (user?.isSuperUser) {
            return ['*'];
        }

        const manualPermIds = this.userPermissionsMap.get(userId) || [];
        const depIds = this.userDepartmentsMap.get(userId) || [];
        const depPermIds = depIds.flatMap((dId) => this.departmentPermissionsMap.get(dId) || []);

        const allPermIds = [...new Set([...manualPermIds, ...depPermIds])];

        const deniedPermIds = this.userDeniedPermissionsMap.get(userId) || [];
        const deniedSet = new Set(deniedPermIds);

        const finalPermIds = allPermIds.filter((id) => !deniedSet.has(id));

        const codes = this.permissions.filter((p) => finalPermIds.includes(p.id)).map((p) => p.code);

        return [...new Set(codes)];
    }

    async getUserIdsByPermissionId(permissionId: string): Promise<string[]> {
        const userIds = new Set<string>();

        for (const [userId, permIds] of this.userPermissionsMap.entries()) {
            if (permIds.includes(permissionId)) {
                userIds.add(userId);
            }
        }

        for (const [departmentId, permIds] of this.departmentPermissionsMap.entries()) {
            if (permIds.includes(permissionId)) {
                for (const [userId, depIds] of this.userDepartmentsMap.entries()) {
                    if (depIds.includes(departmentId)) {
                        userIds.add(userId);
                    }
                }
            }
        }

        return Array.from(userIds);
    }

    async setPermissions(userId: string, permissionsIds: string[], _grantedById?: string, _db?: TransactionClient): Promise<UserWith<'permissions'> | null> {
        const user = this.users.find((u) => u.id === userId);
        if (!user) {
            return null;
        }

        this.userPermissionsMap.set(userId, permissionsIds);

        const associatedPermissions = this.permissions.filter((p) => permissionsIds.includes(p.id));

        return {
            ...user,
            permissions: associatedPermissions,
        };
    }

    async addPermission(userId: string, permissionId: string, _grantedById?: string, _db?: TransactionClient): Promise<boolean> {
        const currentPerms = this.userPermissionsMap.get(userId) || [];
        if (currentPerms.includes(permissionId)) {
            return false;
        }

        this.userPermissionsMap.set(userId, [...currentPerms, permissionId]);
        return true;
    }

    async removePermission(userId: string, permissionId: string, _db?: TransactionClient): Promise<boolean> {
        const currentPerms = this.userPermissionsMap.get(userId) || [];
        if (!currentPerms.includes(permissionId)) {
            return false;
        }

        this.userPermissionsMap.set(
            userId,
            currentPerms.filter((id) => id !== permissionId),
        );
        return true;
    }

    async removeAllPermissions(userId: string, _db?: TransactionClient): Promise<void> {
        this.userPermissionsMap.delete(userId);
    }
}
