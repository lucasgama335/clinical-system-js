import type { DepartmentsListParams } from '../types';

export const departmentKeys = {
    all: ['departments'] as const,
    lists: () => [...departmentKeys.all, 'list'] as const,
    list: (params: DepartmentsListParams) => [...departmentKeys.lists(), params] as const,
    optionsAll: () => [...departmentKeys.all, 'options'] as const,
    options: (name?: string) => [...departmentKeys.optionsAll(), { name }] as const,
    detail: (id: string) => [...departmentKeys.all, 'detail', id] as const,
};
