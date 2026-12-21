import type { PaginationMeta } from '@/shared/types/pagination';

export interface ApiPermission {
    id: string;
    code: string;
    description: string;
    createdAt: string;
    updatedAt: string;
}

export interface PaginatedPermissionsResponse {
    permissions: ApiPermission[];
    meta: PaginationMeta;
}

export interface PermissionsListParams {
    page?: number;
    limit?: number;
    code?: string;
}

export interface PermissionMutationPayload {
    code: string;
    description: string;
}
