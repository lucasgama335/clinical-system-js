import { ensureAuthenticatedMiddleware } from '@/common/http/middlewares/ensure-authenticated-middleware';
import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { hashToken } from '@/common/utils/hash-token';
import { TransactionClient } from '@/database';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { User } from '@/modules/users/types/users.types';
import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IAuthRateLimiter } from '../authentication.limiters';
import { AuthenticationService } from '../authentication.service';
import { IRedisCache, IUserSessionsRevocationProvider, UserSessionsRevocationProvider } from '../providers/authentication.provider';
import { IRefreshGraceCacheProvider } from '../providers/refresh-grace-cache.provider';
import { ITotpProvider } from '../providers/totp.provider';
import { ITwoFactorStateProvider } from '../providers/two-factor-state.provider';
import { ILoginAttemptsRepository } from '../repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '../repositories/trusted-devices.repository';
import { IUserBackupCodesRepository } from '../repositories/user-backup-codes.repository';
import { RefreshToken } from '../types/authentication.types';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

const IP = '203.0.113.42';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';

function makeUser(overrides: Partial<User> = {}): User {
    const now = new Date();
    return {
        id: crypto.randomUUID(),
        firstName: 'João',
        lastName: 'Oliveira',
        phone: null,
        birthDate: null,
        avatarUploadId: null,
        professionalCouncilDocumentUploadId: null,
        professionalCouncilType: null,
        professionalCouncilState: null,
        professionalCouncilNumber: null,
        professionalRqe: null,
        email: 'joao@vertice.com',
        passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
        isEmailConfirmed: true,
        isSuperUser: false,
        isActive: true,
        defaultDashboard: 'professional',
        totpSecret: null,
        isTwoFactorEnabled: false,
        tokensRevokedAt: null,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
        ...overrides,
    };
}

function makeRefreshToken(userId: string, rawToken: string, overrides: Partial<RefreshToken> = {}): RefreshToken {
    const now = new Date();
    return {
        id: crypto.randomUUID(),
        hashedToken: hashToken(rawToken),
        userId,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        isPersistent: true,
        revokedAt: null,
        ipAddress: IP,
        city: null,
        region: null,
        country: null,
        browser: 'Chrome',
        os: 'Windows',
        deviceType: 'desktop',
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

describe('[UNIT TEST]: Bloco 2 - UserSessionsRevocationProvider (Cache isUserActive)', () => {
    let store: Map<string, string>;
    let cache: IRedisCache;
    let userRepository: Pick<IUsersRepository, 'getTokensRevokedAt' | 'setTokensRevokedAt' | 'isUserActive'>;
    let provider: UserSessionsRevocationProvider;

    beforeEach(() => {
        store = new Map<string, string>();
        const setMock = vi.fn(async (key: string, value: string, _mode: 'EX', _seconds: number, nx?: 'NX') => {
            if (nx === 'NX' && store.has(key)) {
                return null;
            }
            store.set(key, value);
            return 'OK' as const;
        });
        cache = {
            get: vi.fn<IRedisCache['get']>(async (key) => store.get(key) ?? null),
            set: setMock as unknown as IRedisCache['set'],
            del: vi.fn<IRedisCache['del']>(async (key) => (store.delete(key) ? 1 : 0)),
        };
        userRepository = {
            getTokensRevokedAt: vi.fn().mockResolvedValue(null),
            setTokensRevokedAt: vi.fn().mockResolvedValue(undefined),
            isUserActive: vi.fn().mockResolvedValue(true),
        };
        provider = new UserSessionsRevocationProvider(userRepository as IUsersRepository, cache);
    });

    it('deve consultar Postgres em cache miss, popular Redis com NX e TTL de 60s e invalidar corretamente', async () => {
        const userId = crypto.randomUUID();

        expect(await provider.isUserActive(userId)).toBe(true);
        expect(userRepository.isUserActive).toHaveBeenCalledTimes(1);
        expect(cache.set).toHaveBeenCalledWith(`user-active:${userId}`, expect.stringMatching(/^1:\d+$/), 'EX', 60, 'NX');

        // 2ª chamada vem do cache
        expect(await provider.isUserActive(userId)).toBe(true);
        expect(userRepository.isUserActive).toHaveBeenCalledTimes(1);

        // Suspensão substitui o cache por inativo (sem consultar o banco)
        vi.mocked(userRepository.isUserActive).mockResolvedValueOnce(false);
        await provider.markUserRevokedInCache(userId);
        expect(await provider.isUserActive(userId)).toBe(false);
        expect(store.get(`user-active:${userId}`)).toMatch(/^0:/);

        // Reativação posterior marca ativo no cache (sem depender de delete)
        await provider.markUserActiveInCache(userId);
        expect(await provider.isUserActive(userId)).toBe(true);
        expect(store.get(`user-active:${userId}`)).toMatch(/^1:/);
    });

    it('não sobrescreve snapshot concorrente quando o Redis já possui valor (NX)', async () => {
        const userId = crypto.randomUUID();
        vi.mocked(cache.get).mockImplementationOnce(async () => {
            store.set(`user-active:${userId}`, '0');
            return null;
        });

        expect(await provider.isUserActive(userId)).toBe(true);
        expect(store.get(`user-active:${userId}`)).toBe('0');
        expect(cache.set).toHaveBeenCalledWith(`user-active:${userId}`, expect.stringMatching(/^1:\d+$/), 'EX', 60, 'NX');
    });

    it('markUserRevokedInCache deve marcar tokens-revoked-at e user-active=0 por 3600s', async () => {
        const userId = crypto.randomUUID();

        await provider.markUserRevokedInCache(userId);

        expect(store.get(`user-active:${userId}`)).toMatch(/^0:/);
        expect(await provider.isUserActive(userId)).toBe(false);
        expect(userRepository.isUserActive).not.toHaveBeenCalled();
        expect(cache.set).toHaveBeenCalledWith(`tokens-revoked-at:${userId}`, expect.any(String), 'EX', 3600);
        expect(cache.set).toHaveBeenCalledWith(`user-active:${userId}`, expect.stringMatching(/^0:\d+$/), 'EX', 3600);
    });

    it('uma aspensão mais antiga não sobrescreve a reativação mais recente no cache de atividade', async () => {
        const userId = crypto.randomUUID();
        const suspendedAt = new Date('2026-12-20T12:00:00.000Z');
        const reactivatedAt = new Date('2026-12-20T12:00:05.000Z');

        await provider.markUserActiveInCache(userId, reactivatedAt);
        await provider.markUserRevokedInCache(userId, suspendedAt);

        expect(store.get(`user-active:${userId}`)).toBe(`1:${reactivatedAt.getTime()}`);
        expect(await provider.isUserActive(userId)).toBe(true);
    });

    it('uma suspensão mais recente deve prevalecer sobre a reativação mais antiga', async () => {
        const userId = crypto.randomUUID();
        const reactivatedAt = new Date('2026-12-20T12:00:00.000Z');
        const suspendedAt = new Date('2026-12-20T12:00:05.000Z');

        await provider.markUserActiveInCache(userId, reactivatedAt);
        await provider.markUserRevokedInCache(userId, suspendedAt);

        expect(store.get(`user-active:${userId}`)).toBe(`0:${suspendedAt.getTime()}`);
        expect(await provider.isUserActive(userId)).toBe(false);
    });

    it('FAIL-OPEN: quando o Redis falhar, deve consultar o Postgres diretamente', async () => {
        const userId = crypto.randomUUID();
        vi.mocked(cache.get).mockRejectedValueOnce(new Error('Redis offline'));
        vi.mocked(cache.set).mockRejectedValueOnce(new Error('Redis offline'));
        vi.mocked(userRepository.isUserActive).mockResolvedValueOnce(false);

        expect(await provider.isUserActive(userId)).toBe(false);
        expect(userRepository.isUserActive).toHaveBeenCalledWith(userId);
    });
});

describe('[UNIT TEST]: Bloco 2 - ensureAuthenticatedMiddleware (Conta Suspensa)', () => {
    it('deve barrar com 401 imediatamente quando a conta estiver inativa/suspensa', async () => {
        const tokenProvider = {
            verify: vi.fn().mockReturnValue({ sub: 'user-suspenso', sid: 'sess-1', iat: Math.floor(Date.now() / 1000) }),
        } as unknown as ITokenProvider;

        const revocationProvider: IUserSessionsRevocationProvider = {
            getSessionValidationState: vi.fn().mockResolvedValue({
                isActive: false,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            }),
            getRevokedAt: vi.fn().mockResolvedValue(null),
            revokeAllTokens: vi.fn(),
            invalidateRevokedAtCache: vi.fn(),
            markUserRevokedInCache: vi.fn(),
            revokeSession: vi.fn(),
            isSessionRevoked: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn().mockResolvedValue(false),
            markUserActiveInCache: vi.fn(),
        };

        const middleware = ensureAuthenticatedMiddleware(tokenProvider, revocationProvider);
        const req = { headers: { authorization: 'Bearer valid.jwt.token' } } as unknown as Request;
        const next = vi.fn();

        await expect(middleware(req, {} as Response, next)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
        });
        expect(next).not.toHaveBeenCalled();
    });
});

describe('[UNIT TEST]: Bloco 2 - AuthenticationService (Bloqueio de Conta Suspensa)', () => {
    let usersById: Map<string, User>;
    let refreshTokensByHash: Map<string, RefreshToken>;
    let userRepository: IUsersRepository;
    let refreshTokenRepository: IRefreshTokensRepository;
    let loginAttemptsRepository: ILoginAttemptsRepository;
    let hashProvider: IHashProvider;
    let tokenProvider: ITokenProvider;
    let geolocationProvider: IGeolocationProvider;
    let userAgentProvider: IUserAgentProvider;
    let userSessionRevocationProvider: IUserSessionsRevocationProvider;
    let authRateLimiter: IAuthRateLimiter;
    let refreshGraceCacheProvider: IRefreshGraceCacheProvider;
    let userBackupCodesRepository: IUserBackupCodesRepository;
    let trustedDevicesRepository: ITrustedDevicesRepository;
    let totpProvider: ITotpProvider;
    let twoFactorStateProvider: ITwoFactorStateProvider;
    let mailProvider: IMailProvider;
    let authService: AuthenticationService;

    beforeEach(() => {
        vi.clearAllMocks();
        usersById = new Map<string, User>();
        refreshTokensByHash = new Map<string, RefreshToken>();

        userRepository = {
            checkDepartmentsExist: vi.fn(),
            getDepartmentsPermissionCodes: vi.fn(),
            findMany: vi.fn(),
            findByEmail: vi.fn(async (email) => [...usersById.values()].find((u) => u.email === email) ?? null),
            findById: vi.fn(async (id) => usersById.get(id) ?? null),
            findByIdForUpdate: vi.fn(async (id) => usersById.get(id) ?? null),
            create: vi.fn(),
            update: vi.fn(),
            updateAvatar: vi.fn(),
            updateProfessionalCouncilDocument: vi.fn(),
            delete: vi.fn(),
            isUserSuperAdmin: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn(async (id) => usersById.get(id)?.isActive ?? false),
            updateStatus: vi.fn(),
            getTokensRevokedAt: vi.fn().mockResolvedValue(null),
            setTokensRevokedAt: vi.fn().mockResolvedValue(undefined),
            updatePassword: vi.fn(),
            updateLastLogin: vi.fn().mockResolvedValue(undefined),
            confirmEmail: vi.fn().mockResolvedValue(true),
            updateTwoFactor: vi.fn(),
            enableTwoFactorIfDisabled: vi.fn(),
            transaction: vi.fn(async (fn) => fn(undefined as unknown as TransactionClient)),
            getAuthSecurityState: vi.fn(async (id) => {
                const u = usersById.get(id);
                return u ? { isActive: u.isActive, tokensRevokedAt: u.tokensRevokedAt, isEmailConfirmed: u.isEmailConfirmed } : null;
            }),
        };

        refreshTokenRepository = {
            create: vi.fn().mockResolvedValue(crypto.randomUUID()),
            findById: vi.fn(async (id) => [...refreshTokensByHash.values()].find((t) => t.id === id) ?? null),
            findByTokenHash: vi.fn(async (hash) => refreshTokensByHash.get(hash) ?? null),
            findActiveByUserId: vi.fn().mockResolvedValue([]),
            revokeToken: vi.fn().mockResolvedValue(true),
            revokeAllTokensByUser: vi.fn().mockResolvedValue(undefined),
            deleteExpiredOrOldRevoked: vi.fn(),
            transaction: vi.fn(async (fn) => fn(undefined as unknown as TransactionClient)),
            findByTokenHashForUpdate: vi.fn(async (hash) => refreshTokensByHash.get(hash) ?? null),
            revokeOldestActiveSessionsBeyondLimit: vi.fn().mockResolvedValue([]),
        };

        loginAttemptsRepository = {
            generateAttempt: vi.fn().mockResolvedValue(null),
            findByUserId: vi.fn(),
            anonymizeByUser: vi.fn(),
            deleteOlderThan: vi.fn(),
        };

        hashProvider = {
            hash: vi.fn().mockResolvedValue('new-hash'),
            compare: vi.fn().mockResolvedValue(true),
        };

        tokenProvider = {
            generate: vi.fn().mockReturnValue('new-access-token'),
            generatePasswordResetToken: vi.fn().mockReturnValue('reset.jwt.token'),
            generateEmailConfirmationToken: vi.fn(),
            verify: vi.fn(),
            verifyPasswordResetToken: vi.fn((_token) => ({ sub: [...usersById.keys()][0] })),
            verifyEmailConfirmationToken: vi.fn(),
            decode: vi.fn(() => ({ sub: [...usersById.keys()][0] })),
        };

        geolocationProvider = {
            lookup: vi.fn().mockReturnValue({ city: null, region: null, country: null }),
        };

        userAgentProvider = {
            parse: vi.fn().mockReturnValue({ browser: 'Chrome', os: 'Windows', deviceType: 'desktop' }),
        };

        userSessionRevocationProvider = {
            getRevokedAt: vi.fn().mockResolvedValue(null),
            revokeAllTokens: vi.fn().mockResolvedValue(undefined),
            invalidateRevokedAtCache: vi.fn().mockResolvedValue(undefined),
            markUserRevokedInCache: vi.fn().mockResolvedValue(undefined),
            revokeSession: vi.fn().mockResolvedValue(undefined),
            isSessionRevoked: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn(async (userId) => usersById.get(userId)?.isActive ?? false),
            markUserActiveInCache: vi.fn().mockResolvedValue(undefined),
            getSessionValidationState: vi.fn(async (userId) => ({
                isActive: usersById.get(userId)?.isActive ?? false,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: usersById.get(userId)?.isEmailConfirmed ?? true,
            })),
        };

        authRateLimiter = {
            resetLoginLimits: vi.fn().mockResolvedValue(undefined),
        };

        refreshGraceCacheProvider = {
            get: vi.fn().mockResolvedValue(null),
            set: vi.fn().mockResolvedValue(undefined),
            del: vi.fn().mockResolvedValue(undefined),
        };

        userBackupCodesRepository = {
            replaceForUser: vi.fn(),
            consumeByHash: vi.fn().mockResolvedValue(false),
            consumeByAnyHash: vi.fn().mockResolvedValue(false),
            countRemaining: vi.fn().mockResolvedValue(0),
            deleteAllByUser: vi.fn(),
        };

        trustedDevicesRepository = {
            create: vi.fn(),
            findValidByTokenHash: vi.fn().mockResolvedValue(null),
            touchLastUsed: vi.fn(),
            findActiveByUserId: vi.fn().mockResolvedValue([]),
            revokeById: vi.fn(),
            revokeAllByUser: vi.fn().mockResolvedValue(undefined),
            deleteExpiredOrOldRevoked: vi.fn(),
            revokeOldestActiveDevicesBeyondLimit: vi.fn().mockResolvedValue(0),
        };

        totpProvider = {
            generateSecret: vi.fn(),
            verifyCode: vi.fn().mockReturnValue(100),
            encryptSecret: vi.fn(),
            decryptSecret: vi.fn().mockReturnValue('BASE32SECRET'),
            generateBackupCodes: vi.fn(),
            hashBackupCode: vi.fn(),
            hashBackupCodeCandidates: vi.fn().mockReturnValue([]),
        };

        twoFactorStateProvider = {
            savePendingSetup: vi.fn(),
            getPendingSetup: vi.fn(),
            deletePendingSetup: vi.fn(),
            saveLoginChallenge: vi.fn(),
            getLoginChallenge: vi.fn(),
            incrementChallengeAttempts: vi.fn().mockResolvedValue(1),
            consumeLoginChallenge: vi.fn().mockResolvedValue(true),
            deleteLoginChallenge: vi.fn().mockResolvedValue(undefined),
            tryMarkTotpCounterUsed: vi.fn().mockResolvedValue(true),
            releaseTotpCounterUsed: vi.fn().mockResolvedValue(undefined),
            reserveUserTwoFactorAttempt: vi.fn().mockResolvedValue({ attempts: 1, locked: false, shouldSendAlert: false }),
            lockUserTwoFactor: vi.fn().mockResolvedValue({ shouldSendAlert: false }),
            resetUserTwoFactorFailures: vi.fn().mockResolvedValue(undefined),
        };

        mailProvider = {
            sendMail: vi.fn().mockResolvedValue(undefined),
        };

        authService = new AuthenticationService({
            userRepository,
            refreshTokenRepository,
            loginAttemptsRepository,
            hashProvider,
            tokenProvider,
            geolocationProvider,
            userAgentProvider,
            userSessionRevocationProvider,
            authRateLimiter,
            refreshGraceCacheProvider,
            userBackupCodesRepository,
            trustedDevicesRepository,
            totpProvider,
            twoFactorStateProvider,
            mailProvider,
        });
    });

    it('loginUser: deve retornar 401 se senha errada (sem vazar suspensão) e 403 se senha correta em conta suspensa', async () => {
        const suspended = makeUser({ isActive: false });
        usersById.set(suspended.id, suspended);

        vi.mocked(hashProvider.compare).mockResolvedValueOnce(false);
        await expect(authService.loginUser({ email: suspended.email, password: 'wrong' }, IP, USER_AGENT)).rejects.toMatchObject({
            statusCode: 401,
            message: 'E-mail ou senha inválidos.',
        });

        vi.mocked(hashProvider.compare).mockResolvedValueOnce(true);
        await expect(authService.loginUser({ email: suspended.email, password: 'correct' }, IP, USER_AGENT)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Sua conta está suspensa. Entre em contato com o administrador.',
        });
        expect(loginAttemptsRepository.generateAttempt).toHaveBeenCalledTimes(2);
    });

    it('verifyTwoFactorLogin: deve deletar o challenge e rejeitar com 403 se a conta for suspensa entre o login e o 2FA', async () => {
        const suspended = makeUser({ isActive: false, isTwoFactorEnabled: true, totpSecret: 'enc-secret' });
        usersById.set(suspended.id, suspended);

        const rawChallenge = 'a'.repeat(64);
        vi.mocked(twoFactorStateProvider.getLoginChallenge).mockResolvedValueOnce({
            userId: suspended.id,
            rememberMe: true,
            createdAt: Date.now(),
            passwordFingerprint: hashToken(suspended.passwordHash),
        });

        await expect(authService.verifyTwoFactorLogin({ challengeToken: rawChallenge, code: '123456', trustDevice: false }, IP, USER_AGENT)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Sua conta está suspensa. Entre em contato com o administrador.',
        });
        expect(twoFactorStateProvider.deleteLoginChallenge).toHaveBeenCalledWith(hashToken(rawChallenge));
        expect(totpProvider.verifyCode).not.toHaveBeenCalled();
    });

    it('refresh: deve retornar 401 tanto em rotação normal quanto no grace period para conta suspensa', async () => {
        const suspended = makeUser({ isActive: false });
        usersById.set(suspended.id, suspended);

        // 1. Token ainda ativo no banco, mas conta foi suspensa
        const activeRt = 'raw-active-rt';
        refreshTokensByHash.set(hashToken(activeRt), makeRefreshToken(suspended.id, activeRt));
        await expect(authService.refresh(activeRt, IP, USER_AGENT)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
        });

        // 2. Token já rotacionado dentro do grace period, mas conta foi suspensa
        const graceRt = 'raw-grace-rt';
        refreshTokensByHash.set(hashToken(graceRt), makeRefreshToken(suspended.id, graceRt, { revokedAt: new Date() }));
        await expect(authService.refresh(graceRt, IP, USER_AGENT)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
        });
        expect(refreshGraceCacheProvider.del).toHaveBeenCalledWith(hashToken(graceRt));
    });

    it('SEGURANÇA (anti-oráculo): resetPassword deve retornar 401 para token forjado de conta suspensa e só retornar 403 com assinatura criptográfica válida', async () => {
        const suspended = makeUser({ isActive: false });
        usersById.set(suspended.id, suspended);

        await authService.createResetPassword(suspended.email);
        expect(mailProvider.sendMail).not.toHaveBeenCalled();

        // 1. Token forjado (assinatura inválida): não pode revelar que a conta está suspensa
        vi.mocked(tokenProvider.verifyPasswordResetToken).mockImplementationOnce(() => {
            throw new Error('invalid signature');
        });
        await expect(authService.resetPassword('forged.jwt.token', 'NovaSenha@123')).rejects.toMatchObject({
            statusCode: 401,
            message: 'Token inválido e/ou expirado. Faça uma nova solicitação de token.',
        });

        // 2. Token com assinatura válida: revela 403 e bloqueia a redefinição
        await expect(authService.resetPassword('valid.jwt.token', 'NovaSenha@123')).rejects.toMatchObject({
            statusCode: 403,
            message: 'Sua conta está suspensa. Entre em contato com o administrador.',
        });
        expect(userRepository.updatePassword).not.toHaveBeenCalled();
    });
});
