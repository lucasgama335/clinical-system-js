import type { PermissionsCatalogParams, PermissionsListParams } from '../types';

export const permissionKeys = {
    all: ['permissions'] as const,
    lists: () => [...permissionKeys.all, 'list'] as const,
    list: (params: PermissionsListParams) => [...permissionKeys.lists(), params] as const,
    detail: (id: string) => [...permissionKeys.all, 'detail', id] as const,
    catalogAll: () => [...permissionKeys.all, 'catalog'] as const,
    catalog: (params: Required<PermissionsCatalogParams>) =>
        [...permissionKeys.catalogAll(), params] as const,
};
