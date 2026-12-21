import { createRateLimiter } from '@/common/composition-root';

export const metricsLimiters = {
    readUser: createRateLimiter({
        scope: 'userId',
        windowMs: 60 * 1000,
        max: 90,
        prefix: 'rl:metrics:user_id:read:',
    }),
    refresh: createRateLimiter({
        scope: 'userId',
        windowMs: 60 * 1000,
        max: 10,
        prefix: 'rl:metrics:user_id:refresh:',
    }),
    inactiveReadUser: createRateLimiter({
        scope: 'userId',
        windowMs: 60 * 1000,
        max: 60,
        prefix: 'rl:metrics:user_id:inactive-read:',
    }),
    export: createRateLimiter({
        scope: 'userId',
        windowMs: 15 * 60 * 1000,
        max: 5,
        prefix: 'rl:metrics:user_id:export:',
    }),
} as const;
