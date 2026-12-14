import { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z, ZodError } from 'zod';
import { validateQueryMiddleware } from '../validate-query-middleware';

describe('[UNIT TEST]: Middleware - Validate Query', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: NextFunction;

    const testSchema = z.object({
        page: z.coerce.number().default(1),
        search: z.string().optional(),
        isEmailConfirmed: z
            .enum(['true', 'false'])
            .transform((val) => val === 'true')
            .optional(),
    });

    beforeEach(() => {
        mockReq = { query: {} };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve validar a query, aplicar coerções/transformações e sobrescrever o getter de req.query do Express 5', async () => {
        const proto = {
            get query() {
                return { search: 'teste', isEmailConfirmed: 'true' };
            },
        };
        const express5Req = Object.create(proto) as Request;

        const middleware = validateQueryMiddleware(testSchema);
        await middleware(express5Req, mockRes as Response, nextFunction);

        expect(express5Req.query).toEqual({ page: 1, search: 'teste', isEmailConfirmed: true });
        expect(typeof (express5Req.query as Record<string, unknown>).isEmailConfirmed).toBe('boolean');
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve remover propriedades injetadas maliciosamente (stripping)', async () => {
        mockReq.query = { page: '2', malicious_injection: 'DROP TABLE users' };
        const middleware = validateQueryMiddleware(testSchema);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockReq.query).toEqual({ page: 2 });
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve repassar o ZodError para o next(error) em caso de falha de validação', async () => {
        mockReq.query = { page: 'not-a-number' };
        const middleware = validateQueryMiddleware(testSchema);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
        expect(vi.mocked(nextFunction).mock.calls[0][0]).toBeInstanceOf(ZodError);
    });
});
