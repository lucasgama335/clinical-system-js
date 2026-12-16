import { AppError } from '@/common/exceptions/AppError';
import { getValidatedQuery } from '@/common/http/typed-request';
import { logger } from '@/common/utils/logger';
import { resolveRequiredRequestIp } from '@/common/utils/normalize-ip';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from '@/common/utils/set-refresh-token-cookie';
import { clearTrustedDeviceCookie, setTrustedDeviceCookie, TRUSTED_DEVICE_COOKIE_NAME } from '@/common/utils/set-trusted-device-cookie';
import { Request, Response } from 'express';
import { AuthenticationService } from './authentication.service';

export class AuthenticationController {
    constructor(private readonly authenticationService: AuthenticationService) {}

    loginUser = async (req: Request, res: Response): Promise<Response> => {
        const { email, password, rememberMe } = req.body;
        const ipAddress = resolveRequiredRequestIp(req);
        const userAgentString = req.headers['user-agent'] ?? 'unknown';
        const trustedDeviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME] as string | undefined;

        const result = await this.authenticationService.loginUser({ email, password, rememberMe }, ipAddress, userAgentString, trustedDeviceToken);

        if (result.requiresTwoFactor) {
            return res.status(200).json({
                requiresTwoFactor: true,
                challengeToken: result.challengeToken,
            });
        }

        setRefreshTokenCookie(res, result.refreshToken, result.isPersistent !== false ? result.refreshTokenExpiresAt : undefined);

        return res.status(200).json({ user: result.user, accessToken: result.accessToken });
    };

    verifyTwoFactorLogin = async (req: Request, res: Response): Promise<Response> => {
        const ipAddress = resolveRequiredRequestIp(req);
        const userAgentString = req.headers['user-agent'] ?? 'unknown';

        const { user, accessToken, refreshToken, refreshTokenExpiresAt, isPersistent, trustedDeviceToken, trustedDeviceExpiresAt } =
            await this.authenticationService.verifyTwoFactorLogin(req.body, ipAddress, userAgentString);

        setRefreshTokenCookie(res, refreshToken, isPersistent !== false ? refreshTokenExpiresAt : undefined);

        if (trustedDeviceToken && trustedDeviceExpiresAt) {
            setTrustedDeviceCookie(res, trustedDeviceToken, trustedDeviceExpiresAt);
        }

        return res.status(200).json({ user, accessToken });
    };

    refreshToken = async (req: Request, res: Response): Promise<Response> => {
        const userSessionRefreshToken = req.cookies?.refreshToken;
        if (!userSessionRefreshToken) {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        const ipAddress = resolveRequiredRequestIp(req);
        const userAgentString = req.headers['user-agent'] ?? 'unknown';

        const { accessToken, refreshToken, expiresAt, isPersistent } = await this.authenticationService.refresh(userSessionRefreshToken, ipAddress, userAgentString);

        if (refreshToken && expiresAt) {
            setRefreshTokenCookie(res, refreshToken, isPersistent !== false ? expiresAt : undefined);
        }

        return res.status(200).json({ accessToken });
    };

    logout = async (req: Request, res: Response): Promise<Response> => {
        const refreshToken = req.cookies?.refreshToken;
        const userId = req.user.id;
        const sessionId = req.user.sessionId;

        if (refreshToken) {
            try {
                await this.authenticationService.revokeByRawToken(refreshToken, userId);
            } catch (error) {
                // Não travamos o logout do usuário por isso, mas registramos —
                // foi justamente um erro silencioso desse tipo que escondeu o bug crítico anterior.
                logger.warn({ err: error }, 'Falha ao revogar refresh token durante logout');
            }
        }

        if (sessionId) {
            try {
                await this.authenticationService.revokeSessionForLogout(userId, sessionId);
            } catch (error) {
                logger.warn({ err: error }, 'Falha ao revogar sessão (sid) durante logout');
            }
        }

        clearRefreshTokenCookie(res);
        return res.status(204).send();
    };

    forgotPassword = async (req: Request, res: Response): Promise<Response> => {
        const { email } = req.body;

        await this.authenticationService.createResetPassword(email);

        return res.status(200).send();
    };

    resetPassword = async (req: Request, res: Response): Promise<Response> => {
        const { resetPasswordToken, password } = req.body;

        await this.authenticationService.resetPassword(resetPasswordToken, password);

        return res.status(200).json({ message: 'Operação realizada com sucesso.' });
    };

    changeAuthenticatedUserPassword = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const refreshToken = req.cookies?.refreshToken;
        const trustedDeviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME] as string | undefined;
        const { oldPassword, newPassword } = req.body;

        const result = await this.authenticationService.changeAuthenticatedUserPassword(userId, newPassword, refreshToken, oldPassword, trustedDeviceToken);

        if (!result.accessToken) {
            clearRefreshTokenCookie(res);
            clearTrustedDeviceCookie(res);
        }

        return res.status(200).json(result);
    };

    revokeAllUserTokens = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const keepCurrentSession = req.body.keepCurrentSession; // Zod garante que esse valor chegará aqui

        // Recupera o Refresh Token e o Trusted Device atuais dos cookies
        const refreshTokenString = req.cookies?.refreshToken;
        const trustedDeviceToken = req.cookies?.[TRUSTED_DEVICE_COOKIE_NAME] as string | undefined;

        // Executa o caso de uso
        const { accessToken } = await this.authenticationService.revokeSessionsService(userId, keepCurrentSession, refreshTokenString, trustedDeviceToken);

        // Se 'accessToken' é nulo, significa que foi um LOGOUT GLOBAL.
        if (!accessToken) {
            clearRefreshTokenCookie(res);
            clearTrustedDeviceCookie(res);
            return res.json({ message: 'Você foi desconectado de todos os dispositivos.' });
        }

        // Se há um token novo, a sessão atual foi preservada.
        return res.json({
            message: 'Todos os outros dispositivos foram desconectados. Sua sessão atual foi mantida.',
            accessToken,
        });
    };

    listActiveSessions = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const currentRefreshToken = req.cookies?.refreshToken;

        const sessions = await this.authenticationService.listActiveSessions(userId, currentRefreshToken);

        return res.status(200).json({ sessions });
    };

    revokeSession = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const { id } = req.params as { id: string };

        await this.authenticationService.revokeSessionById(userId, id);

        return res.status(204).send();
    };

    listLoginAttempts = async (req: Request, res: Response): Promise<Response> => {
        const userId = req.user.id;
        const { page, limit } = getValidatedQuery<{ page: number; limit: number }>(req);

        const result = await this.authenticationService.listLoginAttempts(userId, page, limit);

        return res.status(200).json(result);
    };
}
