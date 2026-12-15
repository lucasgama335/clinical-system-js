import { AppError } from '@/common/exceptions/AppError';
import { IUserConsentsComplianceProvider } from '@/modules/consents/providers/consents-compliance-cache.provider';
import { NextFunction, Request, Response } from 'express';

export function ensureConsentsAcceptedMiddleware(consentsComplianceProvider: IUserConsentsComplianceProvider) {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const userId = req.user?.id;

        if (!userId) {
            throw new AppError('Token JWT não informado ou inválido.', 401);
        }

        // Reaproveita o estado já carregado pelo MGET do ensureAuthenticatedMiddleware no mesmo ciclo
        if (typeof req.user.isConsentsCompliant === 'boolean') {
            if (!req.user.isConsentsCompliant) {
                throw new AppError('Acesso negado. É necessário aceitar os termos e políticas obrigatórias vigentes para continuar.', 403);
            }

            return next();
        }

        const compliant = await consentsComplianceProvider.isCompliant(userId);
        if (!compliant) {
            throw new AppError('Acesso negado. É necessário aceitar os termos e políticas obrigatórias vigentes para continuar.', 403);
        }

        return next();
    };
}
