export const profileKeys = {
    all: ['profile'] as const,
    sessions: () => [...profileKeys.all, 'sessions'] as const,
    twoFactorStatus: () => [...profileKeys.all, '2fa-status'] as const,
    trustedDevices: () => [...profileKeys.all, 'trusted-devices'] as const,
};
