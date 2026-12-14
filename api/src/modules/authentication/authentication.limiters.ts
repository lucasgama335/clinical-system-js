import { createRateLimiter } from '@/common/composition-root';
import { FailOpenRateLimiter, getIpAccountKey } from '@/common/http/middlewares/rate-limiter.middleware';

const WINDOW_MS = 15 * 60 * 1000;

export const authLimiters = {
    // Tetos absolutos (contam 200 OK inclusive): impedem DoS de CPU/RAM no Argon2 e flood
    // de sessões/challenges 2FA usando uma credencial válida, preservando folga para redes NAT.
    loginIpHard: createRateLimiter({
        scope: 'ip',
        windowMs: WINDOW_MS,
        max: 120,
        prefix: 'rl:auth:ip:login-hard:',
    }),
    loginIp: createRateLimiter({
        scope: 'ip',
        windowMs: WINDOW_MS,
        max: 20,
        prefix: 'rl:auth:ip:login:',
        skipSuccessfulRequests: true,
    }),
    loginIpEmailHard: createRateLimiter({
        scope: 'ipEmail',
        windowMs: WINDOW_MS,
        max: 15,
        prefix: 'rl:auth:ip-email:login-hard:',
    }),
    loginIpEmail: createRateLimiter({
        scope: 'ipEmail',
        windowMs: WINDOW_MS,
        max: 5,
        prefix: 'rl:auth:ip-email:login:',
        skipSuccessfulRequests: true,
    }),
    loginEmailHard: createRateLimiter({
        scope: 'email',
        windowMs: WINDOW_MS,
        max: 40,
        prefix: 'rl:auth:email:login-hard:',
    }),
    loginEmail: createRateLimiter({
        scope: 'email',
        windowMs: WINDOW_MS,
        max: 25,
        prefix: 'rl:auth:email:login:',
        skipSuccessfulRequests: true,
    }),
    // Dimensionado para redes corporativas atrás de NAT (múltiplos usuários renovando accessToken de 15m sob o mesmo IP)
    refreshIp: createRateLimiter({ scope: 'ip', windowMs: WINDOW_MS, max: 1_500, prefix: 'rl:auth:ip:refresh:' }),
    forgotPasswordIp: createRateLimiter({ scope: 'ip', windowMs: WINDOW_MS, max: 5, prefix: 'rl:auth:ip:forgot-password:' }),
    forgotPasswordEmail: createRateLimiter({ scope: 'email', windowMs: WINDOW_MS * 4, max: 3, prefix: 'rl:auth:email:forgot-password:' }),
    resetPasswordIp: createRateLimiter({ scope: 'ip', windowMs: WINDOW_MS, max: 10, prefix: 'rl:auth:ip:reset-password:' }),
    changePasswordId: createRateLimiter({ scope: 'userId', windowMs: WINDOW_MS, max: 5, prefix: 'rl:users:user_id:change-password:' }),
    twoFactorSetupUser: createRateLimiter({ scope: 'userId', windowMs: WINDOW_MS, max: 10, prefix: 'rl:auth:user_id:2fa-setup:' }),
    twoFactorConfirmUser: createRateLimiter({ scope: 'userId', windowMs: WINDOW_MS, max: 10, prefix: 'rl:auth:user_id:2fa-confirm:' }),
    twoFactorSensitiveUser: createRateLimiter({ scope: 'userId', windowMs: WINDOW_MS, max: 5, prefix: 'rl:auth:user_id:2fa-sensitive:' }),
    twoFactorVerifyIp: createRateLimiter({ scope: 'ip', windowMs: WINDOW_MS, max: 30, prefix: 'rl:auth:ip:2fa-verify:', skipSuccessfulRequests: true }),
} as const;

/**
 * Limpa o contador de tentativas falhas da combinação (IP + conta) após um login bem-sucedido.
 * Os tetos globais e absolutos (loginIp, loginEmail e *Hard) não são resetados para evitar
 * bypass em ataques de password spraying, força bruta distribuída ou DoS de Argon2.
 */
export interface IAuthRateLimiter {
    resetLoginLimits(ip: string, email: string): Promise<void>;
}

export function createAuthRateLimiterAdapter(loginIpEmailLimiter: FailOpenRateLimiter): IAuthRateLimiter {
    return {
        async resetLoginLimits(ip: string, email: string): Promise<void> {
            await loginIpEmailLimiter.resetKey(getIpAccountKey(ip, email));
        },
    };
}

export const authRateLimiter: IAuthRateLimiter = createAuthRateLimiterAdapter(authLimiters.loginIpEmail);
