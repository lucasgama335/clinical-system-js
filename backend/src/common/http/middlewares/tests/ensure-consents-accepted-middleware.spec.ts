import { IUserConsentsComplianceProvider } from '@/modules/consents/providers/consents-compliance-cache.provider';
import { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureConsentsAcceptedMiddleware } from '../ensure-consents-accepted-middleware';

describe('[UNIT TEST]: Middleware - Ensure Consents Accepted', () => {
    let mockComplianceProvider: {
        isCompliant: ReturnType<typeof vi.fn>;
        invalidate: ReturnType<typeof vi.fn>;
    };
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: NextFunction;

    beforeEach(() => {
        mockComplianceProvider = {
            isCompliant: vi.fn(),
            invalidate: vi.fn(),
        };
        mockReq = { user: { id: 'user-123' } };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve lançar AppError 401 se req.user não existir', async () => {
        mockReq.user = undefined;
        const middleware = ensureConsentsAcceptedMiddleware(mockComplianceProvider as unknown as IUserConsentsComplianceProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
        });
        expect(mockComplianceProvider.isCompliant).not.toHaveBeenCalled();
    });

    it('PERFORMANCE: deve reaproveitar req.user.isConsentsCompliant=true preenchido pelo MGET sem consultar Redis/DB', async () => {
        mockReq.user = { id: 'user-123', isConsentsCompliant: true };
        const middleware = ensureConsentsAcceptedMiddleware(mockComplianceProvider as unknown as IUserConsentsComplianceProvider);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockComplianceProvider.isCompliant).not.toHaveBeenCalled();
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('PERFORMANCE / SEGURANÇA: deve bloquear com 403 sem consultar Redis/DB quando req.user.isConsentsCompliant=false', async () => {
        mockReq.user = { id: 'user-123', isConsentsCompliant: false };
        const middleware = ensureConsentsAcceptedMiddleware(mockComplianceProvider as unknown as IUserConsentsComplianceProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            code: 'CONSENTS_COMPLIANCE_REQUIRED',
            message: 'Acesso negado. É necessário aceitar os termos e políticas obrigatórias vigentes para continuar.',
        });
        expect(mockComplianceProvider.isCompliant).not.toHaveBeenCalled();
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve lançar AppError 403 se o usuário não tiver aceito todos os termos obrigatórios vigentes', async () => {
        mockComplianceProvider.isCompliant.mockResolvedValue(false);
        const middleware = ensureConsentsAcceptedMiddleware(mockComplianceProvider as unknown as IUserConsentsComplianceProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            code: 'CONSENTS_COMPLIANCE_REQUIRED',
            message: 'Acesso negado. É necessário aceitar os termos e políticas obrigatórias vigentes para continuar.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve chamar next() quando o usuário estiver em conformidade', async () => {
        mockComplianceProvider.isCompliant.mockResolvedValue(true);
        const middleware = ensureConsentsAcceptedMiddleware(mockComplianceProvider as unknown as IUserConsentsComplianceProvider);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockComplianceProvider.isCompliant).toHaveBeenCalledWith('user-123');
        expect(nextFunction).toHaveBeenCalledOnce();
    });
});
