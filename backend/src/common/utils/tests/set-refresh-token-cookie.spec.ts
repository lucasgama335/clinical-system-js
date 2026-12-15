import { env } from '@/env';
import { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from '../set-refresh-token-cookie';

describe('[UNIT TEST]: Util - Set Refresh Token Cookie', () => {
    it('deve injetar o cookie no objeto de Response com todas as bandeiras de segurança', () => {
        const mockRes = {
            cookie: vi.fn(),
        } as unknown as Response;

        const token = 'super-secure-refresh-token';
        const expiresAt = new Date('2026-12-31T00:00:00.000Z');

        setRefreshTokenCookie(mockRes, token, expiresAt);

        expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', token, {
            httpOnly: true,
            secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
            sameSite: env.COOKIE_SAME_SITE,
            expires: expiresAt,
            path: env.AUTH_ROUTE_PREFIX,
        });
    });

    it('deve criar um session cookie (sem propriedade expires) quando expiresAt não for informado (rememberMe = false)', () => {
        const mockRes = {
            cookie: vi.fn(),
        } as unknown as Response;

        setRefreshTokenCookie(mockRes, 'ephemeral-refresh-token');

        expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'ephemeral-refresh-token', {
            httpOnly: true,
            secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
            sameSite: env.COOKIE_SAME_SITE,
            path: env.AUTH_ROUTE_PREFIX,
        });
        const cookieOptions = (mockRes.cookie as ReturnType<typeof vi.fn>).mock.calls[0][2];
        expect(cookieOptions).not.toHaveProperty('expires');
    });

    it('deve forçar secure: true quando COOKIE_SAME_SITE for "none" e repassar as mesmas opções no clearRefreshTokenCookie', () => {
        const originalSameSite = env.COOKIE_SAME_SITE;
        (env as { COOKIE_SAME_SITE: 'strict' | 'lax' | 'none' }).COOKIE_SAME_SITE = 'none';

        try {
            const mockRes = {
                cookie: vi.fn(),
                clearCookie: vi.fn(),
            } as unknown as Response;

            const expiresAt = new Date('2026-12-31T00:00:00.000Z');
            setRefreshTokenCookie(mockRes, 'token', expiresAt);
            clearRefreshTokenCookie(mockRes);

            expect(mockRes.cookie).toHaveBeenCalledWith('refreshToken', 'token', {
                httpOnly: true,
                secure: true,
                sameSite: 'none',
                expires: expiresAt,
                path: env.AUTH_ROUTE_PREFIX,
            });
            expect(mockRes.clearCookie).toHaveBeenCalledWith('refreshToken', {
                httpOnly: true,
                secure: true,
                sameSite: 'none',
                path: env.AUTH_ROUTE_PREFIX,
            });
        } finally {
            (env as { COOKIE_SAME_SITE: 'strict' | 'lax' | 'none' }).COOKIE_SAME_SITE = originalSameSite;
        }
    });
});
