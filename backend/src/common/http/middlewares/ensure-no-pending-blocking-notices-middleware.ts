import { AppError } from '@/common/exceptions/AppError';
import type { INoticesBlockingProvider } from '@/modules/notices/providers/notices-blocking.provider';
import { NextFunction, Request, Response } from 'express';

export function ensureNoPendingBlockingNoticesMiddleware(provider: INoticesBlockingProvider) {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const userId = req.user?.id;

        if (!userId) {
            throw new AppError('Token JWT não informado ou inválido.', 401);
        }

        const hasPending = await provider.hasPendingBlockingNotice(userId);
        if (hasPending) {
            throw new AppError('Acesso bloqueado. Visualize e confirme o aviso pendente para continuar.', 403, 'BLOCKING_NOTICE_PENDING');
        }

        return next();
    };
}
