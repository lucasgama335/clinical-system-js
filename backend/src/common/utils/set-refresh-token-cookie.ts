import { env } from '@/env';
import { CookieOptions, Response } from 'express';

export function shouldUseSecureCookies(): boolean {
    // HTTPS no frontend exige Secure; SameSite=None também exige Secure por especificação dos navegadores.
    return env.FRONTEND_URL.startsWith('https://') || env.COOKIE_SAME_SITE === 'none';
}

export function getRefreshTokenCookieOptions(): CookieOptions {
    return {
        httpOnly: true, // Impede acesso via JavaScript (XSS)
        secure: shouldUseSecureCookies(),
        sameSite: env.COOKIE_SAME_SITE, // Proteção contra CSRF configurável via .env
        path: env.AUTH_ROUTE_PREFIX, // Escopo reduzido: o cookie só é enviado para a rota que precisa dele
    };
}

export function setRefreshTokenCookie(res: Response, token: string, expiresAt?: Date | null) {
    const options: CookieOptions = {
        ...getRefreshTokenCookieOptions(),
    };

    // Quando expiresAt é omitido (rememberMe = false), o navegador trata como session cookie
    if (expiresAt) {
        options.expires = expiresAt;
    }

    res.cookie('refreshToken', token, options);
}

export function clearRefreshTokenCookie(res: Response) {
    res.clearCookie('refreshToken', getRefreshTokenCookieOptions());
}
