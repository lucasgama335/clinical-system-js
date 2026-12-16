export const authKeys = {
    all: ['auth'] as const,
    me: () => [...authKeys.all, 'me'] as const,
    permissions: () => [...authKeys.all, 'permissions'] as const,
    departments: () => [...authKeys.all, 'departments'] as const,
};
