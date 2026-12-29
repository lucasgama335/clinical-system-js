import { AppError } from '@/common/exceptions/AppError';
import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import * as Sentry from '@sentry/node';
import * as OTPAuth from 'otpauth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IAuthRateLimiter } from '../authentication.limiters';
import { AuthenticationService } from '../authentication.service';
import { GraceRotationEntry, IRefreshGraceCacheProvider } from '../providers/refresh-grace-cache.provider';
import { OtpAuthTotpProvider } from '../providers/totp.provider';
import { ITwoFactorStateProvider, TwoFactorChallengeState } from '../providers/two-factor-state.provider';
import { AuthenticateUserDTO } from '../schemas/authentication.schemas';
import { InMemoryLoginAttemptsRepository } from './repositories/in-memory-login-attempts.repository';
import { InMemoryRefreshTokensRepository } from './repositories/in-memory-refresh-tokens.repository';
import { InMemoryTrustedDevicesRepository } from './repositories/in-memory-trusted-devices.repository';
import { InMemoryUserBackupCodesRepository } from './repositories/in-memory-user-backup-codes.repository';

const IP = '203.0.113.10';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const LOCATION_INFO = { city: 'São Paulo', region: 'SP', country: 'BR' };
const DEVICE_INFO = { browser: 'Chrome', os: 'Windows', deviceType: 'desktop' };
const loginDTO: AuthenticateUserDTO = { email: 'ghost@example.com', password: 'password123' };

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

describe('AuthenticationService', () => {
    let authenticationService: AuthenticationService;

    let usersRepository: InMemoryUsersRepository;
    let refreshTokensRepository: InMemoryRefreshTokensRepository;
    let loginAttemptsRepository: InMemoryLoginAttemptsRepository;
    let userBackupCodesRepository: InMemoryUserBackupCodesRepository;
    let trustedDevicesRepository: InMemoryTrustedDevicesRepository;

    let hashProvider: IHashProvider;
    let tokenProvider: ITokenProvider;
    let geolocationProvider: IGeolocationProvider;
    let userAgentProvider: IUserAgentProvider;
    let userSessionsRevocationProvider: IUserSessionsRevocationProvider;
    let authRateLimiter: IAuthRateLimiter;
    let refreshGraceCacheProvider: IRefreshGraceCacheProvider;
    let graceCacheStore: Map<string, GraceRotationEntry>;
    let totpProvider: OtpAuthTotpProvider;
    let twoFactorStateProvider: ITwoFactorStateProvider;
    let mailProvider: IMailProvider;
    let userEmailConfirmationProvider: IUserEmailConfirmationProvider;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;

    beforeEach(() => {
        usersRepository = new InMemoryUsersRepository();
        refreshTokensRepository = new InMemoryRefreshTokensRepository();
        loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        userBackupCodesRepository = new InMemoryUserBackupCodesRepository();
        trustedDevicesRepository = new InMemoryTrustedDevicesRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);

        graceCacheStore = new Map<string, GraceRotationEntry>();
        refreshGraceCacheProvider = {
            get: vi.fn(async (key: string) => graceCacheStore.get(key) ?? null),
            set: vi.fn(async (key: string, entry: GraceRotationEntry) => {
                graceCacheStore.set(key, entry);
            }),
            del: vi.fn(async (key: string) => {
                graceCacheStore.delete(key);
            }),
        };

        vi.spyOn(usersRepository, 'isUserActive').mockImplementation(async (userId: string) => {
            const user = await usersRepository.findById(userId);
            return user ? user.isActive : true;
        });

        totpProvider = new OtpAuthTotpProvider();
        const pendingSetups = new Map<string, string>();
        const loginChallenges = new Map<string, TwoFactorChallengeState>();
        const challengeAttempts = new Map<string, number>();
        const usedTotpCounters = new Set<string>();
        const userTwoFactorFailures = new Map<string, number>();
        const userTwoFactorLocks = new Set<string>();
        const userTwoFactorAlertsSent = new Set<string>();

        twoFactorStateProvider = {
            savePendingSetup: vi.fn(async (userId: string, secret: string) => {
                pendingSetups.set(userId, secret);
            }),
            getPendingSetup: vi.fn(async (userId: string) => pendingSetups.get(userId) ?? null),
            deletePendingSetup: vi.fn(async (userId: string) => {
                pendingSetups.delete(userId);
            }),
            saveLoginChallenge: vi.fn(async (hash: string, state: TwoFactorChallengeState) => {
                loginChallenges.set(hash, state);
                challengeAttempts.delete(hash);
            }),
            getLoginChallenge: vi.fn(async (hash: string) => loginChallenges.get(hash) ?? null),
            incrementChallengeAttempts: vi.fn(async (hash: string) => {
                const next = (challengeAttempts.get(hash) ?? 0) + 1;
                challengeAttempts.set(hash, next);
                return next;
            }),
            consumeLoginChallenge: vi.fn(async (hash: string) => {
                const existed = loginChallenges.delete(hash);
                challengeAttempts.delete(hash);
                return existed;
            }),
            deleteLoginChallenge: vi.fn(async (hash: string) => {
                loginChallenges.delete(hash);
                challengeAttempts.delete(hash);
            }),
            tryMarkTotpCounterUsed: vi.fn(async (userId: string, counter: number) => {
                const key = `${userId}:${counter}`;
                if (usedTotpCounters.has(key)) return false;
                usedTotpCounters.add(key);
                return true;
            }),
            releaseTotpCounterUsed: vi.fn(async (userId: string, counter: number) => {
                usedTotpCounters.delete(`${userId}:${counter}`);
            }),
            reserveUserTwoFactorAttempt: vi.fn(async (userId: string, maxFailures: number) => {
                if (userTwoFactorLocks.has(userId)) {
                    return { attempts: -1, locked: true, shouldSendAlert: false };
                }

                const attempts = (userTwoFactorFailures.get(userId) ?? 0) + 1;
                userTwoFactorFailures.set(userId, attempts);

                if (attempts > maxFailures) {
                    userTwoFactorLocks.add(userId);
                    const shouldSendAlert = !userTwoFactorAlertsSent.has(userId);
                    userTwoFactorAlertsSent.add(userId);
                    return { attempts, locked: true, shouldSendAlert };
                }

                return { attempts, locked: false, shouldSendAlert: false };
            }),
            lockUserTwoFactor: vi.fn(async (userId: string) => {
                userTwoFactorLocks.add(userId);
                const shouldSendAlert = !userTwoFactorAlertsSent.has(userId);
                userTwoFactorAlertsSent.add(userId);
                return { shouldSendAlert };
            }),
            resetUserTwoFactorFailures: vi.fn(async (userId: string) => {
                userTwoFactorFailures.delete(userId);
                userTwoFactorLocks.delete(userId);
            }),
        };

        hashProvider = {
            hash: vi.fn(),
            compare: vi.fn(),
        };
        tokenProvider = {
            decode: vi.fn(),
            verify: vi.fn(),
            generate: vi.fn(),
            generateEmailConfirmationToken: vi.fn(),
            generatePasswordResetToken: vi.fn(),
            verifyEmailConfirmationToken: vi.fn(),
            verifyPasswordResetToken: vi.fn(),
        };
        geolocationProvider = {
            lookup: vi.fn().mockReturnValue(LOCATION_INFO),
        };
        userAgentProvider = {
            parse: vi.fn().mockReturnValue(DEVICE_INFO),
        };
        userSessionsRevocationProvider = {
            getSessionValidationState: vi.fn().mockResolvedValue({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            }),
            getRevokedAt: vi.fn().mockResolvedValue(null),
            revokeAllTokens: vi.fn().mockResolvedValue(undefined),
            invalidateRevokedAtCache: vi.fn().mockResolvedValue(undefined),
            markTokensRevokedInCache: vi.fn().mockResolvedValue(undefined),
            markUserRevokedInCache: vi.fn().mockResolvedValue(undefined),
            revokeSession: vi.fn().mockResolvedValue(undefined),
            isSessionRevoked: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn(async () => true),
            markUserActiveInCache: vi.fn().mockResolvedValue(undefined),
        };
        authRateLimiter = {
            resetLoginLimits: vi.fn(),
        };

        mailProvider = {
            sendMail: vi.fn().mockResolvedValue(undefined),
        };

        userEmailConfirmationProvider = {
            getStatus: vi.fn().mockResolvedValue('confirmed'),
            invalidate: vi.fn().mockResolvedValue(undefined),
        };

        authenticationService = new AuthenticationService({
            userRepository: usersRepository,
            refreshTokenRepository: refreshTokensRepository,
            loginAttemptsRepository,
            hashProvider,
            tokenProvider,
            geolocationProvider,
            userAgentProvider,
            userSessionRevocationProvider: userSessionsRevocationProvider,
            authRateLimiter,
            refreshGraceCacheProvider,
            userBackupCodesRepository,
            trustedDevicesRepository,
            totpProvider,
            twoFactorStateProvider,
            mailProvider,
            userEmailConfirmationProvider,
            auditLogger: auditLogsService,
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('[method]: #loginUser', () => {
        it('deve consultar geolocalização e dispositivo mesmo quando o usuário não existe', async () => {
            const spyGeo = vi.spyOn(geolocationProvider, 'lookup');
            const spyUserAgent = vi.spyOn(userAgentProvider, 'parse');

            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toThrow(AppError);
            expect(spyGeo).toHaveBeenCalledWith(IP);
            expect(spyUserAgent).toHaveBeenCalledWith(USER_AGENT);
        });

        it('deve comparar contra o DUMMY_HASH (mitigação de timing attack) quando o usuário não existe', async () => {
            const spyHash = vi.spyOn(hashProvider, 'compare');
            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toThrow(AppError);
            expect(spyHash).toHaveBeenCalledWith(loginDTO.password, env.DUMMY_HASH);
        });

        it('deve registrar tentativa de falha (incluindo browser) e lançar 401 quando o usuário não existe', async () => {
            const spyLoginAttempt = vi.spyOn(loginAttemptsRepository, 'generateAttempt');
            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toThrow(AppError);
            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'E-mail ou senha inválidos.',
            });
            expect(spyLoginAttempt).toHaveBeenCalledWith(
                'fail',
                IP,
                LOCATION_INFO.city,
                LOCATION_INFO.region,
                LOCATION_INFO.country,
                DEVICE_INFO.os,
                DEVICE_INFO.deviceType,
                'ghost@example.com',
                undefined,
                DEVICE_INFO.browser,
            );
        });

        it('deve registrar tentativa de falha e lançar 401 quando a senha está incorreta', async () => {
            const createdUser = await usersRepository.create({ firstName: 'Jhon', lastName: 'Doe', email: 'ghost@example.com', passwordHash: 'any-password' });

            await expect(authenticationService.loginUser({ email: createdUser.email, password: 'wrong-password' }, IP, USER_AGENT)).rejects.toThrow(AppError);
            await expect(authenticationService.loginUser({ email: createdUser.email, password: 'wrong-password' }, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'E-mail ou senha inválidos.',
            });
        });

        it('deve usar a mesma mensagem de erro para usuário inexistente e senha errada (anti user-enumeration)', async () => {
            const createdUser = await usersRepository.create({ firstName: 'Jhon', lastName: 'Doe', email: 'test@example.com', passwordHash: 'any-password' });

            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toThrow(AppError);
            await expect(authenticationService.loginUser(loginDTO, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'E-mail ou senha inválidos.',
            });

            await expect(authenticationService.loginUser({ email: createdUser.email, password: 'wrong-password' }, IP, USER_AGENT)).rejects.toThrow(AppError);
            await expect(authenticationService.loginUser({ email: createdUser.email, password: 'wrong-password' }, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'E-mail ou senha inválidos.',
            });
        });

        it('deve permitir login em modo restrito (isEmailConfirmed = false) para o usuário conseguir solicitar reenvio autenticado', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('restricted-access-token');

            const result = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password' }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(false);
            if (result.requiresTwoFactor) throw new Error('Esperava login direto sem 2FA');

            expect(result.accessToken).toBe('restricted-access-token');
            expect(result.user.isEmailConfirmed).toBe(false);
            expect(loginAttemptsRepository.items).toHaveLength(1);
            expect(loginAttemptsRepository.items[0].status).toBe('success');
        });

        it('deve efetuar login com sucesso: gerar tokens, persistir browser, atualizar lastLogin, registrar sucesso e resetar rate limit', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-token-123');
            const spyTokenGenerate = vi.spyOn(tokenProvider, 'generate');
            const spyRefreshTokenRepository = vi.spyOn(refreshTokensRepository, 'create');
            const spyUsersRepository = vi.spyOn(usersRepository, 'updateLastLogin');
            const spyLoginAttemptsRepository = vi.spyOn(loginAttemptsRepository, 'generateAttempt');
            const spyAuthRateLimiter = vi.spyOn(authRateLimiter, 'resetLoginLimits');

            const result = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password' }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(false);
            if (result.requiresTwoFactor) throw new Error('Esperava login direto sem 2FA');

            expect(spyTokenGenerate).toHaveBeenCalledWith(createdUser.id, expect.any(String));
            expect(spyRefreshTokenRepository).toHaveBeenCalledWith(
                createdUser.id,
                expect.any(String),
                expect.any(Date),
                IP,
                LOCATION_INFO.city,
                LOCATION_INFO.region,
                LOCATION_INFO.country,
                DEVICE_INFO.os,
                DEVICE_INFO.deviceType,
                expect.anything(),
                true,
                DEVICE_INFO.browser,
            );
            expect(refreshTokensRepository.items[0].browser).toBe(DEVICE_INFO.browser);
            expect(spyUsersRepository).toHaveBeenCalledWith(createdUser.id, expect.any(Date));
            expect(spyLoginAttemptsRepository).toHaveBeenCalledWith(
                'success',
                IP,
                LOCATION_INFO.city,
                LOCATION_INFO.region,
                LOCATION_INFO.country,
                DEVICE_INFO.os,
                DEVICE_INFO.deviceType,
                createdUser.email,
                createdUser.id,
                DEVICE_INFO.browser,
            );
            expect(loginAttemptsRepository.items[0].browser).toBe(DEVICE_INFO.browser);
            expect(spyAuthRateLimiter).toHaveBeenCalledWith(IP, createdUser.email);
            expect(result.accessToken).toBe('access-token-123');
            expect(result.refreshToken).toEqual(expect.any(String));
            expect(result.refreshTokenExpiresAt).toBeInstanceOf(Date);
        });

        it('não deve incluir passwordHash nem totpSecret no usuário retornado após login', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const result = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password' }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(false);
            if (result.requiresTwoFactor) throw new Error('Esperava login direto sem 2FA');

            expect(result.user).not.toHaveProperty('passwordHash');
            expect(result.user).not.toHaveProperty('totpSecret');
        });

        it('deve calcular refreshTokenExpiresAt como REFRESH_TOKEN_EXPIRES_AT dias a partir de agora', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const result = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password' }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(false);
            if (result.requiresTwoFactor) throw new Error('Esperava login direto sem 2FA');

            const expected = new Date(now);
            expected.setDate(expected.getDate() + env.REFRESH_TOKEN_EXPIRES_AT);
            expect(result.refreshTokenExpiresAt).toEqual(expected);
            expect(result.isPersistent).toBe(true);
        });

        it('deve criar sessão efêmera (isPersistent = false) com expiração curta em horas quando rememberMe for false', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const result = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password', rememberMe: false }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(false);
            if (result.requiresTwoFactor) throw new Error('Esperava login direto sem 2FA');

            const expected = new Date(now);
            expected.setHours(expected.getHours() + env.EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS);
            expect(result.isPersistent).toBe(false);
            expect(result.refreshTokenExpiresAt).toEqual(expected);
            expect(refreshTokensRepository.items[0].isPersistent).toBe(false);
        });
    });

    describe('[method]: #loginUser & #verifyTwoFactorLogin (2FA)', () => {
        async function createUserWithTwoFactor() {
            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const { secretBase32 } = totpProvider.generateSecret(user.email);
            const encryptedSecret = totpProvider.encryptSecret(secretBase32, user.id);
            await usersRepository.updateTwoFactor(user.id, encryptedSecret, true);
            return { user, secretBase32 };
        }

        function generateValidOtp(secretBase32: string): string {
            return new OTPAuth.TOTP({
                algorithm: 'SHA1',
                digits: 6,
                period: 30,
                secret: OTPAuth.Secret.fromBase32(secretBase32),
            }).generate();
        }

        it('SEGURANÇA: deve bloquear 2FA da conta (429), auditar e enviar 1 alerta por e-mail ao atingir 10 falhas distribuídas em múltiplos challenges', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            // Rodada 1: 5 falhas no 1º challenge -> invalida o 1º challenge (401 na 5ª)
            const login1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!login1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            for (let i = 0; i < 4; i++) {
                await expect(
                    authenticationService.verifyTwoFactorLogin({ challengeToken: login1.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
                ).rejects.toMatchObject({ statusCode: 400 });
            }
            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: login1.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({ statusCode: 401 });

            // Rodada 2: novo login gera 2º challenge -> mais 5 falhas (total 10) -> bloqueia a conta (429) e alerta por e-mail
            const login2 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!login2.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            for (let i = 0; i < 4; i++) {
                await expect(
                    authenticationService.verifyTwoFactorLogin({ challengeToken: login2.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
                ).rejects.toMatchObject({ statusCode: 400 });
            }
            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: login2.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({ statusCode: 429 });

            expect(mailProvider.sendMail).toHaveBeenCalledTimes(1);
            expect(mailProvider.sendMail).toHaveBeenCalledWith(
                user.email,
                'Alerta de Segurança — Tentativas inválidas de verificação em dois fatores',
                undefined,
                {
                    template: {
                        name: 'auth-two-factor-lockout',
                        data: {
                            name: `${user.firstName} ${user.lastName}`.trim(),
                            ipAddress: IP,
                        },
                    },
                },
            );
            expect(auditLogsRepository.items.some((log) => log.action === AUDIT_ACTIONS.AUTH_2FA_LOCKED && log.subjectId === user.id)).toBe(true);

            // Rodada 3: mesmo com código TOTP válido em novo challenge, conta bloqueada é barrada com 429 sem disparar novo e-mail
            const login3 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!login3.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const validOtp = generateValidOtp(secretBase32);
            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: login3.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({ statusCode: 429 });
            expect(mailProvider.sendMail).toHaveBeenCalledTimes(1);
        });

        it('deve exigir 2FA e emitir challengeToken sem criar sessão quando usuário tem 2FA ativo e sem dispositivo confiável', async () => {
            const { user } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const result = await authenticationService.loginUser({ email: user.email, password: 'any-password', rememberMe: false }, IP, USER_AGENT);

            expect(result.requiresTwoFactor).toBe(true);
            if (!result.requiresTwoFactor) throw new Error('Esperava challenge 2FA');
            expect(result.challengeToken).toBeTypeOf('string');
            expect(refreshTokensRepository.items).toHaveLength(0);
            expect(authRateLimiter.resetLoginLimits).not.toHaveBeenCalled();
        });

        it('deve concluir login via TOTP, emitir trustedDevice por 30 dias e pular 2FA no próximo login', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-after-2fa');

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password', rememberMe: true }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const validOtp = generateValidOtp(secretBase32);
            const step2 = await authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: true }, IP, USER_AGENT);

            expect(step2.accessToken).toBe('access-after-2fa');
            expect(step2.trustedDeviceToken).toBeTypeOf('string');
            expect(step2.trustedDeviceExpiresAt).toBeInstanceOf(Date);
            expect(step2.user).not.toHaveProperty('totpSecret');
            expect(refreshTokensRepository.items).toHaveLength(1);
            expect(trustedDevicesRepository.items).toHaveLength(1);

            const nextLogin = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT, step2.trustedDeviceToken);
            expect(nextLogin.requiresTwoFactor).toBe(false);
        });

        it('ANTI-REPLAY: deve rejeitar reuso do mesmo código TOTP na mesma janela de tempo', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-after-2fa');

            const validOtp = generateValidOtp(secretBase32);

            const login1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!login1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');
            await authenticationService.verifyTwoFactorLogin({ challengeToken: login1.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT);

            const login2 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!login2.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: login2.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({
                statusCode: 400,
                message: 'Este código já foi utilizado. Aguarde a geração de um novo código.',
            });
        });

        it('deve permitir login com código de recuperação uma única vez e rejeitar reuso', async () => {
            const { user } = await createUserWithTwoFactor();
            const [recoveryCode] = totpProvider.generateBackupCodes(1);
            await userBackupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)]);
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-via-backup');

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const verified = await authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, recoveryCode, trustDevice: false }, IP, USER_AGENT);
            expect(verified.accessToken).toBe('access-via-backup');

            const step2 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step2.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: step2.challengeToken, recoveryCode, trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({
                statusCode: 400,
                message: 'Código de recuperação inválido ou já utilizado.',
            });
        });

        it('SEGURANÇA (rotação de chave 2FA): deve aceitar código de recuperação gerado com TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY no verifyTwoFactorLogin', async () => {
            const oldKey = '11111111111111111111111111111111';
            const newKey = '22222222222222222222222222222222';
            const oldTotpProvider = new OtpAuthTotpProvider({ primaryEncryptionKey: oldKey });
            const rotatingTotpProvider = new OtpAuthTotpProvider({ primaryEncryptionKey: newKey, previousEncryptionKey: oldKey });

            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const { secretBase32 } = oldTotpProvider.generateSecret(user.email);
            await usersRepository.updateTwoFactor(user.id, oldTotpProvider.encryptSecret(secretBase32, user.id), true);

            const [legacyRecoveryCode] = oldTotpProvider.generateBackupCodes(1);
            await userBackupCodesRepository.replaceForUser(user.id, [oldTotpProvider.hashBackupCode(user.id, legacyRecoveryCode)]);

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-after-key-rotation');

            const rotatingAuthService = new AuthenticationService({
                userRepository: usersRepository,
                refreshTokenRepository: refreshTokensRepository,
                loginAttemptsRepository,
                hashProvider,
                tokenProvider,
                geolocationProvider,
                userAgentProvider,
                userSessionRevocationProvider: userSessionsRevocationProvider,
                authRateLimiter,
                refreshGraceCacheProvider,
                userBackupCodesRepository,
                trustedDevicesRepository,
                totpProvider: rotatingTotpProvider,
                twoFactorStateProvider,
                mailProvider,
                userEmailConfirmationProvider,
                auditLogger: auditLogsService,
            });

            const step1 = await rotatingAuthService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const verified = await rotatingAuthService.verifyTwoFactorLogin(
                { challengeToken: step1.challengeToken, recoveryCode: legacyRecoveryCode, trustDevice: false },
                IP,
                USER_AGENT,
            );
            expect(verified.accessToken).toBe('access-after-key-rotation');
        });

        it('deve invalidar o challenge com 401 após 5 tentativas inválidas seguidas', async () => {
            const { user } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            for (let i = 0; i < 4; i++) {
                await expect(
                    authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
                ).rejects.toMatchObject({ statusCode: 400 });
            }

            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({
                statusCode: 401,
                message: 'Muitas tentativas inválidas. Faça login novamente.',
            });
        });

        it('deve lançar 401 quando o challengeToken for inexistente ou expirado', async () => {
            await expect(authenticationService.verifyTwoFactorLogin({ challengeToken: 'a'.repeat(64), code: '123456', trustDevice: false }, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão de verificação expirada ou inválida. Faça login novamente.',
            });
        });

        it('SEGURANÇA: deve invalidar challengeToken pendente se o usuário redefinir/trocar a senha antes da conclusão do 2FA', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'old-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            await usersRepository.updatePassword(user.id, 'brand-new-argon2-hash');

            const validOtp = generateValidOtp(secretBase32);
            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão de verificação expirada ou inválida. Faça login novamente.',
            });
            expect(refreshTokensRepository.items).toHaveLength(0);
        });

        it('SEGURANÇA: deve invalidar challengeToken pendente se houver revogação global de sessões (logout-all) após emissão do challenge', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValue(new Date(Date.now() + 100));

            const validOtp = generateValidOtp(secretBase32);
            await expect(
                authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT),
            ).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão de verificação expirada ou inválida. Faça login novamente.',
            });
            expect(refreshTokensRepository.items).toHaveLength(0);
        });

        it('CONCORRÊNCIA: deve bloquear rajada paralela acima de 5 tentativas no mesmo challengeToken', async () => {
            const { user } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const results = await Promise.allSettled(
                Array.from({ length: 10 }, () =>
                    authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: '000000', trustDevice: false }, IP, USER_AGENT),
                ),
            );

            const rejectedStatuses = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason.statusCode);
            expect(rejectedStatuses).toHaveLength(10);
            expect(rejectedStatuses.filter((s) => s === 400)).toHaveLength(4);
            expect(rejectedStatuses.filter((s) => s === 401)).toHaveLength(6);
            expect(loginAttemptsRepository.items).toHaveLength(5);
        });

        it('CONCORRÊNCIA: deve emitir apenas 1 sessão se duas requisições paralelas enviarem o mesmo código TOTP válido', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-after-2fa');

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const validOtp = generateValidOtp(secretBase32);
            const results = await Promise.allSettled([
                authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: true }, IP, USER_AGENT),
                authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: true }, IP, USER_AGENT),
            ]);

            const fulfilled = results.filter((r) => r.status === 'fulfilled');
            const rejected = results.filter((r) => r.status === 'rejected');

            expect(fulfilled).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            expect(refreshTokensRepository.items).toHaveLength(1);
            expect(trustedDevicesRepository.items).toHaveLength(1);
        });

        it('deve permitir concluir o 2FA mesmo com isEmailConfirmed = false (ex: após alteração administrativa de e-mail)', async () => {
            const { user, secretBase32 } = await createUserWithTwoFactor();
            await usersRepository.update(user.id, { isEmailConfirmed: false });
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('restricted-2fa-access');

            const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
            if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

            const validOtp = generateValidOtp(secretBase32);
            const step2 = await authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: validOtp, trustDevice: false }, IP, USER_AGENT);

            expect(step2.accessToken).toBe('restricted-2fa-access');
            expect(step2.user.isEmailConfirmed).toBe(false);
        });

        it('CONCORRÊNCIA: rajada de 25 requisições paralelas em 5 challenges ativos deve executar no máximo 10 verificações TOTP e disparar apenas 1 alerta/auditoria', async () => {
            const { user } = await createUserWithTwoFactor();
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            const verifyCodeSpy = vi.spyOn(totpProvider, 'verifyCode');

            // Gera 5 challenges válidos (teto de loginEmail)
            const challenges: string[] = [];
            for (let i = 0; i < 5; i++) {
                const login = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
                if (!login.requiresTwoFactor) throw new Error('Esperava challenge 2FA');
                challenges.push(login.challengeToken);
            }

            // Dispara 25 tentativas em paralelo (5 por challenge)
            const results = await Promise.allSettled(
                challenges.flatMap((challengeToken) =>
                    Array.from({ length: 5 }, (_, idx) =>
                        authenticationService.verifyTwoFactorLogin({ challengeToken, code: String(idx).padStart(6, '0'), trustDevice: false }, IP, USER_AGENT),
                    ),
                ),
            );

            expect(results.every((r) => r.status === 'rejected')).toBe(true);
            expect(verifyCodeSpy).toHaveBeenCalledTimes(10);
            expect(mailProvider.sendMail).toHaveBeenCalledTimes(1);
            expect(auditLogsRepository.items.filter((log) => log.action === AUDIT_ACTIONS.AUTH_2FA_LOCKED)).toHaveLength(1);
        });
    });

    describe('[method]: #refresh', () => {
        it('deve lançar 401 quando o token bruto está vazio', async () => {
            await expect(authenticationService.refresh('', IP, USER_AGENT)).rejects.toMatchObject({
                message: 'Refresh token não encontrado.',
                statusCode: 401,
            });
        });

        it('deve lançar 401 quando o token não é encontrado no repositório', async () => {
            vi.spyOn(refreshTokensRepository, 'findByTokenHash').mockResolvedValue(null);

            await expect(authenticationService.refresh('raw-token', IP, USER_AGENT)).rejects.toMatchObject({
                message: 'Refresh token não encontrado.',
                statusCode: 401,
            });
        });

        it('deve lançar 401 quando o token já foi revogado concorrentemente dentro da transação (TOCTOU)', async () => {
            const rawToken = 'raw-token-concurrent';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, new Date(Date.now() + 100000), IP, null, null, null, null, null);

            vi.spyOn(refreshTokensRepository, 'revokeToken').mockResolvedValue(false);

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                message: 'Refresh token inválido ou já utilizado.',
                statusCode: 401,
            });
        });

        it('deve lançar 401 quando o token está expirado', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expiredDate = new Date(now.getTime() - 1000);
            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);

            await refreshTokensRepository.create('user-1', hashedToken, expiredDate, IP, null, null, null, null, null);

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Refresh token expirado.',
            });
        });

        it('não deve lançar erro de expiração quando expiresAt é exatamente igual a agora (limite não expirado)', async () => {
            const now = new Date('2026-05-01T10:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, now, IP, null, null, null, null, null);

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).resolves.toBeDefined();
        });

        it('REUSE DETECTION: deve revogar TODAS as sessões em transação, gravar revogação ativa no cache e lançar 401 se o token foi revogado e PASSOU do Grace Period', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 100000);
            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, expDate, IP, null, null, null, null, null);

            const thirtySecondsAgo = new Date(now.getTime() - 30 * 1000);
            refreshTokensRepository.items[0].revokedAt = thirtySecondsAgo;

            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeAll = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrusted = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');
            const spyMarkTokensRevoked = vi.spyOn(userSessionsRevocationProvider, 'markTokensRevokedInCache');

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão comprometida. Faça login novamente.',
            });

            expect(spySetRevokedAt).toHaveBeenCalledWith('user-1', expect.any(Date), undefined);
            expect(spyRevokeAll).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(spyRevokeTrusted).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(spyMarkTokensRevoked).toHaveBeenCalledWith('user-1', expect.any(Date));
        });

        it('GRACE PERIOD (FAIL-CLOSED): deve bloquear com 401 e NÃO emitir novo accessToken quando não houver rotação em cache no Redis', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 100000);
            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, expDate, IP, null, null, null, null, null);

            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - 5 * 1000);

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão expirada ou revogada. Faça login novamente.',
            });
            expect(tokenProvider.generate).not.toHaveBeenCalled();
        });

        it('GRACE PERIOD: deve devolver a rotação em cache exatamente no limite do grace period (diffInSeconds === GRACE_PERIOD_SECONDS)', async () => {
            const now = new Date('2026-03-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 100000);
            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, expDate, IP, null, null, null, null, null);

            vi.spyOn(tokenProvider, 'generate').mockReturnValue('rotated-access-token');
            const firstRotation = await authenticationService.refresh(rawToken, IP, USER_AGENT);

            vi.setSystemTime(new Date(now.getTime() + env.GRACE_PERIOD_SECONDS * 1000));

            const secondWithinGrace = await authenticationService.refresh(rawToken, IP, USER_AGENT);

            expect(secondWithinGrace.accessToken).toBe(firstRotation.accessToken);
            expect(secondWithinGrace.refreshToken).toBe(firstRotation.refreshToken);
            expect(refreshTokensRepository.items).toHaveLength(2);
        });

        it('REGRESSÃO (GRACE PERIOD EM SESSÃO PRESERVADA): deve permitir rotação concorrente de sessão mantida após change-password ou logout-all(keepCurrentSession)', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockImplementation((_userId, sid) => `access-${sid}`);

            const login = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password', rememberMe: true }, IP, USER_AGENT);
            if (login.requiresTwoFactor) throw new Error('2FA não esperado');

            // Simula RT1 criado há 10 minutos e logout-all(keepCurrentSession=true) há 5 minutos
            refreshTokensRepository.items[0].createdAt = new Date(Date.now() - 10 * 60_000);
            const previousGlobalRevocation = new Date(Date.now() - 5 * 60_000);
            await authenticationService.revokeSessionsService(createdUser.id, true, login.refreshToken);
            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValue(previousGlobalRevocation);

            // Agora duas abas chamam refresh(RT1) concorrentemente (revokedAt de RT1 será AGORA > previousGlobalRevocation)
            const [res1, res2] = await Promise.all([
                authenticationService.refresh(login.refreshToken, IP, USER_AGENT),
                authenticationService.refresh(login.refreshToken, IP, USER_AGENT),
            ]);

            expect(res1.refreshToken).toBeTypeOf('string');
            expect(res2.refreshToken).toBe(res1.refreshToken);
            expect(res2.accessToken).toBe(res1.accessToken);
        });

        it('SEGURANÇA: deve bloquear refresh dentro de 20s após logout-all-devices (não emite novo accessToken)', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('initial-access-token');

            const login = await authenticationService.loginUser({ email: createdUser.email, password: 'any-password', rememberMe: true }, IP, USER_AGENT);
            if (login.requiresTwoFactor) throw new Error('2FA não esperado');

            await authenticationService.revokeSessionsService(createdUser.id, false);
            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValue(new Date());
            vi.mocked(tokenProvider.generate).mockClear();

            await expect(authenticationService.refresh(login.refreshToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
            });
            expect(tokenProvider.generate).not.toHaveBeenCalled();
        });

        it('SEGURANÇA: deve bloquear RT1 recém-rotacionado após logout-all-devices mesmo se o Redis cair e limpar o grace cache', async () => {
            const rawToken = 'raw-token-rt1-before-logout-all';
            await refreshTokensRepository.create('user-1', hashToken(rawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-rt2');

            await authenticationService.refresh(rawToken, IP, USER_AGENT);

            await authenticationService.revokeSessionsService('user-1', false);
            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValue(new Date(Date.now() + 10));

            graceCacheStore.clear();
            vi.mocked(tokenProvider.generate).mockClear();

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão revogada. Faça login novamente.',
            });
            expect(tokenProvider.generate).not.toHaveBeenCalled();
        });

        it('SEGURANÇA: deve bloquear refresh dentro de 20s após resetPassword', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-before-reset');

            const login = await authenticationService.loginUser({ email: createdUser.email, password: 'old-password', rememberMe: true }, IP, USER_AGENT);
            if (login.requiresTwoFactor) throw new Error('2FA não esperado');

            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: createdUser.id });
            await authenticationService.resetPassword('reset-token', 'NovaSenha@123');
            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValue(new Date());
            vi.mocked(tokenProvider.generate).mockClear();

            await expect(authenticationService.refresh(login.refreshToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
            });
            expect(tokenProvider.generate).not.toHaveBeenCalled();
        });

        it('deve realizar a rotação de tokens com sucesso em um cenário normal, executando a transação atômica e persistindo browser', async () => {
            const expDate = new Date();
            expDate.setDate(expDate.getDate() + 7);

            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            const tokenId = await refreshTokensRepository.create('user-1', hashedToken, expDate, IP, null, null, null, null, null);

            vi.spyOn(tokenProvider, 'generate').mockReturnValue('new-access-token');
            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');
            const spyCreateToken = vi.spyOn(refreshTokensRepository, 'create');

            const result = await authenticationService.refresh(rawToken, IP, USER_AGENT);

            expect(spyRevokeToken).toHaveBeenCalledWith(tokenId, expect.anything());
            expect(spyCreateToken).toHaveBeenCalledWith(
                'user-1',
                expect.any(String),
                expect.any(Date),
                IP,
                LOCATION_INFO.city,
                LOCATION_INFO.region,
                LOCATION_INFO.country,
                DEVICE_INFO.os,
                DEVICE_INFO.deviceType,
                expect.anything(),
                true,
                DEVICE_INFO.browser,
            );
            expect(refreshTokensRepository.items[1].browser).toBe(DEVICE_INFO.browser);
            expect(result.accessToken).toBe('new-access-token');
            expect(result.refreshToken).toBeTypeOf('string');
            expect(result.expiresAt).toBeInstanceOf(Date);
        });

        it('deve calcular a expiração do novo refresh token como REFRESH_TOKEN_EXPIRES_AT dias a partir de agora, na rotação', async () => {
            const now = new Date('2026-06-15T08:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 1000 * 60 * 60);
            await refreshTokensRepository.create('user-1', hashToken('raw-token-123'), expDate, IP, null, null, null, null, null);
            const result = await authenticationService.refresh('raw-token-123', IP, USER_AGENT);

            const expected = new Date(now);
            expected.setDate(expected.getDate() + env.REFRESH_TOKEN_EXPIRES_AT);
            expect(result.expiresAt).toEqual(expected);
            expect(result.isPersistent).toBe(true);
        });

        it('deve herdar isPersistent = false na rotação e manter expiração curta em horas', async () => {
            const now = new Date('2026-06-15T08:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 1000 * 60 * 60);
            await refreshTokensRepository.create('user-1', hashToken('ephemeral-raw-token'), expDate, IP, null, null, null, null, null, undefined, false);

            const result = await authenticationService.refresh('ephemeral-raw-token', IP, USER_AGENT);

            const expected = new Date(now);
            expected.setHours(expected.getHours() + env.EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS);
            expect(result.isPersistent).toBe(false);
            expect(result.expiresAt).toEqual(expected);
            expect(refreshTokensRepository.items[1].isPersistent).toBe(false);
        });

        it('GRACE PERIOD: deve negar acesso e limpar o cache se a sessão substituta (RT2) já tiver sido revogada', async () => {
            const rawToken = 'raw-token-rt1';
            await refreshTokensRepository.create('user-1', hashToken(rawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-token-rt2');

            await authenticationService.refresh(rawToken, IP, USER_AGENT);
            const replacementToken = refreshTokensRepository.items[1];

            await refreshTokensRepository.revokeToken(replacementToken.id, undefined, true);

            await expect(authenticationService.refresh(rawToken, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Sessão revogada. Faça login novamente.',
            });
            expect(refreshGraceCacheProvider.del).toHaveBeenCalledWith(hashToken(rawToken));
        });

        it('CONCORRÊNCIA (F5 rápido + Redis pós-commit): duas requisições simultâneas devem devolver a mesma rotação mesmo com latência no SET do Redis', async () => {
            const rawToken = 'raw-token-f5-race';
            await refreshTokensRepository.create('user-1', hashToken(rawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            vi.spyOn(tokenProvider, 'generate').mockImplementation((_userId, sid) => `access-${sid}`);
            // Simula latência de 30ms no SET do Redis após o COMMIT da transação SQL
            vi.mocked(refreshGraceCacheProvider.set).mockImplementationOnce(async (key, entry) => {
                await new Promise((resolve) => setTimeout(resolve, 30));
                graceCacheStore.set(key, entry);
            });

            const [res1, res2] = await Promise.all([authenticationService.refresh(rawToken, IP, USER_AGENT), authenticationService.refresh(rawToken, IP, USER_AGENT)]);

            expect(res1.refreshToken).toBeTypeOf('string');
            expect(res2.refreshToken).toBe(res1.refreshToken);
            expect(res2.accessToken).toBe(res1.accessToken);

            const activeTokens = refreshTokensRepository.items.filter((t) => t.revokedAt === null);
            expect(activeTokens).toHaveLength(1);
            expect(refreshTokensRepository.items).toHaveLength(2);
        });
    });

    describe('createResetPassword', () => {
        const flushBackgroundTasks = async () => {
            await new Promise<void>((resolve) => setImmediate(resolve));
            await new Promise<void>((resolve) => setImmediate(resolve));
        };

        it('não deve desperdiçar Argon2 (hashProvider.hash) nem disparar envio de e-mail quando o e-mail não existe', async () => {
            await expect(authenticationService.createResetPassword('ghost@example.com')).resolves.toBeUndefined();
            await flushBackgroundTasks();

            expect(hashProvider.hash).not.toHaveBeenCalled();
            expect(tokenProvider.generatePasswordResetToken).not.toHaveBeenCalled();
            expect(mailProvider.sendMail).not.toHaveBeenCalled();
        });

        it('deve escapar HTML no nome do usuário, gerar o token vinculado a email/tokensRevokedAt e enviar o e-mail quando o e-mail existe', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ firstName: '<script>Hack</script>', lastName: 'Silva', isEmailConfirmed: true }));

            await authenticationService.createResetPassword(createdUser.email);
            await flushBackgroundTasks();

            expect(hashProvider.hash).not.toHaveBeenCalled();
            expect(tokenProvider.generatePasswordResetToken).toHaveBeenCalledWith(
                createdUser.id,
                createdUser.passwordHash,
                createdUser.lastLoginAt,
                createdUser.email,
                createdUser.tokensRevokedAt,
            );
            expect(mailProvider.sendMail).toHaveBeenCalledWith(createdUser.email, 'Recuperação de Senha', undefined, {
                template: {
                    name: 'auth-reset-password',
                    data: {
                        name: '<script>Hack</script> Silva',
                        resetUrl: expect.stringContaining(`${env.FRONTEND_URL}/recuperar-senha?token=`),
                    },
                },
            });
        });

        it('deve enfileirar o e-mail de recuperação de senha na outbox sem executar hash Argon2 desnecessário', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            await authenticationService.createResetPassword(createdUser.email);

            expect(hashProvider.hash).not.toHaveBeenCalled();
            expect(mailProvider.sendMail).toHaveBeenCalledOnce();
        });

        it('SEGURANÇA: não deve lançar erro (500) quando o SMTP falhar em segundo plano, registrando no logger e no Sentry', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const smtpError = new Error('SMTP connection refused');
            vi.mocked(mailProvider.sendMail).mockRejectedValueOnce(smtpError);

            const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
            const sentrySpy = vi.spyOn(Sentry, 'captureException').mockReturnValue('event-id');

            try {
                await expect(authenticationService.createResetPassword(createdUser.email)).resolves.toBeUndefined();
                await flushBackgroundTasks();

                expect(errorSpy).toHaveBeenCalledWith({ err: smtpError, userId: createdUser.id }, 'Falha ao enfileirar e-mail de recuperação de senha na outbox');
                expect(sentrySpy).toHaveBeenCalledWith(smtpError, {
                    tags: { component: 'authentication-service', action: 'reset-password-email' },
                });
            } finally {
                errorSpy.mockRestore();
                vi.mocked(Sentry.captureException).mockClear();
            }
        });

        it('deve logar o token no console apenas em ambiente de desenvolvimento', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const originalEnv = env.NODE_ENV;
            const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

            try {
                (env as { NODE_ENV: string }).NODE_ENV = 'development';
                await authenticationService.createResetPassword(createdUser.email);
                await flushBackgroundTasks();
                expect(logSpy).toHaveBeenCalled();

                logSpy.mockClear();

                (env as { NODE_ENV: string }).NODE_ENV = 'production';
                await authenticationService.createResetPassword(createdUser.email);
                await flushBackgroundTasks();
                expect(logSpy).not.toHaveBeenCalled();
            } finally {
                (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
                logSpy.mockRestore();
            }
        });
    });

    describe('resetPassword', () => {
        it('deve lançar 401 quando o usuário do token decodificado não existe (evita enumeração de userId)', async () => {
            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: 'missing-user' });
            const spyUsersRepository = vi.spyOn(usersRepository, 'findById');

            await expect(authenticationService.resetPassword('token', 'NewPass@123')).rejects.toMatchObject({
                message: 'Token inválido e/ou expirado. Faça uma nova solicitação de token.',
                statusCode: 401,
            });

            expect(spyUsersRepository).toHaveBeenCalledWith('missing-user');
        });

        it('deve lançar 401 quando a verificação do token de reset falha (assinatura/expiração)', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockImplementation(() => {
                throw new Error('jwt expired');
            });

            await expect(authenticationService.resetPassword('token', 'NewPass@123')).rejects.toMatchObject({
                message: 'Token inválido e/ou expirado. Faça uma nova solicitação de token.',
                statusCode: 401,
            });
        });

        it('deve verificar o token com passwordHash, lastLoginAt, email e tokensRevokedAt atuais do usuário', async () => {
            const revokedAt = new Date('2026-01-15T00:00:00.000Z');
            const createdUser = await usersRepository.create(
                makeCreateUser({
                    passwordHash: 'any-password',
                    isEmailConfirmed: true,
                    lastLoginAt: new Date('2026-02-01T00:00:00.000Z'),
                    tokensRevokedAt: revokedAt,
                }),
            );

            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(usersRepository, 'findById').mockResolvedValue(createdUser);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            await authenticationService.resetPassword('reset-token', 'NewPass@123');

            expect(tokenProvider.verifyPasswordResetToken).toHaveBeenCalledWith('reset-token', 'any-password', createdUser.lastLoginAt, createdUser.email, revokedAt);
        });

        it('deve atualizar a senha e revogar todas as sessões, refresh tokens e dispositivos confiáveis em transação, gravando revogação ativa no cache pós-commit', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            await usersRepository.updateLastLogin(createdUser.id, new Date('2026-02-01T00:00:00.000Z'));

            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');

            const spyUpdatePassword = vi.spyOn(usersRepository, 'updatePassword');
            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeRefresh = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            await authenticationService.resetPassword('reset-token', 'NewPass@123');

            expect(hashProvider.hash).toHaveBeenCalledWith('NewPass@123');
            expect(spyUpdatePassword).toHaveBeenCalledWith(createdUser.id, 'new-hashed-password', { confirmEmail: false }, undefined);
            expect(spySetRevokedAt).toHaveBeenCalledWith(createdUser.id, expect.any(Date), undefined);
            expect(spyRevokeRefresh).toHaveBeenCalledWith(createdUser.id, undefined, undefined);
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith(createdUser.id, undefined, undefined);
            expect(userSessionsRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith(createdUser.id, expect.any(Date));
            expect(userEmailConfirmationProvider.invalidate).not.toHaveBeenCalled();
        });

        it('deve confirmar o e-mail e invalidar o cache quando o usuário ainda não tinha confirmado o e-mail antes do reset', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: false }));

            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            const spyUpdatePassword = vi.spyOn(usersRepository, 'updatePassword');

            await authenticationService.resetPassword('reset-token', 'NewPass@123');

            expect(spyUpdatePassword).toHaveBeenCalledWith(createdUser.id, 'new-hashed-password', { confirmEmail: true }, undefined);
            expect((await usersRepository.findById(createdUser.id))?.isEmailConfirmed).toBe(true);
            expect(userEmailConfirmationProvider.invalidate).toHaveBeenCalledWith(createdUser.id);
        });

        it('SEGURANÇA (TOCTOU): deve rejeitar com 401 se o usuário fizer login, trocar e-mail ou revogar sessões durante o cálculo do hash Argon2', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true, passwordHash: 'original-hash', email: 'antigo@vertice.com' }));
            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: createdUser.id });
            const spyUpdatePassword = vi.spyOn(usersRepository, 'updatePassword');

            // Simula troca administrativa de e-mail concorrente enquanto o hash está rodando
            vi.spyOn(hashProvider, 'hash').mockImplementationOnce(async () => {
                await usersRepository.update(createdUser.id, { email: 'novo@vertice.com', isEmailConfirmed: false });
                return 'new-hashed-password';
            });

            await expect(authenticationService.resetPassword('reset-token', 'NewPass@123')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Token inválido e/ou expirado. Faça uma nova solicitação de token.',
            });
            expect(spyUpdatePassword).not.toHaveBeenCalled();
        });

        it('SEGURANÇA (TOCTOU): deve rejeitar com 403 se a conta for suspensa durante o cálculo do hash Argon2', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true, isActive: true }));
            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: createdUser.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: createdUser.id });
            const spyUpdatePassword = vi.spyOn(usersRepository, 'updatePassword');

            vi.spyOn(hashProvider, 'hash').mockImplementationOnce(async () => {
                await usersRepository.updateStatus(createdUser.id, false);
                return 'new-hashed-password';
            });

            await expect(authenticationService.resetPassword('reset-token', 'NewPass@123')).rejects.toMatchObject({
                statusCode: 403,
                message: 'Sua conta está suspensa. Entre em contato com o administrador.',
            });
            expect(spyUpdatePassword).not.toHaveBeenCalled();
        });
    });

    describe('changeAuthenticatedUserPassword', () => {
        it('deve lançar 401 quando o usuário autenticado não é encontrado no banco', async () => {
            await expect(authenticationService.changeAuthenticatedUserPassword('user-1', 'NewPass@123', 'refresh-token', 'oldPass')).rejects.toMatchObject({
                message: 'E-mail ou senha inválidos.',
                statusCode: 401,
            });
        });

        it('deve lançar 400 quando a senha atual estiver errada', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(usersRepository, 'findById').mockResolvedValue(createdUser);
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(false);

            await expect(authenticationService.changeAuthenticatedUserPassword(createdUser.id, createdUser.passwordHash, 'refresh-token', 'oldPass')).rejects.toMatchObject({
                message: 'A senha atual está errada.',
                statusCode: 400,
            });
        });

        it('deve preservar a sessão atual quando currentRefreshToken for válido e pertencer ao usuário', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const currentRawToken = 'my-current-refresh-token';
            const currentSessionId = await refreshTokensRepository.create(
                createdUser.id,
                hashToken(currentRawToken),
                new Date(Date.now() + 60_000),
                IP,
                null,
                null,
                null,
                null,
                null,
            );

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            const spyTokenProvider = vi.spyOn(tokenProvider, 'generate').mockReturnValue('new-access-token-after-change');
            const spyUsersRepository = vi.spyOn(usersRepository, 'updatePassword');
            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRefreshTokensRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            const result = await authenticationService.changeAuthenticatedUserPassword(createdUser.id, 'NewPass@123', currentRawToken, 'correct-old-password');

            expect(spyUsersRepository).toHaveBeenCalledWith(createdUser.id, 'new-hashed-password', undefined, undefined);
            expect(spySetRevokedAt).toHaveBeenCalledWith(createdUser.id, expect.any(Date), undefined);
            expect(spyRefreshTokensRepository).toHaveBeenCalledWith(createdUser.id, hashToken(currentRawToken), undefined);
            expect(userSessionsRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith(createdUser.id, expect.any(Date));
            expect(spyTokenProvider).toHaveBeenCalledWith(createdUser.id, currentSessionId);
            expect(result.accessToken).toBe('new-access-token-after-change');
            expect(result.user.id).toBe(createdUser.id);
            expect(result.user).not.toHaveProperty('passwordHash');
        });

        it('SEGURANÇA: deve revogar todas as sessões e retornar accessToken null (sem emitir JWT órfão/sid alheio) se currentRefreshToken pertencer a outro usuário', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const foreignRawToken = 'foreign-user-refresh-token';
            await refreshTokensRepository.create('other-user-id', hashToken(foreignRawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            const spyTokenProvider = vi.spyOn(tokenProvider, 'generate');
            const spyRefreshTokensRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            const result = await authenticationService.changeAuthenticatedUserPassword(createdUser.id, 'NewPass@123', foreignRawToken, 'correct-old-password');

            expect(spyRefreshTokensRepository).toHaveBeenCalledWith(createdUser.id, undefined, undefined);
            expect(spyTokenProvider).not.toHaveBeenCalled();
            expect(result.accessToken).toBeNull();
        });

        it('deve revogar literalmente todas as sessões e retornar accessToken null quando currentRefreshToken não é informado', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

            vi.spyOn(usersRepository, 'findById').mockResolvedValue(createdUser);
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');

            const spyRefreshTokensRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const result = await authenticationService.changeAuthenticatedUserPassword(createdUser.id, 'NewPass@123', undefined, 'correct-old-password');

            expect(spyRefreshTokensRepository).toHaveBeenCalledWith(createdUser.id, undefined, undefined);
            expect(tokenProvider.generate).not.toHaveBeenCalled();
            expect(result.accessToken).toBeNull();
        });

        it('SEGURANÇA (TOCTOU de sessão): deve revogar todas as sessões e retornar accessToken null se outra aba rotacionar currentRefreshToken durante o cálculo do Argon2', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const currentRawToken = 'session-rotated-during-argon2';
            const currentSessionId = await refreshTokensRepository.create(
                createdUser.id,
                hashToken(currentRawToken),
                new Date(Date.now() + 60_000),
                IP,
                null,
                null,
                null,
                null,
                null,
            );

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            const spyRevokeAll = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            // Simula outra aba rotacionando o cookie enquanto o hash Argon2 está rodando
            let replacementSessionId = '';
            vi.spyOn(hashProvider, 'hash').mockImplementationOnce(async () => {
                await refreshTokensRepository.revokeToken(currentSessionId);
                replacementSessionId = await refreshTokensRepository.create(
                    createdUser.id,
                    hashToken('rt2-created-in-parallel-tab'),
                    new Date(Date.now() + 60_000),
                    IP,
                    null,
                    null,
                    null,
                    null,
                    null,
                );
                return 'new-hashed-password';
            });

            const result = await authenticationService.changeAuthenticatedUserPassword(createdUser.id, 'NewPass@123', currentRawToken, 'old-pass');

            expect(spyRevokeAll).toHaveBeenCalledWith(createdUser.id, undefined, undefined);
            expect((await refreshTokensRepository.findById(replacementSessionId))?.revokedAt).not.toBeNull();
            expect(tokenProvider.generate).not.toHaveBeenCalled();
            expect(result.accessToken).toBeNull();
            expect(auditLogsRepository.items[0]?.metadata).toEqual({ keptCurrentSession: false });
        });

        it('SEGURANÇA (TOCTOU): deve retornar 409 se a senha mudar concorrentemente durante o hash Argon2', async () => {
            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true, passwordHash: 'hash-inicial' }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            const spyUpdatePassword = vi.spyOn(usersRepository, 'updatePassword');

            vi.spyOn(hashProvider, 'hash').mockImplementationOnce(async () => {
                createdUser.passwordHash = 'hash-alterado-concorrentemente';
                return 'novo-hash';
            });

            await expect(authenticationService.changeAuthenticatedUserPassword(createdUser.id, 'NewPass@123', undefined, 'old-pass')).rejects.toMatchObject({
                statusCode: 409,
                message: 'A senha da conta foi alterada recentemente. Tente novamente.',
            });
            expect(spyUpdatePassword).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #revokeByRawToken', () => {
        it('deve lançar 401 quando o token pertence a outro usuário (proteção contra revogação cruzada no logout)', async () => {
            const rawToken = 'raw-token-other-user';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-owner', hashedToken, new Date(Date.now() + 100000), IP, null, null, null, null, null);

            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');

            await expect(authenticationService.revokeByRawToken(rawToken, 'attacker-user')).rejects.toMatchObject({
                message: 'Refresh token não encontrado.',
                statusCode: 401,
            });

            expect(spyRevokeToken).not.toHaveBeenCalled();
        });

        it('deve lançar 401 quando o token não é encontrado', async () => {
            await expect(authenticationService.revokeByRawToken('raw-token-fake')).rejects.toMatchObject({
                message: 'Refresh token não encontrado.',
                statusCode: 401,
            });
        });

        it('deve revogar o token normalmente quando ele ainda está ativo (fluxo padrão de logout)', async () => {
            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            const tokenId = await refreshTokensRepository.create('user-1', hashedToken, new Date(), IP, null, null, null, null, null);

            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');
            const spyRevokeAllTokensByUser = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            await authenticationService.revokeByRawToken(rawToken);

            expect(spyRevokeToken).toHaveBeenCalledWith(tokenId, undefined, true);
            expect(spyRevokeAllTokensByUser).not.toHaveBeenCalled();
        });

        it('não deve re-revogar (nem lançar erro) quando o token já revogado está dentro do grace period', async () => {
            const now = new Date('2026-07-01T09:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, new Date(now.getTime() + 100000), IP, null, null, null, null, null);
            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - 5 * 1000);

            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');
            const spyRevokeAllTokensByUser = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            await expect(authenticationService.revokeByRawToken(rawToken)).resolves.toBeUndefined();

            expect(spyRevokeToken).not.toHaveBeenCalled();
            expect(spyRevokeAllTokensByUser).not.toHaveBeenCalled();
        });

        it('deve tolerar exatamente no limite do grace period (diffInSeconds === GRACE_PERIOD_SECONDS)', async () => {
            const now = new Date('2026-07-01T09:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-1', hashedToken, new Date(now.getTime() + 100000), IP, null, null, null, null, null);

            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - env.GRACE_PERIOD_SECONDS * 1000);

            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');
            const spyRevokeAllTokensByUser = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            await expect(authenticationService.revokeByRawToken(rawToken)).resolves.toBeUndefined();

            expect(spyRevokeToken).not.toHaveBeenCalled();
            expect(spyRevokeAllTokensByUser).not.toHaveBeenCalled();
        });

        it('REGRESSÃO (anti falso-positivo): logout com token já encerrado explicitamente (expiresAt < now) após grace period NÃO deve derrubar outras sessões nem trusted devices', async () => {
            const now = new Date('2026-07-01T09:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const oldRawToken = 'raw-token-already-logged-out';
            const activeOtherRawToken = 'raw-token-other-device-active';

            const oldTokenId = await refreshTokensRepository.create('user-1', hashToken(oldRawToken), new Date(now.getTime() + 60_000), IP, null, null, null, null, null);
            const otherSessionId = await refreshTokensRepository.create(
                'user-1',
                hashToken(activeOtherRawToken),
                new Date(now.getTime() + 600_000),
                IP,
                null,
                null,
                null,
                null,
                null,
            );
            await trustedDevicesRepository.create({
                userId: 'user-1',
                tokenHash: hashToken('trusted-device-1'),
                expiresAt: new Date(now.getTime() + 600_000),
                ipAddress: IP,
                browser: 'Chrome',
                os: 'Windows',
                deviceType: 'desktop',
            });

            // Simula logout anterior ou revogação remota (expireImmediately = true) há 5 minutos
            await refreshTokensRepository.revokeToken(oldTokenId, undefined, true);
            vi.setSystemTime(new Date(now.getTime() + 5 * 60_000));

            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeAll = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrusted = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            await expect(authenticationService.revokeByRawToken(oldRawToken, 'user-1')).resolves.toBeUndefined();

            expect(spySetRevokedAt).not.toHaveBeenCalled();
            expect(spyRevokeAll).not.toHaveBeenCalled();
            expect(spyRevokeTrusted).not.toHaveBeenCalled();
            expect(userSessionsRevocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
            expect((await refreshTokensRepository.findById(otherSessionId))?.revokedAt).toBeNull();
            expect(trustedDevicesRepository.items[0].revokedAt).toBeNull();
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('REGRESSÃO (anti falso-positivo): logout com token marcado em isSessionRevoked ou anterior a tokensRevokedAt NÃO deve acionar reuse detection', async () => {
            const now = new Date('2026-07-01T09:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const revokedBeforeGlobalRaw = 'raw-token-revoked-before-global';
            const revokedSidRaw = 'raw-token-revoked-sid';

            await refreshTokensRepository.create('user-1', hashToken(revokedBeforeGlobalRaw), new Date(now.getTime() + 600_000), IP, null, null, null, null, null);
            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - (env.GRACE_PERIOD_SECONDS + 30) * 1000);

            const sidTokenId = await refreshTokensRepository.create('user-1', hashToken(revokedSidRaw), new Date(now.getTime() + 600_000), IP, null, null, null, null, null);
            refreshTokensRepository.items[1].revokedAt = new Date(now.getTime() - (env.GRACE_PERIOD_SECONDS + 30) * 1000);

            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeAll = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');

            // Caso 1: token revogado antes do corte global `tokensRevokedAt`
            vi.mocked(userSessionsRevocationProvider.getRevokedAt).mockResolvedValueOnce(new Date(now.getTime() - 10_000));
            await expect(authenticationService.revokeByRawToken(revokedBeforeGlobalRaw, 'user-1')).resolves.toBeUndefined();
            expect(refreshGraceCacheProvider.del).toHaveBeenCalledWith(hashToken(revokedBeforeGlobalRaw));

            // Caso 2: sessão marcada como explicitamente revogada no Redis (`isSessionRevoked = true`)
            vi.mocked(userSessionsRevocationProvider.isSessionRevoked).mockImplementationOnce(async (id) => id === sidTokenId);
            await expect(authenticationService.revokeByRawToken(revokedSidRaw, 'user-1')).resolves.toBeUndefined();
            expect(refreshGraceCacheProvider.del).toHaveBeenCalledWith(hashToken(revokedSidRaw));

            expect(spySetRevokedAt).not.toHaveBeenCalled();
            expect(spyRevokeAll).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('deve revogar todas as sessões do usuário em transação, gravar revogação ativa no cache e lançar 401 quando o reuso ocorre além do grace period', async () => {
            const now = new Date('2026-07-01T09:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const rawToken = 'raw-token-123';
            const hashedToken = hashToken(rawToken);
            await refreshTokensRepository.create('user-stolen', hashedToken, new Date(now.getTime() + 100000), IP, null, null, null, null, null);

            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - (env.GRACE_PERIOD_SECONDS + 1) * 1000);

            const spyRevokeToken = vi.spyOn(refreshTokensRepository, 'revokeToken');
            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const spyRevokeAllTokensByUser = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyMarkTokensRevoked = vi.spyOn(userSessionsRevocationProvider, 'markTokensRevokedInCache');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            await expect(authenticationService.revokeByRawToken(rawToken)).rejects.toMatchObject({
                message: 'Refresh token inválido ou já utilizado.',
                statusCode: 401,
            });

            expect(spySetRevokedAt).toHaveBeenCalledWith('user-stolen', expect.any(Date), undefined);
            expect(spyRevokeAllTokensByUser).toHaveBeenCalledWith('user-stolen', undefined, undefined);
            expect(spyMarkTokensRevoked).toHaveBeenCalledWith('user-stolen', expect.any(Date));
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith('user-stolen', undefined, undefined);
            expect(spyRevokeToken).not.toHaveBeenCalled();
        });

        it('GRACE PERIOD: deve revogar também a sessão substituta (RT2) e limpar o cache ao fazer logout com RT1 recém-rotacionado', async () => {
            const rawToken = 'raw-token-rt1-logout';
            await refreshTokensRepository.create('user-1', hashToken(rawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-token-rt2');

            await authenticationService.refresh(rawToken, IP, USER_AGENT);
            const replacementSession = refreshTokensRepository.items[1];

            await authenticationService.revokeByRawToken(rawToken, 'user-1');

            expect(replacementSession.revokedAt).not.toBeNull();
            expect(userSessionsRevocationProvider.revokeSession).toHaveBeenCalledWith(replacementSession.id);
            expect(refreshGraceCacheProvider.del).toHaveBeenCalledWith(hashToken(rawToken));
        });
    });

    describe('[method]: #revokeSessionForLogout', () => {
        it('deve revogar no banco e no Redis a sessão pertencente ao usuário, ignorando sessões de terceiros (anti-IDOR)', async () => {
            const future = new Date(Date.now() + 60_000);
            const ownSessionId = await refreshTokensRepository.create('user-1', hashToken('own-rt'), future, IP, null, null, null, null, null);
            const foreignSessionId = await refreshTokensRepository.create('user-2', hashToken('foreign-rt'), future, IP, null, null, null, null, null);

            await authenticationService.revokeSessionForLogout('user-1', foreignSessionId);
            expect((await refreshTokensRepository.findById(foreignSessionId))?.revokedAt).toBeNull();
            expect(userSessionsRevocationProvider.revokeSession).not.toHaveBeenCalledWith(foreignSessionId);

            await authenticationService.revokeSessionForLogout('user-1', ownSessionId);
            expect((await refreshTokensRepository.findById(ownSessionId))?.revokedAt).not.toBeNull();
            expect(userSessionsRevocationProvider.revokeSession).toHaveBeenCalledWith(ownSessionId);
        });
    });

    describe('revokeSessionsService', () => {
        it('deve sempre gravar tokensRevokedAt em transação e persistir revogação ativa no cache Redis', async () => {
            const spySetRevokedAt = vi.spyOn(usersRepository, 'setTokensRevokedAt');

            await authenticationService.revokeSessionsService('user-1', false);

            expect(spySetRevokedAt).toHaveBeenCalledWith('user-1', expect.any(Date), undefined);
            expect(userSessionsRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith('user-1', expect.any(Date));
        });

        it('deve manter apenas a sessão e o trustedDevice atuais vivos quando keepCurrentSession=true e a sessão pertencer ao usuário', async () => {
            const currentRawToken = 'current-raw-refresh-token';
            const currentSessionId = await refreshTokensRepository.create('user-1', hashToken(currentRawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            const spyTokenProvider = vi.spyOn(tokenProvider, 'generate').mockReturnValue('preserved-session-token');
            const spyRefreshTokenRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            const result = await authenticationService.revokeSessionsService('user-1', true, currentRawToken, 'current-trusted-device');

            expect(spyRefreshTokenRepository).toHaveBeenCalledWith('user-1', hashToken(currentRawToken), undefined);
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith('user-1', hashToken('current-trusted-device'), undefined);
            expect(spyTokenProvider).toHaveBeenCalledWith('user-1', currentSessionId);
            expect(result).toEqual({ accessToken: 'preserved-session-token' });
        });

        it('SEGURANÇA: deve cair no logout global (accessToken null) quando keepCurrentSession=true mas o cookie for de outro usuário, expirado ou já revogado', async () => {
            const foreignRawToken = 'foreign-refresh-token';
            await refreshTokensRepository.create('user-2', hashToken(foreignRawToken), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            const spyRefreshTokenRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            const result = await authenticationService.revokeSessionsService('user-1', true, foreignRawToken);

            expect(spyRefreshTokenRepository).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(tokenProvider.generate).not.toHaveBeenCalled();
            expect(result).toEqual({ accessToken: null });
        });

        it('deve cair no logout global quando keepCurrentSession=true mas currentRefreshToken não é informado', async () => {
            const spyRefreshTokenRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            const result = await authenticationService.revokeSessionsService('user-1', true, undefined);

            expect(spyRefreshTokenRepository).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(tokenProvider.generate).not.toHaveBeenCalled();
            expect(result).toEqual({ accessToken: null });
        });

        it('deve destruir todos os refresh tokens e dispositivos confiáveis quando keepCurrentSession=false, mesmo se currentRefreshToken for informado', async () => {
            const spyRefreshTokenRepository = vi.spyOn(refreshTokensRepository, 'revokeAllTokensByUser');
            const spyRevokeTrustedDevices = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');

            const result = await authenticationService.revokeSessionsService('user-1', false, 'some-refresh-token');

            expect(spyRefreshTokenRepository).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(spyRevokeTrustedDevices).toHaveBeenCalledWith('user-1', undefined, undefined);
            expect(tokenProvider.generate).not.toHaveBeenCalled();
            expect(result).toEqual({ accessToken: null });
        });
    });

    describe('[methods]: #listActiveSessions, #revokeSessionById & #listLoginAttempts', () => {
        it('deve listar apenas sessões ativas do usuário sem expor hashedToken e marcando isCurrent', async () => {
            const future = new Date(Date.now() + 60_000 * 60);
            const past = new Date(Date.now() - 60_000);
            const currentRaw = 'current-session-raw';

            await refreshTokensRepository.create('user-1', hashToken(currentRaw), future, IP, null, null, null, 'Windows', 'desktop');
            await refreshTokensRepository.create('user-1', hashToken('other-session'), future, IP, null, null, null, 'iOS', 'mobile');
            await refreshTokensRepository.create('user-1', hashToken('expired-session'), past, IP, null, null, null, 'Linux', 'desktop');
            await refreshTokensRepository.create('user-2', hashToken('another-user'), future, IP, null, null, null, 'Linux', 'desktop');

            const sessions = await authenticationService.listActiveSessions('user-1', currentRaw);

            expect(sessions).toHaveLength(2);
            expect(sessions.every((s) => !('hashedToken' in s))).toBe(true);
            expect(sessions.filter((s) => s.isCurrent)).toHaveLength(1);
        });

        it('deve revogar uma sessão específica pertencente ao usuário, invalidar seu sid e impedir refresh mesmo dentro do grace period', async () => {
            const future = new Date(Date.now() + 60_000 * 60);
            const rawTarget = 's1-raw-token';
            const sessionId = await refreshTokensRepository.create('user-1', hashToken(rawTarget), future, IP, null, null, null, null, null);
            const otherSessionId = await refreshTokensRepository.create('user-2', hashToken('s2'), future, IP, null, null, null, null, null);
            const spyRevokeSession = vi.spyOn(userSessionsRevocationProvider, 'revokeSession');

            await authenticationService.revokeSessionById('user-1', sessionId);
            const revokedRecord = await refreshTokensRepository.findById(sessionId);
            expect(revokedRecord?.revokedAt).not.toBeNull();
            expect(spyRevokeSession).toHaveBeenCalledWith(sessionId);

            await expect(authenticationService.refresh(rawTarget, IP, USER_AGENT)).rejects.toMatchObject({
                statusCode: 401,
            });

            await expect(authenticationService.revokeSessionById('user-1', otherSessionId)).rejects.toMatchObject({
                statusCode: 404,
            });
        });

        it('deve listar o histórico paginado de login_attempts do usuário', async () => {
            await loginAttemptsRepository.generateAttempt('success', IP, null, null, null, 'Windows', 'desktop', 'u1@example.com', 'user-1');
            await loginAttemptsRepository.generateAttempt('fail', IP, null, null, null, 'Windows', 'desktop', 'u1@example.com', 'user-1');
            await loginAttemptsRepository.generateAttempt('success', IP, null, null, null, 'Linux', 'desktop', 'u2@example.com', 'user-2');

            const result = await authenticationService.listLoginAttempts('user-1', 1, 10);

            expect(result.attempts).toHaveLength(2);
            expect(result.meta).toEqual({ page: 1, limit: 10, total: 2, totalPages: 1 });
        });
    });

    describe('[AUDIT]: Trilha LGPD de Autenticação', () => {
        it('deve registrar auth.password_reset ao redefinir senha com sucesso', async () => {
            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(tokenProvider, 'decode').mockReturnValue({ sub: user.id });
            vi.spyOn(tokenProvider, 'verifyPasswordResetToken').mockReturnValue({ sub: user.id });
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');

            await authenticationService.resetPassword('valid.reset.token', 'NovaSenha@123');

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.AUTH_PASSWORD_RESET,
                status: 'success',
                entityType: 'user',
                entityId: user.id,
                subjectId: user.id,
            });
        });

        it('deve registrar auth.password_changed informando keptCurrentSession em metadata', async () => {
            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const currentRt = 'current-valid-refresh-token';
            await refreshTokensRepository.create(user.id, hashToken(currentRt), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(hashProvider, 'hash').mockResolvedValue('new-hashed-password');
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('new-access-token');

            await authenticationService.changeAuthenticatedUserPassword(user.id, 'NovaSenha@123', currentRt, 'SenhaAntiga@123');

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.AUTH_PASSWORD_CHANGED,
                entityType: 'user',
                entityId: user.id,
                subjectId: user.id,
                metadata: { keptCurrentSession: true },
            });
        });

        it('deve registrar auth.sessions_revoked_all e auth.session_revoked ao revogar sessões', async () => {
            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const sessionId = await refreshTokensRepository.create(user.id, hashToken('session-rt'), new Date(Date.now() + 60_000), IP, null, null, null, null, null);

            await authenticationService.revokeSessionById(user.id, sessionId);
            await authenticationService.revokeSessionsService(user.id, false);

            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.AUTH_SESSION_REVOKED,
                entityType: 'session',
                entityId: sessionId,
                subjectId: user.id,
            });
            expect(auditLogsRepository.items[1]).toMatchObject({
                actorId: user.id,
                action: AUDIT_ACTIONS.AUTH_SESSIONS_REVOKED_ALL,
                entityType: 'user',
                entityId: user.id,
                subjectId: user.id,
                metadata: { keepCurrentSession: false },
            });
        });
    });

    describe('[LIMITES & AUDITORIA DE REUSO]: Poda de Sessões/Dispositivos e Token Reuse Detection', () => {
        it('SEGURANÇA / PERFORMANCE: deve manter no máximo MAX_ACTIVE_SESSIONS_PER_USER sessões ativas e revogar as mais antigas no banco e no Redis', async () => {
            vi.useFakeTimers();
            const baseTime = new Date('2026-08-01T10:00:00.000Z');
            vi.setSystemTime(baseTime);

            const createdUser = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockImplementation((_userId, sid) => `access-${sid}`);

            const totalLogins = env.MAX_ACTIVE_SESSIONS_PER_USER + 2;
            for (let i = 0; i < totalLogins; i++) {
                vi.setSystemTime(new Date(baseTime.getTime() + i * 1_000));
                await authenticationService.loginUser({ email: createdUser.email, password: 'any-password' }, IP, USER_AGENT);
            }

            const activeSessions = await refreshTokensRepository.findActiveByUserId(createdUser.id);
            expect(activeSessions).toHaveLength(env.MAX_ACTIVE_SESSIONS_PER_USER);

            // As 2 primeiras sessões (mais antigas) foram podadas no banco e marcadas como revogadas no Redis
            const oldestTwoIds = refreshTokensRepository.items.slice(0, 2).map((item) => item.id);
            expect(refreshTokensRepository.items[0].revokedAt).not.toBeNull();
            expect(refreshTokensRepository.items[1].revokedAt).not.toBeNull();
            expect(userSessionsRevocationProvider.revokeSession).toHaveBeenCalledWith(oldestTwoIds[0]);
            expect(userSessionsRevocationProvider.revokeSession).toHaveBeenCalledWith(oldestTwoIds[1]);
        });

        it('SEGURANÇA / PERFORMANCE: deve manter no máximo MAX_TRUSTED_DEVICES_PER_USER dispositivos confiáveis ativos ao confirmar 2FA com trustDevice=true', async () => {
            vi.useFakeTimers();
            const baseTime = new Date('2026-08-01T10:00:00.000Z');
            vi.setSystemTime(baseTime);

            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const { secretBase32 } = totpProvider.generateSecret(user.email);
            await usersRepository.updateTwoFactor(user.id, totpProvider.encryptSecret(secretBase32, user.id), true);

            vi.spyOn(hashProvider, 'compare').mockResolvedValue(true);
            vi.spyOn(tokenProvider, 'generate').mockReturnValue('access-2fa');

            const totalDevices = env.MAX_TRUSTED_DEVICES_PER_USER + 2;
            for (let i = 0; i < totalDevices; i++) {
                // Avança 31s por iteração para gerar novo time-step TOTP sem acionar anti-replay
                vi.setSystemTime(new Date(baseTime.getTime() + i * 31_000));

                const step1 = await authenticationService.loginUser({ email: user.email, password: 'any-password' }, IP, USER_AGENT);
                if (!step1.requiresTwoFactor) throw new Error('Esperava challenge 2FA');

                const otp = new OTPAuth.TOTP({
                    algorithm: 'SHA1',
                    digits: 6,
                    period: 30,
                    secret: OTPAuth.Secret.fromBase32(secretBase32),
                }).generate({ timestamp: Date.now() });

                await authenticationService.verifyTwoFactorLogin({ challengeToken: step1.challengeToken, code: otp, trustDevice: true }, IP, USER_AGENT);
            }

            const activeDevices = await trustedDevicesRepository.findActiveByUserId(user.id);
            expect(activeDevices).toHaveLength(env.MAX_TRUSTED_DEVICES_PER_USER);
            expect(trustedDevicesRepository.items[0].revokedAt).not.toBeNull();
            expect(trustedDevicesRepository.items[1].revokedAt).not.toBeNull();
        });

        it('AUDITORIA: deve registrar auth.token_reuse_detected ao detectar reuso de refresh token fora do grace period em refresh() e revokeByRawToken()', async () => {
            const now = new Date('2026-08-10T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(now);

            const expDate = new Date(now.getTime() + 60_000);
            const rawRefreshReuse = 'raw-token-reuse-refresh';
            const rawLogoutReuse = 'raw-token-reuse-logout';

            const idRefresh = await refreshTokensRepository.create('user-1', hashToken(rawRefreshReuse), expDate, IP, null, null, null, null, null);
            const idLogout = await refreshTokensRepository.create('user-2', hashToken(rawLogoutReuse), expDate, IP, null, null, null, null, null);

            refreshTokensRepository.items[0].revokedAt = new Date(now.getTime() - (env.GRACE_PERIOD_SECONDS + 15) * 1000);
            refreshTokensRepository.items[1].revokedAt = new Date(now.getTime() - (env.GRACE_PERIOD_SECONDS + 25) * 1000);

            await expect(authenticationService.refresh(rawRefreshReuse, IP, USER_AGENT)).rejects.toMatchObject({ statusCode: 401 });
            await expect(authenticationService.revokeByRawToken(rawLogoutReuse, 'user-2')).rejects.toMatchObject({ statusCode: 401 });

            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: 'user-1',
                action: AUDIT_ACTIONS.AUTH_TOKEN_REUSE_DETECTED,
                status: 'failure',
                entityType: 'session',
                entityId: idRefresh,
                subjectId: 'user-1',
                metadata: { source: 'refresh', diffInSeconds: env.GRACE_PERIOD_SECONDS + 15 },
            });
            expect(auditLogsRepository.items[1]).toMatchObject({
                actorId: 'user-2',
                action: AUDIT_ACTIONS.AUTH_TOKEN_REUSE_DETECTED,
                status: 'failure',
                entityType: 'session',
                entityId: idLogout,
                subjectId: 'user-2',
                metadata: { source: 'logout', diffInSeconds: env.GRACE_PERIOD_SECONDS + 25 },
            });
        });
    });
});
