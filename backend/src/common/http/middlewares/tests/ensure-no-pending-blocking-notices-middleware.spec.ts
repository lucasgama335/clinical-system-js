import { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureNoPendingBlockingNoticesMiddleware } from '../ensure-no-pending-blocking-notices-middleware';

describe('[UNIT TEST]: Middleware - Ensure No Pending Blocking Notices', () => {
    let provider: { hasPendingBlockingNotice: ReturnType<typeof vi.fn> };
    let nextFunction: NextFunction;

    beforeEach(() => {
        provider = { hasPendingBlockingNotice: vi.fn() };
        nextFunction = vi.fn();
    });

    it('deve lançar AppError 401 quando req.user não existir', async () => {
        const middleware = ensureNoPendingBlockingNoticesMiddleware(provider as never);
        const req = {} as Request;

        await expect(middleware(req, {} as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
        });
        expect(provider.hasPendingBlockingNotice).not.toHaveBeenCalled();
    });

    it('deve bloquear com 403 BLOCKING_NOTICE_PENDING quando houver aviso pendente', async () => {
        provider.hasPendingBlockingNotice.mockResolvedValue(true);
        const middleware = ensureNoPendingBlockingNoticesMiddleware(provider as never);
        const req = { user: { id: 'user-1' } } as Request;

        await expect(middleware(req, {} as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            code: 'BLOCKING_NOTICE_PENDING',
            message: 'Acesso bloqueado. Visualize e confirme o aviso pendente para continuar.',
        });
        expect(provider.hasPendingBlockingNotice).toHaveBeenCalledWith('user-1');
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve chamar next() quando não houver aviso bloqueante pendente', async () => {
        provider.hasPendingBlockingNotice.mockResolvedValue(false);
        const middleware = ensureNoPendingBlockingNoticesMiddleware(provider as never);
        const req = { user: { id: 'user-1' } } as Request;

        await middleware(req, {} as Response, nextFunction);

        expect(provider.hasPendingBlockingNotice).toHaveBeenCalledWith('user-1');
        expect(nextFunction).toHaveBeenCalledOnce();
    });
});
