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

export interface PermissionResourceCount {
    resource: string;
    total: number;
}

export interface PermissionsCatalogParams {
    page?: number;
    limit?: number;
    search?: string;
    resource?: string;
}

export interface PaginatedPermissionsCatalogResponse {
    permissions: ApiPermission[];
    meta: PaginationMeta;
    resources: PermissionResourceCount[];
}

export interface PermissionMutationPayload {
    code: string;
    description: string;
}

export interface ApiPermissionTemplateSummary {
    id: string;
    name: string;
    description: string | null;
    permissionCount: number;
    createdAt: string;
    updatedAt: string;
}

export interface ApiPermissionTemplate {
    id: string;
    name: string;
    description: string | null;
    permissions: ApiPermission[];
    createdAt: string;
    updatedAt: string;
}

export interface PermissionTemplatesListParams {
    page?: number;
    limit?: number;
    search?: string;
}

export interface PaginatedPermissionTemplatesResponse {
    templates: ApiPermissionTemplateSummary[];
    meta: PaginationMeta;
}

export interface SavePermissionTemplatePayload {
    name: string;
    description: string | null;
    permissionIds: string[];
}
