import { createRateLimiter } from '@/common/composition-root';

const WRITE_WINDOW_MS = 15 * 60 * 1000;
const READ_WINDOW_MS = 60 * 1000;

export const patientsLimiters = {
    readListUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:list:',
    }),
    readDetailUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:detail:',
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
    readClinicalEvolutionsUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 90,
        prefix: 'rl:patients:user_id:clinical_evolutions:read:',
    }),
    readDocumentsUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 90,
        prefix: 'rl:patients:user_id:documents:read:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:write:',
    }),
    updateAvatarUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 20,
        prefix: 'rl:patients:user_id:avatar:',
        name: 'patients-avatar',
    }),
    deleteUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 20,
        prefix: 'rl:patients:user_id:delete:',
    }),
} as const;
