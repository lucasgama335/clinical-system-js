import { redisClient } from '@/common/infra/redis-client.provider';
import { logger } from '@/common/utils/logger';
import { normalizeIpAddress } from '@/common/utils/normalize-ip';
import { testDatabaseConnection } from '@/database';
import { env } from '@/env';
import { routes } from '@/routes';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import crypto from 'node:crypto';
import pinoHttp from 'pino-http';
import { globalApiLimiter, healthCheckLimiter } from './composition-root';
import { createHealthCheckHandler } from './http/health-check';
import { ensureTrustedOriginMiddleware } from './http/middlewares/ensure-trusted-origin-middleware';
import { errorHandler } from './http/middlewares/error-handler-middleware';
import { requestContextMiddleware } from './http/middlewares/request-context-middleware';
import { getRequestContext } from './http/request-context';

export const app = express();

const trustedOrigins = Array.from(new Set([env.FRONTEND_URL, ...env.CORS_EXTRA_ORIGINS]));

function noStoreCacheMiddleware(_req: Request, res: Response, next: NextFunction): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
}

app.set('trust proxy', env.TRUST_PROXY_HOPS); // Número real de proxies na frente da API
app.use(helmet());
app.use(requestContextMiddleware);
app.use(
    pinoHttp({
        logger,
        genReqId: () => getRequestContext()?.requestId ?? crypto.randomUUID(),
        // Minimização LGPD: remove query strings (ex: ?search=email/cpf) e headers sensíveis dos logs HTTP
        serializers: {
            req: (req) => ({
                id: req.id,
                method: req.method,
                url: typeof req.url === 'string' ? req.url.split('?')[0] : req.url,
                remoteAddress:
                    getRequestContext()?.ipAddress ?? normalizeIpAddress((req as Request).ip) ?? normalizeIpAddress(req.socket?.remoteAddress) ?? req.socket?.remoteAddress,
            }),
            res: (res) => ({
                statusCode: res.statusCode,
            }),
        },
        customLogLevel: (_req, res, err) => {
            if (err || res.statusCode >= 500) return 'error';
            if (res.statusCode >= 400) return 'warn';
            return 'info';
        },
    }),
);
app.use(
    cors({
        origin: trustedOrigins, // nunca '*' quando usa cookies/credentials
        credentials: true,
    }),
);
app.use(cookieParser());
app.use(ensureTrustedOriginMiddleware(trustedOrigins));
app.get(
    '/health',
    healthCheckLimiter.middleware,
    createHealthCheckHandler({
        checkDatabase: testDatabaseConnection,
        checkRedis: () => redisClient.ping(),
        cacheTtlMs: 5_000,
        exposeDetails: env.NODE_ENV !== 'production',
    }),
);
// Rate limit global antes do parse de JSON para evitar CPU/RAM em IPs já bloqueados em 429
app.use('/api', globalApiLimiter.middleware, noStoreCacheMiddleware, express.json({ limit: '100kb' }), routes);
app.use((_req, res) => {
    res.status(404).json({
        status: 'error',
        message: 'Rota não encontrada.',
    });
});
app.use(errorHandler);
