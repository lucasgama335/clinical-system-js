import { createRateLimiter } from '@/common/composition-root';

const WINDOW_MS = 15 * 60 * 1000;

export const consentsLimiters = {
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WINDOW_MS,
        max: 30,
        prefix: 'rl:consents:user_id:write:',
    }),
} as const;
