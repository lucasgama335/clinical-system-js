import { createRateLimiter } from '@/common/composition-root';

const WRITE_WINDOW_MS = 15 * 60 * 1000;
const READ_WINDOW_MS = 60 * 1000;

export const patientsLimiters = {
    // Limita raspagem em massa na listagem paginada por operador autenticado (LGPD)
    readListUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:list:',
    }),
    readTimelineUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 90,
        prefix: 'rl:patients:user_id:timeline:',
    }),
    readClinicalProfileUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 90,
        prefix: 'rl:patients:user_id:clinical_profile:read:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:write:',
    }),
    deleteUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 20,
        prefix: 'rl:patients:user_id:delete:',
    }),
} as const;
