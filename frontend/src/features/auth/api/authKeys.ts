export const authKeys = {
    all: ['auth'] as const,
    me: () => [...authKeys.all, 'me'] as const,
    permissions: () => [...authKeys.all, 'permissions'] as const,
    departments: () => [...authKeys.all, 'departments'] as const,
    sessions: () => [...authKeys.all, 'sessions'] as const,
    twoFactorStatus: () => [...authKeys.all, '2fa-status'] as const,
    trustedDevices: () => [...authKeys.all, 'trusted-devices'] as const,
};
