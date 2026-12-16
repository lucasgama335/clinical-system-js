import { createRateLimiter } from '@/common/composition-root';

const READ_WINDOW_MS = 60 * 1000;
const WRITE_WINDOW_MS = 15 * 60 * 1000;

export const appointmentsLimiters = {
    readUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 120,
        prefix: 'rl:appointments:user_id:read:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 90,
        prefix: 'rl:appointments:user_id:write:',
    }),
    deleteUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 30,
        prefix: 'rl:appointments:user_id:delete:',
    }),
} as const;
