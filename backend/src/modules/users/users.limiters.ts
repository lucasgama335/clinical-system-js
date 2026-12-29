import { createRateLimiter } from '@/common/composition-root';

const WINDOW_MS = 15 * 60 * 1000;

export const usersLimiters = {
    registerUser: createRateLimiter({ scope: 'userId', windowMs: WINDOW_MS, max: 30, prefix: 'rl:users:user_id:register:' }),
    confirmEmailIp: createRateLimiter({ scope: 'ip', windowMs: WINDOW_MS, max: 10, prefix: 'rl:users:ip:confirm-email:' }),
    resendConfirmationEmailUser: createRateLimiter({
        scope: 'userId',
        windowMs: WINDOW_MS * 4,
        max: 3,
        prefix: 'rl:users:user_id:resend-confirmation-email:',
    }),
    updateAvatarUser: createRateLimiter({
        scope: 'userId',
        windowMs: WINDOW_MS,
        max: 20,
        prefix: 'rl:users:user_id:avatar:',
        name: 'users-avatar',
    }),
    updateProfessionalCouncilDocumentUser: createRateLimiter({
        scope: 'userId',
        windowMs: WINDOW_MS,
        max: 30,
        prefix: 'rl:users:user_id:professional_council_document:',
        name: 'users-professional-council-document',
    }),
} as const;
