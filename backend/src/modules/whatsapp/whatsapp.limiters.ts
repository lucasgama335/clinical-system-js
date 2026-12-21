import { createRateLimiter } from '@/common/composition-root';

const READ_WINDOW_MS = 60 * 1000;
const WRITE_WINDOW_MS = 15 * 60 * 1000;

export const whatsappLimiters = {
    readUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 120,
        prefix: 'rl:whatsapp:user_id:read:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:whatsapp:user_id:write:',
    }),
    sessionUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 30,
        prefix: 'rl:whatsapp:user_id:session:',
    }),
} as const;
