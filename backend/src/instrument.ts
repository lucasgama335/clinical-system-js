import { sanitizeSentryEvent, sanitizeSentrySpan } from '@/common/utils/sanitize-sentry-event';
import { env } from '@/env';
import * as Sentry from '@sentry/node';

// Deve ser importado como a primeira instrução do entrypoint (src/server.ts)
// para garantir que a instrumentação automática de Express, pg e ioredis
// seja registrada antes do hoisting dos demais imports.
const defaultTracesSampleRate = env.NODE_ENV === 'production' ? 0.2 : 1.0;

Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV || 'development',
    // No @sentry/node v11, sendDefaultPii foi substituído por dataCollection (que coleta tudo por padrão se omitido)
    dataCollection: {
        userInfo: false,
        cookies: false,
        httpBodies: [],
        urlQueryParams: false,
        databaseQueryData: false,
        httpHeaders: {
            request: {
                deny: ['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key', 'forwarded', '-ip', 'remote-', 'via', '-user'],
            },
            response: false,
        },
    },
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE ?? defaultTracesSampleRate,
    beforeSend: (event) => sanitizeSentryEvent(event),
    beforeSendSpan: (span) => sanitizeSentrySpan(span),
});
