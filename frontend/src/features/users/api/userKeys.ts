import type { UsersListParams } from '../types';

export const userKeys = {
    all: ['users'] as const,
    lists: () => [...userKeys.all, 'list'] as const,
    list: (params: UsersListParams) => [...userKeys.lists(), params] as const,
    detail: (id: string) => [...userKeys.all, 'detail', id] as const,
    access: (id: string) => [...userKeys.all, 'access', id] as const,
};
