import { AppError } from '@/common/exceptions/AppError';
import { hashToken } from '@/common/utils/hash-token';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { NextFunction, Request, Response } from 'express';

export interface IAccessDeniedDedupeCache {
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
}

export type AuthorizationMatchMode = 'all' | 'any';

const ACCESS_DENIED_DEDUPE_TTL_SECONDS = 60;
const MAX_AUDIT_PATH_LENGTH = 255;

function resolveAuditPath(req: Request): string | null {
    const routePath = typeof req.route?.path === 'string' ? req.route.path : null;
    let rawPath: string | null = null;
    if (routePath) {
        const baseUrl = req.baseUrl ?? '';
        rawPath = routePath === '/' && baseUrl.length > 0 ? baseUrl : `${baseUrl}${routePath}`;
    } else if (req.originalUrl) {
        rawPath = req.originalUrl.split('?')[0];
    }
    if (!rawPath) {
        return null;
    }
    return rawPath.length > MAX_AUDIT_PATH_LENGTH ? rawPath.slice(0, MAX_AUDIT_PATH_LENGTH) : rawPath;
}

export function ensureAuthorizedMiddleware(
    permissionsProvider: IUserPermissionsProvider,
    requiredPermissions: string[],
    auditLogger: IAuditLogger = noopAuditLogger,
    dedupeCache?: IAccessDeniedDedupeCache,
    mode: AuthorizationMatchMode = 'all',
) {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const userId = req.user?.id;
        if (!userId) {
            throw new AppError('Usuário não autenticado.', 401);
        }
        if (requiredPermissions.length === 0) {
            return next();
        }
        const userPermissions = await permissionsProvider.getPermissions(userId);
        if (userPermissions.includes('*')) {
            return next();
        }
        const isAuthorized =
            mode === 'any'
                ? requiredPermissions.some((required) => userPermissions.includes(required))
                : requiredPermissions.every((required) => userPermissions.includes(required));
        if (!isAuthorized) {
            const path = resolveAuditPath(req);
            let shouldRecordAudit = true;
            if (dedupeCache) {
                const dedupeKey = `audit:access-denied:${userId}:${hashToken(`${req.method}:${path ?? ''}`)}`;
                try {
                    const acquired = await dedupeCache.set(dedupeKey, '1', 'EX', ACCESS_DENIED_DEDUPE_TTL_SECONDS, 'NX');
                    shouldRecordAudit = acquired === 'OK';
                } catch {
                    shouldRecordAudit = true;
                }
            }
            if (shouldRecordAudit) {
                await auditLogger.recordBestEffort({
                    actorId: userId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'route',
                    metadata: {
                        method: req.method,
                        path,
                        requiredPermissions,
                        ...(mode === 'any' ? { matchMode: 'any' } : {}),
                    },
                });
            }
            throw new AppError('Acesso negado. Você não possui permissão para realizar esta ação.', 403);
        }
        return next();
    };
}
