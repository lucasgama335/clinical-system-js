import { env } from '@/env';
import { CookieOptions, Response } from 'express';
import { shouldUseSecureCookies } from './set-refresh-token-cookie';

export const TRUSTED_DEVICE_COOKIE_NAME = 'trustedDevice';

export function getTrustedDeviceCookieOptions(): CookieOptions {
    return {
        httpOnly: true,
        secure: shouldUseSecureCookies(),
        sameSite: env.COOKIE_SAME_SITE,
        path: env.AUTH_ROUTE_PREFIX,
    };
}

export function setTrustedDeviceCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(TRUSTED_DEVICE_COOKIE_NAME, token, {
        ...getTrustedDeviceCookieOptions(),
        expires: expiresAt,
    });
}

export function clearTrustedDeviceCookie(res: Response): void {
    res.clearCookie(TRUSTED_DEVICE_COOKIE_NAME, getTrustedDeviceCookieOptions());
}
