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
import { tvPanelRoutes } from '@/modules/queue-panel/tv-panel.routes';

export const app = express();

const trustedOrigins = Array.from(new Set([env.FRONTEND_URL, ...env.CORS_EXTRA_ORIGINS]));
const LOCAL_UPLOAD_CONTENT_PATH = /^\/uploads\/[^/]+\/content\/?$/i;
const AUTENTIQUE_WEBHOOK_PATH = /^\/public\/webhooks\/autentique\/?$/i;
const TOMOGRAPHY_ANNOTATIONS_PATH = /^\/patients\/[^/]+\/tomographies\/[^/]+\/annotations\/?$/i;
const jsonBodyParser = express.json({ limit: '100kb' });
const tomographyAnnotationsJsonBodyParser = express.json({ limit: '1mb' });

function apiJsonBodyParser(req: Request, res: Response, next: NextFunction): void {
    if ((req.method === 'PUT' && LOCAL_UPLOAD_CONTENT_PATH.test(req.path)) || (req.method === 'POST' && AUTENTIQUE_WEBHOOK_PATH.test(req.path))) {
        next();
        return;
    }
    if (req.method === 'PUT' && TOMOGRAPHY_ANNOTATIONS_PATH.test(req.path)) {
        tomographyAnnotationsJsonBodyParser(req, res, next);
        return;
    }

    jsonBodyParser(req, res, next);
}

// Tokens de confirmação de consulta e pairingId da TV viajam na URL pública; nunca devem aparecer no log de acesso
function redactSensitiveRequestUrl(url: unknown): unknown {
    if (typeof url !== 'string') {
        return url;
    }
    return url
        .replace(/(\/api\/public\/appointments\/confirm\/)[^/?#]+/i, '$1[redacted]')
        .replace(/(\/api\/tv-panel\/pairing\/)[^/?#]+(\/status)/i, '$1[redacted]$2');
}

function noStoreCacheMiddleware(_req: Request, res: Response, next: NextFunction): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
}

app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.use(helmet());
app.use(requestContextMiddleware);
app.use(
    pinoHttp({
        logger,
        genReqId: () => getRequestContext()?.requestId ?? crypto.randomUUID(),
        serializers: {
            req: (req) => ({
                id: req.id,
                method: req.method,
                url: redactSensitiveRequestUrl(typeof req.url === 'string' ? req.url.split('?')[0] : req.url),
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
        origin: trustedOrigins,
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
app.use('/api/tv-panel', noStoreCacheMiddleware, apiJsonBodyParser, tvPanelRoutes);
app.use('/api', globalApiLimiter.middleware, noStoreCacheMiddleware, apiJsonBodyParser, routes);
app.use((_req, res) => {
    res.status(404).json({
        status: 'error',
        message: 'Rota não encontrada.',
    });
});
app.use(errorHandler);
