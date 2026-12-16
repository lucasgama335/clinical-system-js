import type { PermissionsListParams } from '../types';

export const permissionKeys = {
    all: ['permissions'] as const,
    lists: () => [...permissionKeys.all, 'list'] as const,
    list: (params: PermissionsListParams) => [...permissionKeys.lists(), params] as const,
    detail: (id: string) => [...permissionKeys.all, 'detail', id] as const,
    options: (code?: string) => [...permissionKeys.all, 'options', { code }] as const,
};
