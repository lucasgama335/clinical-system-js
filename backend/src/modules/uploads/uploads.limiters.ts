import { createRateLimiter } from '@/common/composition-root';

const ONE_MINUTE_MS = 60 * 1000;

export const uploadsLimiters = {
    init: createRateLimiter({
        scope: 'userId',
        windowMs: ONE_MINUTE_MS,
        max: 20,
        prefix: 'rl:uploads:user_id:init:',
        name: 'uploads-init',
    }),
    putContent: createRateLimiter({
        scope: 'userId',
        windowMs: ONE_MINUTE_MS,
        max: 20,
        prefix: 'rl:uploads:user_id:put-content:',
        name: 'uploads-put-content',
    }),
    complete: createRateLimiter({
        scope: 'userId',
        windowMs: ONE_MINUTE_MS,
        max: 20,
        prefix: 'rl:uploads:user_id:complete:',
        name: 'uploads-complete',
    }),
    getContent: createRateLimiter({
        scope: 'userId',
        windowMs: ONE_MINUTE_MS,
        max: 120,
        prefix: 'rl:uploads:user_id:get-content:',
        name: 'uploads-get-content',
    }),
} as const;
