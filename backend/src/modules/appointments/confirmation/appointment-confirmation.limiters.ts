import { createRateLimiter } from '@/common/composition-root';

export const appointmentConfirmationLimiters = {
    byIp: createRateLimiter({
        scope: 'ip',
        windowMs: 60 * 1000,
        max: 40,
        prefix: 'rl:public:appointment-confirmation:ip:',
        name: 'appointment-confirmation-public',
    }),
} as const;
