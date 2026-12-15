import { AppError } from '@/common/exceptions/AppError';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { NextFunction, Request, Response } from 'express';
import { setRequestContextActor } from '../request-context';

interface TokenPayload {
    sub: string;
    sid?: string;
    iat: number;
    iatMs?: number;
    exp: number;
}

export function ensureAuthenticatedMiddleware(tokenProvider: ITokenProvider, userSessionRevocationProvider: IUserSessionsRevocationProvider) {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            throw new AppError('Token JWT não informado.', 401);
        }

        const [scheme, token, ...extra] = authHeader.trim().split(/\s+/);
        if (scheme?.toLowerCase() !== 'bearer' || !token || extra.length > 0) {
            throw new AppError('Token JWT inválido ou expirado.', 401);
        }

        let decoded: TokenPayload;
        try {
            decoded = tokenProvider.verify(token) as TokenPayload;
        } catch {
            throw new AppError('Token JWT inválido ou expirado.', 401);
        }

        // Busca consolidada em 1 MGET no Redis (ou 1 SELECT único em `users` no fallback)
        const { revokedAt, sessionRevoked, isActive, isEmailConfirmed, isConsentsCompliant } = await userSessionRevocationProvider.getSessionValidationState(
            decoded.sub,
            decoded.sid,
        );

        if (!isActive) {
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        if (revokedAt) {
            const tokenIssuedAtMs = typeof decoded.iatMs === 'number' ? decoded.iatMs : decoded.iat * 1000;
            if (tokenIssuedAtMs <= revokedAt.getTime()) {
                throw new AppError('Sessão revogada. Faça login novamente.', 401);
            }
        }

        if (sessionRevoked) {
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        req.user = {
            id: decoded.sub,
            ...(typeof decoded.sid === 'string' && decoded.sid.length > 0 ? { sessionId: decoded.sid } : {}),
            ...(typeof isEmailConfirmed === 'boolean' ? { isEmailConfirmed } : {}),
            ...(typeof isConsentsCompliant === 'boolean' ? { isConsentsCompliant } : {}),
        };
        setRequestContextActor(decoded.sub);

        return next();
    };
}
