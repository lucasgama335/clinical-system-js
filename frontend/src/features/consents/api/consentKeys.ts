export const consentKeys = {
    all: ['consents'] as const,
    me: () => [...consentKeys.all, 'me'] as const,
    byUser: (userId: string) => [...consentKeys.all, 'user', userId] as const,
};
