import { createRateLimiter } from '@/common/composition-root';

const READ_WINDOW_MS = 60 * 1000;
const WRITE_WINDOW_MS = 15 * 60 * 1000;

export const queuePanelLimiters = {
    readUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 180,
        prefix: 'rl:queue-panel:user_id:read:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 120,
        prefix: 'rl:queue-panel:user_id:write:',
    }),
    deleteUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:queue-panel:user_id:delete:',
    }),
    tvPairingRequest: createRateLimiter({
        scope: 'ip',
        windowMs: READ_WINDOW_MS,
        max: 20,
        prefix: 'rl:tv-panel:ip:pairing-request:',
    }),
    tvPairingStatus: createRateLimiter({
        scope: 'ip',
        windowMs: READ_WINDOW_MS,
        max: 180,
        prefix: 'rl:tv-panel:ip:pairing-status:',
    }),
    tvSnapshot: createRateLimiter({
        scope: 'ip',
        windowMs: READ_WINDOW_MS,
        max: 180,
        prefix: 'rl:tv-panel:ip:snapshot:',
    }),
    tvStream: createRateLimiter({
        scope: 'ip',
        windowMs: READ_WINDOW_MS,
        max: 60,
        prefix: 'rl:tv-panel:ip:stream:',
    }),
} as const;
