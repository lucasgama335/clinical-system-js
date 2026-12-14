import { AppError } from '@/common/exceptions/AppError';
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { NextFunction, Request, Response } from 'express';

export function ensureEmailConfirmedMiddleware(emailConfirmationProvider: IUserEmailConfirmationProvider) {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const userId = req.user?.id;

        if (!userId) {
            throw new AppError('Token JWT não informado ou inválido.', 401);
        }

        // Reaproveita o estado já carregado pelo ensureAuthenticatedMiddleware no mesmo ciclo da requisição
        if (typeof req.user.isEmailConfirmed === 'boolean') {
            if (!req.user.isEmailConfirmed) {
                throw new AppError('Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.', 403);
            }

            return next();
        }

        const status = await emailConfirmationProvider.getStatus(userId);

        if (status === 'not_found') {
            throw new AppError('Usuário não encontrado.', 404);
        }

        if (status === 'unconfirmed') {
            throw new AppError('Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.', 403);
        }

        return next();
    };
}
