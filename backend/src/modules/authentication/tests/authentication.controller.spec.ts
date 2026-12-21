/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import { shouldUseSecureCookies } from '@/common/utils/set-refresh-token-cookie';
import { TRUSTED_DEVICE_COOKIE_NAME } from '@/common/utils/set-trusted-device-cookie';
import { env } from '@/env';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationController } from '../authentication.controller';
import { AuthenticationService } from '../authentication.service';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        warn: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
    },
}));

describe('[UNIT TEST]: Módulo de Autenticação - Controller', () => {
    let authenticationController: AuthenticationController;
    let mockAuthService: any;

    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;

    beforeEach(() => {
        vi.clearAllMocks();

        mockAuthService = {
            loginUser: vi.fn(),
            verifyTwoFactorLogin: vi.fn(),
            refresh: vi.fn(),
            revokeByRawToken: vi.fn(),
            revokeSessionForLogout: vi.fn(),
            createResetPassword: vi.fn(),
            resetPassword: vi.fn(),
            changeAuthenticatedUserPassword: vi.fn(),
            revokeSessionsService: vi.fn(),
        };

        authenticationController = new AuthenticationController(mockAuthService as AuthenticationService);

        mockReq = {
            body: {},
            cookies: {},
            headers: {},
            ip: '192.168.0.1',
            socket: { remoteAddress: '192.168.0.1' } as any,
            user: { id: 'user-123' } as any,
        };

        mockRes = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
            send: vi.fn(),
            cookie: vi.fn(),
            clearCookie: vi.fn(),
        };
    });

    describe('[method]: #loginUser', () => {
        it('deve extrair e-mail, senha, ip, user-agent e cookie trustedDevice da request e repassar ao service', async () => {
            mockReq.body = { email: 'john@example.com', password: '123' };
            mockReq.headers = { 'user-agent': 'Mozilla/5.0' };
            mockReq.cookies = { [TRUSTED_DEVICE_COOKIE_NAME]: 'trusted-cookie-value' };

            const fakeExpiresAt = new Date();
            mockAuthService.loginUser.mockResolvedValue({
                requiresTwoFactor: false,
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-token',
                refreshToken: 'refresh-token',
                refreshTokenExpiresAt: fakeExpiresAt,
            });

            await authenticationController.loginUser(mockReq as Request, mockRes as Response);

            expect(mockAuthService.loginUser).toHaveBeenCalledWith(
                { email: 'john@example.com', password: '123', rememberMe: undefined },
                '192.168.0.1',
                'Mozilla/5.0',
                'trusted-cookie-value',
            );
            expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'refresh-token', expect.objectContaining({ expires: fakeExpiresAt }));
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-token',
            });
        });

        it('deve retornar requiresTwoFactor e challengeToken sem emitir cookie quando 2FA for exigido', async () => {
            mockReq.body = { email: 'john@example.com', password: '123', rememberMe: true };

            mockAuthService.loginUser.mockResolvedValue({
                requiresTwoFactor: true,
                challengeToken: 'challenge-token-abc',
            });

            await authenticationController.loginUser(mockReq as Request, mockRes as Response);

            expect(mockRes.cookie).not.toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({
                requiresTwoFactor: true,
                challengeToken: 'challenge-token-abc',
            });
        });

        it('deve emitir session cookie (sem expires) quando rememberMe for false (isPersistent = false)', async () => {
            mockReq.body = { email: 'john@example.com', password: '123', rememberMe: false };

            mockAuthService.loginUser.mockResolvedValue({
                requiresTwoFactor: false,
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-token',
                refreshToken: 'ephemeral-token',
                refreshTokenExpiresAt: new Date(),
                isPersistent: false,
            });

            await authenticationController.loginUser(mockReq as Request, mockRes as Response);

            expect(mockAuthService.loginUser).toHaveBeenCalledWith({ email: 'john@example.com', password: '123', rememberMe: false }, '192.168.0.1', 'unknown', undefined);
            const cookieOptions = (mockRes.cookie as ReturnType<typeof vi.fn>).mock.calls[0][2];
            expect(cookieOptions).not.toHaveProperty('expires');
        });

        it('deve usar fallbacks (0.0.0.0 e unknown) quando ip e user-agent não estiverem disponíveis na request', async () => {
            mockReq = {
                body: { email: 'john@example.com', password: '123' },
                headers: {},
                socket: {} as any,
            };

            mockAuthService.loginUser.mockResolvedValue({
                requiresTwoFactor: false,
                user: {},
                accessToken: 'access-token',
                refreshToken: 'refresh-token',
                refreshTokenExpiresAt: new Date(),
            });

            await authenticationController.loginUser(mockReq as Request, mockRes as Response);

            expect(mockAuthService.loginUser).toHaveBeenCalledWith(expect.anything(), '0.0.0.0', 'unknown', undefined);
        });
    });

    describe('[method]: #verifyTwoFactorLogin', () => {
        it('deve concluir login 2FA, emitir cookie refreshToken e retornar user e accessToken sem trustedDevice', async () => {
            mockReq.body = { challengeToken: 'challenge-123', code: '123456', trustDevice: false };
            mockReq.headers = { 'user-agent': 'Mozilla/5.0' };

            const fakeExpiresAt = new Date();
            mockAuthService.verifyTwoFactorLogin.mockResolvedValue({
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-after-2fa',
                refreshToken: 'refresh-after-2fa',
                refreshTokenExpiresAt: fakeExpiresAt,
                isPersistent: true,
            });

            await authenticationController.verifyTwoFactorLogin(mockReq as Request, mockRes as Response);

            expect(mockAuthService.verifyTwoFactorLogin).toHaveBeenCalledWith(mockReq.body, '192.168.0.1', 'Mozilla/5.0');
            expect(mockRes.cookie).toHaveBeenCalledTimes(1);
            expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'refresh-after-2fa', expect.objectContaining({ expires: fakeExpiresAt }));
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-after-2fa',
            });
        });

        it('deve emitir também o cookie trustedDevice quando trustDevice for confirmado pelo service', async () => {
            mockReq.body = { challengeToken: 'challenge-123', code: '123456', trustDevice: true };

            const refreshExp = new Date('2026-12-20T00:00:00.000Z');
            const trustedExp = new Date('2027-01-10T00:00:00.000Z');
            mockAuthService.verifyTwoFactorLogin.mockResolvedValue({
                user: { id: 'user-123', email: 'john@example.com' },
                accessToken: 'access-after-2fa',
                refreshToken: 'refresh-after-2fa',
                refreshTokenExpiresAt: refreshExp,
                isPersistent: true,
                trustedDeviceToken: 'trusted-raw-token',
                trustedDeviceExpiresAt: trustedExp,
            });

            await authenticationController.verifyTwoFactorLogin(mockReq as Request, mockRes as Response);

            expect(mockRes.cookie).toHaveBeenCalledTimes(2);
            expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'refresh-after-2fa', expect.objectContaining({ expires: refreshExp }));
            expect(mockRes.cookie).toHaveBeenCalledWith(
                TRUSTED_DEVICE_COOKIE_NAME,
                'trusted-raw-token',
                expect.objectContaining({
                    httpOnly: true,
                    sameSite: env.COOKIE_SAME_SITE,
                    path: env.AUTH_ROUTE_PREFIX,
                    expires: trustedExp,
                }),
            );
            expect(mockRes.status).toHaveBeenCalledWith(200);
        });

        it('deve emitir session cookie para refreshToken quando isPersistent for false', async () => {
            mockReq.body = { challengeToken: 'challenge-123', code: '123456', trustDevice: false };

            mockAuthService.verifyTwoFactorLogin.mockResolvedValue({
                user: { id: 'user-123' },
                accessToken: 'access-ephemeral',
                refreshToken: 'refresh-ephemeral',
                refreshTokenExpiresAt: new Date(),
                isPersistent: false,
            });

            await authenticationController.verifyTwoFactorLogin(mockReq as Request, mockRes as Response);

            const cookieOptions = (mockRes.cookie as ReturnType<typeof vi.fn>).mock.calls[0][2];
            expect(cookieOptions).not.toHaveProperty('expires');
        });
    });

    describe('[method]: #refreshToken', () => {
        it('deve lançar AppError 401 se o cookie de refreshToken não for enviado', async () => {
            mockReq.cookies = {};

            await expect(authenticationController.refreshToken(mockReq as Request, mockRes as Response)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Refresh token não encontrado.',
            });
        });

        it('deve renovar o token e injetar o novo cookie de refresh token na resposta quando a rotação ocorrer', async () => {
            mockReq.cookies = { refreshToken: 'old-refresh-token' };
            mockReq.headers = { 'user-agent': 'Postman' };

            const fakeExpiresAt = new Date();
            mockAuthService.refresh.mockResolvedValue({
                accessToken: 'new-access-token',
                refreshToken: 'new-refresh-token',
                expiresAt: fakeExpiresAt,
            });

            await authenticationController.refreshToken(mockReq as Request, mockRes as Response);

            expect(mockAuthService.refresh).toHaveBeenCalledWith('old-refresh-token', '192.168.0.1', 'Postman');
            expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'new-refresh-token', expect.objectContaining({ expires: fakeExpiresAt }));
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ accessToken: 'new-access-token' });
        });

        it('deve preservar o session cookie (sem expires) na rotação quando isPersistent for false', async () => {
            mockReq.cookies = { refreshToken: 'ephemeral-old-token' };

            mockAuthService.refresh.mockResolvedValue({
                accessToken: 'new-access-token',
                refreshToken: 'ephemeral-new-token',
                expiresAt: new Date(),
                isPersistent: false,
            });

            await authenticationController.refreshToken(mockReq as Request, mockRes as Response);

            const cookieOptions = (mockRes.cookie as ReturnType<typeof vi.fn>).mock.calls[0][2];
            expect(cookieOptions).not.toHaveProperty('expires');
        });

        it('não deve mexer no cookie existente caso esteja dentro do grace period (refreshToken e expiresAt null)', async () => {
            mockReq.cookies = { refreshToken: 'current-refresh-token' };

            mockAuthService.refresh.mockResolvedValue({
                accessToken: 'new-access-token',
                refreshToken: null,
                expiresAt: null,
            });

            await authenticationController.refreshToken(mockReq as Request, mockRes as Response);

            expect(mockRes.cookie).not.toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ accessToken: 'new-access-token' });
        });
    });

    describe('[method]: #logout', () => {
        it('deve revogar o refreshToken e o sessionId (sid), limpar o cookie e retornar 204 com sucesso', async () => {
            mockReq.user = { id: 'user-123', sessionId: 'session-abc' };
            mockReq.cookies = { refreshToken: 'token-to-revoke' };

            await authenticationController.logout(mockReq as Request, mockRes as Response);

            expect(mockAuthService.revokeByRawToken).toHaveBeenCalledWith('token-to-revoke', 'user-123');
            expect(mockAuthService.revokeSessionForLogout).toHaveBeenCalledWith('user-123', 'session-abc');
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.status).toHaveBeenCalledWith(204);
            expect(mockRes.send).toHaveBeenCalled();
        });

        it('SEGURANÇA: deve revogar a sessão pelo sessionId (sid) mesmo quando o cookie refreshToken estiver ausente', async () => {
            mockReq.user = { id: 'user-123', sessionId: 'session-only-sid' };
            mockReq.cookies = {};

            await authenticationController.logout(mockReq as Request, mockRes as Response);

            expect(mockAuthService.revokeByRawToken).not.toHaveBeenCalled();
            expect(mockAuthService.revokeSessionForLogout).toHaveBeenCalledWith('user-123', 'session-only-sid');
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.status).toHaveBeenCalledWith(204);
        });

        it('não deve chamar revokeByRawToken nem revokeSessionForLogout quando nem cookie nem sessionId existirem', async () => {
            mockReq.cookies = {};

            await authenticationController.logout(mockReq as Request, mockRes as Response);

            expect(mockAuthService.revokeByRawToken).not.toHaveBeenCalled();
            expect(mockAuthService.revokeSessionForLogout).not.toHaveBeenCalled();
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.status).toHaveBeenCalledWith(204);
        });

        it('deve silenciar erros na revogação do cookie e do sid, registrar no logger e continuar o logout forçado', async () => {
            mockReq.user = { id: 'user-123', sessionId: 'session-err' };
            mockReq.cookies = { refreshToken: 'invalid-token' };

            mockAuthService.revokeByRawToken.mockRejectedValue(new AppError('Token inválido'));
            mockAuthService.revokeSessionForLogout.mockRejectedValue(new Error('DB indisponível'));
            const spyLogger = vi.spyOn(logger, 'warn');

            await authenticationController.logout(mockReq as Request, mockRes as Response);

            expect(spyLogger).toHaveBeenCalledWith(expect.any(Object), 'Falha ao revogar refresh token durante logout');
            expect(spyLogger).toHaveBeenCalledWith(expect.any(Object), 'Falha ao revogar sessão (sid) durante logout');
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.status).toHaveBeenCalledWith(204);
            expect(mockRes.send).toHaveBeenCalled();
        });
    });

    describe('[method]: #forgotPassword', () => {
        it('deve repassar o email para o service e retornar status 200', async () => {
            mockReq.body = { email: 'john@example.com' };

            await authenticationController.forgotPassword(mockReq as Request, mockRes as Response);

            expect(mockAuthService.createResetPassword).toHaveBeenCalledWith('john@example.com');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.send).toHaveBeenCalled();
        });
    });

    describe('[method]: #resetPassword', () => {
        it('deve repassar o token de reset e a nova senha e retornar status 200', async () => {
            mockReq.body = { resetPasswordToken: 'reset-token-123', password: 'NewPassword@123' };

            await authenticationController.resetPassword(mockReq as Request, mockRes as Response);

            expect(mockAuthService.resetPassword).toHaveBeenCalledWith('reset-token-123', 'NewPassword@123');
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Operação realizada com sucesso.' });
        });
    });

    describe('[method]: #changeAuthenticatedUserPassword', () => {
        it('deve extrair userId, refreshToken e trustedDevice, preservar cookies quando accessToken for retornado e devolver 200', async () => {
            mockReq.user = { id: 'user-777' };
            mockReq.cookies = { refreshToken: 'current-session-token', [TRUSTED_DEVICE_COOKIE_NAME]: 'current-trusted-cookie' };
            mockReq.body = { oldPassword: 'OldPass@123', newPassword: 'NewPass@123' };

            const fakeResponse = { user: { id: 'user-777' }, accessToken: 'new-access' };
            mockAuthService.changeAuthenticatedUserPassword.mockResolvedValue(fakeResponse);

            await authenticationController.changeAuthenticatedUserPassword(mockReq as Request, mockRes as Response);

            expect(mockAuthService.changeAuthenticatedUserPassword).toHaveBeenCalledWith(
                'user-777',
                'NewPass@123',
                'current-session-token',
                'OldPass@123',
                'current-trusted-cookie',
            );
            expect(mockRes.clearCookie).not.toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeResponse);
        });

        it('SEGURANÇA: deve limpar cookies refreshToken e trustedDevice quando accessToken retornar null (sem sessão própria preservada)', async () => {
            mockReq.user = { id: 'user-777' };
            mockReq.cookies = {};
            mockReq.body = { oldPassword: 'OldPass@123', newPassword: 'NewPass@123' };

            const fakeResponse = { user: { id: 'user-777' }, accessToken: null };
            mockAuthService.changeAuthenticatedUserPassword.mockResolvedValue(fakeResponse);

            await authenticationController.changeAuthenticatedUserPassword(mockReq as Request, mockRes as Response);

            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.clearCookie).toHaveBeenCalledWith(TRUSTED_DEVICE_COOKIE_NAME, {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith(fakeResponse);
        });
    });

    describe('[method]: #revokeAllUserTokens', () => {
        it('deve limpar os cookies refreshToken e trustedDevice e informar logout global se accessToken retornar nulo', async () => {
            mockReq.user = { id: 'user-888' };
            mockReq.body = { keepCurrentSession: false };

            mockAuthService.revokeSessionsService.mockResolvedValue({ accessToken: null });

            await authenticationController.revokeAllUserTokens(mockReq as Request, mockRes as Response);

            expect(mockAuthService.revokeSessionsService).toHaveBeenCalledWith('user-888', false, undefined, undefined);
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.clearCookie).toHaveBeenCalledWith(TRUSTED_DEVICE_COOKIE_NAME, {
                httpOnly: true,
                secure: shouldUseSecureCookies(),
                sameSite: 'strict',
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Você foi desconectado de todos os dispositivos.' });
        });

        it('deve preservar os cookies e devolver novo acesso se keepCurrentSession for verdadeiro', async () => {
            mockReq.user = { id: 'user-888' };
            mockReq.body = { keepCurrentSession: true };
            mockReq.cookies = { refreshToken: 'my-current-token', [TRUSTED_DEVICE_COOKIE_NAME]: 'my-trusted-token' };

            mockAuthService.revokeSessionsService.mockResolvedValue({ accessToken: 'new-access-token' });

            await authenticationController.revokeAllUserTokens(mockReq as Request, mockRes as Response);

            expect(mockAuthService.revokeSessionsService).toHaveBeenCalledWith('user-888', true, 'my-current-token', 'my-trusted-token');
            expect(mockRes.clearCookie).not.toHaveBeenCalled();
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Todos os outros dispositivos foram desconectados. Sua sessão atual foi mantida.',
                accessToken: 'new-access-token',
            });
        });
    });
});
