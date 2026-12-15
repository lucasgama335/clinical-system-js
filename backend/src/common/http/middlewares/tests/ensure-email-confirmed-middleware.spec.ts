/* eslint-disable @typescript-eslint/no-explicit-any */
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureEmailConfirmedMiddleware } from '../ensure-email-confirmed-middleware';

describe('[UNIT TEST]: Middleware - Ensure Email Confirmed', () => {
    let mockEmailConfirmationProvider: {
        getStatus: ReturnType<typeof vi.fn>;
        invalidate: ReturnType<typeof vi.fn>;
    };
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: any;

    beforeEach(() => {
        mockEmailConfirmationProvider = {
            getStatus: vi.fn(),
            invalidate: vi.fn(),
        };
        mockReq = {
            user: { id: 'user-123' } as any,
        };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve lançar AppError 401 se req.user não existir', async () => {
        mockReq.user = undefined;
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Token JWT não informado ou inválido.',
        });
        expect(mockEmailConfirmationProvider.getStatus).not.toHaveBeenCalled();
    });

    it('PERFORMANCE: deve reaproveitar req.user.isEmailConfirmed=true preenchido pelo authMiddleware sem consultar Redis/DB', async () => {
        mockReq.user = { id: 'user-123', isEmailConfirmed: true };
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockEmailConfirmationProvider.getStatus).not.toHaveBeenCalled();
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('PERFORMANCE / SEGURANÇA: deve bloquear com 403 sem consultar Redis/DB quando req.user.isEmailConfirmed=false', async () => {
        mockReq.user = { id: 'user-123', isEmailConfirmed: false };
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.',
        });
        expect(mockEmailConfirmationProvider.getStatus).not.toHaveBeenCalled();
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve lançar AppError 404 se o status retornado for not_found (quando req.user.isEmailConfirmed não estiver pré-carregado)', async () => {
        mockEmailConfirmationProvider.getStatus.mockResolvedValue('not_found');
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 404,
            message: 'Usuário não encontrado.',
        });
        expect(mockEmailConfirmationProvider.getStatus).toHaveBeenCalledWith('user-123');
    });

    it('deve lançar AppError 403 se o status retornado for unconfirmed', async () => {
        mockEmailConfirmationProvider.getStatus.mockResolvedValue('unconfirmed');
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.',
        });
    });

    it('deve chamar next() se o status retornado for confirmed', async () => {
        mockEmailConfirmationProvider.getStatus.mockResolvedValue('confirmed');
        const middleware = ensureEmailConfirmedMiddleware(mockEmailConfirmationProvider as unknown as IUserEmailConfirmationProvider);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockEmailConfirmationProvider.getStatus).toHaveBeenCalledWith('user-123');
        expect(nextFunction).toHaveBeenCalledOnce();
    });
});
