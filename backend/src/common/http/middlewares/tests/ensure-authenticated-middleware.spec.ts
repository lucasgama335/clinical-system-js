/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequestContext, runWithRequestContext } from '../../request-context';
import { ensureAuthenticatedMiddleware } from '../ensure-authenticated-middleware';

describe('[UNIT TEST]: Middleware - Ensure Authenticated', () => {
    let mockTokenProvider: any;
    let mockSessionRevocationService: any;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: any;

    beforeEach(() => {
        mockTokenProvider = {
            verify: vi.fn(),
        };
        mockSessionRevocationService = {
            getSessionValidationState: vi.fn().mockResolvedValue({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            }),
        };

        mockReq = {
            headers: {},
        };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve lançar AppError 401 se o cabeçalho de autorização não for enviado', async () => {
        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Token JWT não informado.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it.each(['Basic token-valido', 'Token token-valido', 'Bearer', 'Bearer   ', 'Bearer token-1 token-2', 'apenas-um-token'])(
        'deve lançar AppError 401 sem chamar tokenProvider.verify quando Authorization estiver fora do formato Bearer (%s)',
        async (malformedHeader) => {
            mockReq.headers = { authorization: malformedHeader };
            const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

            await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token JWT inválido ou expirado.',
            });
            expect(mockTokenProvider.verify).not.toHaveBeenCalled();
            expect(nextFunction).not.toHaveBeenCalled();
        },
    );

    it('deve aceitar o esquema "bearer" de forma case-insensitive (RFC 9110) e propagar isEmailConfirmed, isConsentsCompliant e sessionId em req.user', async () => {
        mockReq.headers = { authorization: '  bearer   token-valido  ' };
        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', sid: 'session-abc', iat: Math.floor(iatDate.getTime() / 1000) });
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt: null,
            sessionRevoked: false,
            isEmailConfirmed: false,
            isConsentsCompliant: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockTokenProvider.verify).toHaveBeenCalledWith('token-valido');
        expect(mockSessionRevocationService.getSessionValidationState).toHaveBeenCalledWith('user-123', 'session-abc');
        expect(mockReq.user).toEqual({
            id: 'user-123',
            sessionId: 'session-abc',
            isEmailConfirmed: false,
            isConsentsCompliant: true,
        });
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve propagar isConsentsCompliant=false quando pré-carregado pelo MGET e omitir o campo quando undefined', async () => {
        mockReq.headers = { authorization: 'Bearer token-valido' };
        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', iat: Math.floor(iatDate.getTime() / 1000) });
        mockSessionRevocationService.getSessionValidationState.mockResolvedValueOnce({
            isActive: true,
            revokedAt: null,
            sessionRevoked: false,
            isEmailConfirmed: true,
            isConsentsCompliant: false,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);
        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockReq.user).toEqual({
            id: 'user-123',
            isEmailConfirmed: true,
            isConsentsCompliant: false,
        });
        expect(nextFunction).toHaveBeenCalledTimes(1);
    });

    it('deve lançar AppError 401 se o token for inválido ou estiver expirado (falha no verify)', async () => {
        mockReq.headers = { authorization: 'Bearer token-invalido' };
        mockTokenProvider.verify.mockImplementation(() => {
            throw new Error('jwt expired');
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Token JWT inválido ou expirado.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve lançar AppError 401 se o token for válido, mas a sessão tiver sido revogada globalmente', async () => {
        mockReq.headers = { authorization: 'Bearer token-valido' };

        const iatDate = new Date('2026-01-01T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', iat: Math.floor(iatDate.getTime() / 1000) });

        const revokedDate = new Date('2026-01-02T10:00:00.000Z');
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt: revokedDate,
            sessionRevoked: false,
            isEmailConfirmed: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Sessão revogada. Faça login novamente.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve injetar o ID do usuário na requisição e chamar next() se tudo for válido', async () => {
        mockReq.headers = { authorization: 'Bearer token-valido' };

        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', iat: Math.floor(iatDate.getTime() / 1000) });

        const revokedDate = new Date('2026-01-01T10:00:00.000Z');
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt: revokedDate,
            sessionRevoked: false,
            isEmailConfirmed: undefined,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockReq.user).toEqual({ id: 'user-123' });
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve lançar AppError 401 imediatamente se a sessão específica (sid) do token tiver sido revogada', async () => {
        mockReq.headers = { authorization: 'Bearer token-com-sid' };
        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({
            sub: 'user-123',
            sid: 'session-remota-99',
            iat: Math.floor(iatDate.getTime() / 1000),
        });
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt: null,
            sessionRevoked: true,
            isEmailConfirmed: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Sessão revogada. Faça login novamente.',
        });
        expect(mockSessionRevocationService.getSessionValidationState).toHaveBeenCalledWith('user-123', 'session-remota-99');
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('SEGURANÇA (isActive): deve lançar AppError 401 imediatamente se a conta do usuário estiver suspensa ou inativa', async () => {
        mockReq.headers = { authorization: 'Bearer token-valido' };
        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', iat: Math.floor(iatDate.getTime() / 1000) });
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: false,
            revokedAt: null,
            sessionRevoked: false,
            isEmailConfirmed: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
        });
        expect(mockSessionRevocationService.getSessionValidationState).toHaveBeenCalledWith('user-123', undefined);
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve revogar tokens legados emitidos no MESMO segundo da revogação global (sem brecha de 1s no iat)', async () => {
        mockReq.headers = { authorization: 'Bearer token-mesmo-segundo' };
        const sameSecondRevocation = new Date('2026-01-05T10:00:00.750Z');
        mockTokenProvider.verify.mockReturnValue({
            sub: 'user-123',
            iat: Math.floor(sameSecondRevocation.getTime() / 1000),
        });
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt: sameSecondRevocation,
            sessionRevoked: false,
            isEmailConfirmed: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Sessão revogada. Faça login novamente.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve revogar token com iatMs anterior ou igual à revogação no mesmo segundo, mas aceitar token substituto com iatMs posterior no mesmo segundo', async () => {
        const revokedAt = new Date('2026-01-05T10:00:00.500Z');
        const iatSeconds = Math.floor(revokedAt.getTime() / 1000);
        mockSessionRevocationService.getSessionValidationState.mockResolvedValue({
            isActive: true,
            revokedAt,
            sessionRevoked: false,
            isEmailConfirmed: true,
        });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);

        mockReq.headers = { authorization: 'Bearer old-same-second-token' };
        mockTokenProvider.verify.mockReturnValue({
            sub: 'user-123',
            iat: iatSeconds,
            iatMs: revokedAt.getTime() - 300,
        });

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Sessão revogada. Faça login novamente.',
        });

        mockReq.headers = { authorization: 'Bearer replacement-same-second-token' };
        mockTokenProvider.verify.mockReturnValue({
            sub: 'user-123',
            iat: iatSeconds,
            iatMs: revokedAt.getTime() + 5,
        });

        await middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(mockReq.user).toEqual({ id: 'user-123', isEmailConfirmed: true });
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve preencher actorId no RequestContext após validar o JWT', async () => {
        mockReq.headers = { authorization: 'Bearer token-valido' };
        const iatDate = new Date('2026-01-05T10:00:00.000Z');
        mockTokenProvider.verify.mockReturnValue({ sub: 'user-123', iat: Math.floor(iatDate.getTime() / 1000) });

        const middleware = ensureAuthenticatedMiddleware(mockTokenProvider, mockSessionRevocationService);
        let capturedActorId: string | undefined;

        await runWithRequestContext({ requestId: 'req-auth-1', ipAddress: '127.0.0.1', userAgent: 'Vitest' }, async () => {
            await middleware(mockReq as Request, mockRes as Response, () => {
                capturedActorId = getRequestContext()?.actorId;
            });
        });

        expect(capturedActorId).toBe('user-123');
        expect(mockReq.user).toEqual({ id: 'user-123', isEmailConfirmed: true });
    });
});
