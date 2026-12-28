import { permissions } from '@/database/schema';

// ==========================================
// PERMISSIONS
// ==========================================
export type Permission = typeof permissions.$inferSelect;
export type CreatePermissionDTO = typeof permissions.$inferInsert;
export type UpdatePermissionDTO = Partial<Pick<Permission, 'code' | 'description'>>;

export type PermissionsFindMany = { permissions: Permission[]; total: number };
export type PaginatedPermissionsResponse = {
    permissions: Permission[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
};

export interface PermissionResourceCount {
    resource: string;
    total: number;
}

export type PermissionsCatalogFindMany = {
    permissions: Permission[];
    total: number;
    resources: PermissionResourceCount[];
};

export type PaginatedPermissionsCatalogResponse = {
    permissions: Permission[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
    resources: PermissionResourceCount[];
};

export interface PermissionsCatalogFilters {
    search?: string;
    resource?: string;
}

export interface PermissionsFilters {
    code?: string;
    startDate?: Date;
    endDate?: Date;
}
