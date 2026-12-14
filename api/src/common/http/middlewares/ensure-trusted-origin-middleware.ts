import { AppError } from '@/common/exceptions/AppError';
import { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function parseOrigin(urlValue: string): string | null {
    try {
        return new URL(urlValue).origin;
    } catch {
        return null;
    }
}

/**
 * Defesa em profundidade contra CSRF para requisições mutáveis (POST/PUT/PATCH/DELETE),
 * especialmente crítica caso COOKIE_SAME_SITE seja configurado como 'lax' ou 'none'.
 */
export function ensureTrustedOriginMiddleware(allowedFrontendUrl: string) {
    const allowedOrigin = parseOrigin(allowedFrontendUrl);
    if (!allowedOrigin) {
        throw new Error(`FRONTEND_URL inválida para validação de origem: ${allowedFrontendUrl}`);
    }

    return (req: Request, _res: Response, next: NextFunction) => {
        if (SAFE_METHODS.has(req.method.toUpperCase())) {
            return next();
        }

        const originHeader = req.headers.origin;
        if (typeof originHeader === 'string' && originHeader.length > 0) {
            if (parseOrigin(originHeader) !== allowedOrigin) {
                throw new AppError('Origem da requisição não autorizada.', 403);
            }
            return next();
        }

        const refererHeader = req.headers.referer;
        if (typeof refererHeader === 'string' && refererHeader.length > 0) {
            if (parseOrigin(refererHeader) !== allowedOrigin) {
                throw new AppError('Origem da requisição não autorizada.', 403);
            }
            return next();
        }

        const secFetchSite = req.headers['sec-fetch-site'];
        if (secFetchSite === 'cross-site') {
            throw new AppError('Origem da requisição não autorizada.', 403);
        }

        if (secFetchSite === 'same-origin') {
            return next();
        }

        // Para 'same-site' (subdomínio irmão sem Origin/Referer) ou ausência de cabeçalhos com cookies de auth:
        // exige prova de chamada programática (cabeçalho customizado ou Content-Type JSON),
        // bloqueando ataques CSRF via <form method="POST"> com Referrer-Policy: no-referrer.
        const hasAuthCookies = Boolean(req.cookies?.refreshToken || req.cookies?.trustedDevice);
        if (secFetchSite === 'same-site' || hasAuthCookies) {
            const hasCustomHeader = Boolean(req.headers['x-requested-with'] || req.headers.authorization);
            const contentType = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : '';
            const isJsonRequest = contentType.includes('application/json');

            if (!hasCustomHeader && !isJsonRequest) {
                throw new AppError('Origem da requisição não autorizada.', 403);
            }
        }

        return next();
    };
}
