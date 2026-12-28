import { createRateLimiter } from '@/common/composition-root';

const WRITE_WINDOW_MS = 15 * 60 * 1000;
const READ_WINDOW_MS = 60 * 1000;

export const EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT = {
    windowMs: WRITE_WINDOW_MS,
    max: 30,
} as const;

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
    readTomographiesUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 120,
        prefix: 'rl:patients:user_id:tomographies:read:',
    }),
    writeTomographiesUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:tomographies:write:',
    }),
    writeTomographyAnnotationsUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 300,
        prefix: 'rl:patients:user_id:tomography_annotations:write:',
    }),
    readTomographyFilesUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 1800,
        prefix: 'rl:patients:user_id:tomographies:files:',
    }),
    readPatientFilesUser: createRateLimiter({
        scope: 'userId',
        windowMs: READ_WINDOW_MS,
        max: 120,
        prefix: 'rl:patients:user_id:patient_files:read:',
    }),
    writePatientFilesUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 120,
        prefix: 'rl:patients:user_id:patient_files:write:',
    }),
    writeUser: createRateLimiter({
        scope: 'userId',
        windowMs: WRITE_WINDOW_MS,
        max: 60,
        prefix: 'rl:patients:user_id:write:',
    }),
    improveEvolutionTextUser: createRateLimiter({
        scope: 'userId',
        windowMs: EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT.windowMs,
        max: EVOLUTION_TEXT_IMPROVEMENT_RATE_LIMIT.max,
        prefix: 'rl:patients:user_id:clinical_evolutions:ai_improve:',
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
