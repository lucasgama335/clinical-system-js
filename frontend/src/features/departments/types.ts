import type { ApiPermission } from '@/features/permissions/types';
import type { PaginationMeta } from '@/shared/types/pagination';

export interface ApiDepartment {
    id: string;
    name: string;
    description: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ApiDepartmentWithPermissions extends ApiDepartment {
    permissions: ApiPermission[] | null;
}

export interface PaginatedDepartmentsResponse {
    departments: ApiDepartment[];
    meta: PaginationMeta;
}

export interface DepartmentsListParams {
    page?: number;
    limit?: number;
    name?: string;
}

export interface CreateDepartmentPayload {
    name: string;
    description: string | null;
    permissions?: string[];
}

export interface UpdateDepartmentPayload {
    name?: string;
    description?: string | null;
    permissions?: string[];
}
