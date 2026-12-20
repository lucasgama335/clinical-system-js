import { TransactionClient } from '@/database';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { hashToken } from '@/common/utils/hash-token';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import * as OTPAuth from 'otpauth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IUserSessionsRevocationProvider } from '../providers/authentication.provider';
import { OtpAuthTotpProvider } from '../providers/totp.provider';
import { ITwoFactorStateProvider, TwoFactorChallengeState } from '../providers/two-factor-state.provider';
import { TwoFactorService } from '../two-factor.service';
import { InMemoryRefreshTokensRepository } from './repositories/in-memory-refresh-tokens.repository';
import { InMemoryTrustedDevicesRepository } from './repositories/in-memory-trusted-devices.repository';
import { InMemoryUserBackupCodesRepository } from './repositories/in-memory-user-backup-codes.repository';

function generateTotpCode(secretBase32: string): string {
    return new OTPAuth.TOTP({
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secretBase32),
    }).generate();
}

describe('[UNIT TEST]: TwoFactorService (Gestão 2FA & Dispositivos Confiáveis)', () => {
    let usersRepository: InMemoryUsersRepository;
    let backupCodesRepository: InMemoryUserBackupCodesRepository;
    let trustedDevicesRepository: InMemoryTrustedDevicesRepository;
    let hashProvider: IHashProvider;
    let totpProvider: OtpAuthTotpProvider;
    let stateProvider: ITwoFactorStateProvider;
    let service: TwoFactorService;

    beforeEach(() => {
        usersRepository = new InMemoryUsersRepository();
        backupCodesRepository = new InMemoryUserBackupCodesRepository();
        trustedDevicesRepository = new InMemoryTrustedDevicesRepository();
        hashProvider = {
            hash: vi.fn(),
            compare: vi.fn().mockResolvedValue(true),
        };
        totpProvider = new OtpAuthTotpProvider();

        const setups = new Map<string, string>();
        const challenges = new Map<string, TwoFactorChallengeState>();
        const challengeAttempts = new Map<string, number>();
        const usedCounters = new Set<string>();
        const userTwoFactorFailures = new Map<string, number>();
        const userTwoFactorLocks = new Set<string>();
        const userTwoFactorAlertsSent = new Set<string>();

        stateProvider = {
            savePendingSetup: vi.fn(async (userId, secret) => {
                setups.set(userId, secret);
            }),
            getPendingSetup: vi.fn(async (userId) => setups.get(userId) ?? null),
            deletePendingSetup: vi.fn(async (userId) => {
                setups.delete(userId);
            }),
            saveLoginChallenge: vi.fn(async (hash, state) => {
                challenges.set(hash, state);
                challengeAttempts.delete(hash);
            }),
            getLoginChallenge: vi.fn(async (hash) => challenges.get(hash) ?? null),
            incrementChallengeAttempts: vi.fn(async (hash) => {
                const next = (challengeAttempts.get(hash) ?? 0) + 1;
                challengeAttempts.set(hash, next);
                return next;
            }),
            consumeLoginChallenge: vi.fn(async (hash) => {
                const existed = challenges.delete(hash);
                challengeAttempts.delete(hash);
                return existed;
            }),
            deleteLoginChallenge: vi.fn(async (hash) => {
                challenges.delete(hash);
                challengeAttempts.delete(hash);
            }),
            tryMarkTotpCounterUsed: vi.fn(async (userId, counter) => {
                const key = `${userId}:${counter}`;
                if (usedCounters.has(key)) return false;
                usedCounters.add(key);
                return true;
            }),
            releaseTotpCounterUsed: vi.fn(async (userId, counter) => {
                usedCounters.delete(`${userId}:${counter}`);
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

        service = new TwoFactorService(usersRepository, backupCodesRepository, trustedDevicesRepository, hashProvider, totpProvider, stateProvider);
    });

    it('setup + confirm: deve validar senha atual, criptografar o segredo com AAD do userId, ativar 2FA e gerar 8 códigos de recuperação hasheados', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

        const setupRes = await service.setup(user.id);
        expect(setupRes.otpauthUrl).toContain('otpauth://totp/');
        expect(setupRes.manualEntryKey).toBeTypeOf('string');

        // Enquanto não confirma, o usuário continua com 2FA desativado no banco
        expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(false);

        const validCode = generateTotpCode(setupRes.manualEntryKey);

        const confirmRes = await service.confirm(user.id, validCode, 'correct-pass');

        expect(hashProvider.compare).toHaveBeenCalledWith('correct-pass', user.passwordHash);
        expect(confirmRes.backupCodes).toHaveLength(8);
        expect(confirmRes.backupCodes[0]).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{2}$/);

        const updatedUser = await usersRepository.findById(user.id);
        expect(updatedUser?.isTwoFactorEnabled).toBe(true);
        // Segredo armazenado no formato versionado v1. vinculado ao userId (nunca igual ao Base32 puro)
        expect(updatedUser?.totpSecret?.startsWith('v1.')).toBe(true);
        expect(updatedUser?.totpSecret).not.toBe(setupRes.manualEntryKey);
        expect(totpProvider.decryptSecret(updatedUser!.totpSecret!, user.id)).toBe(setupRes.manualEntryKey);
        expect(totpProvider.decryptSecret(updatedUser!.totpSecret!, 'outro-user-id')).toBeNull();
        expect(backupCodesRepository.items).toHaveLength(8);
        // Códigos armazenados como hash (nunca texto puro)
        expect(backupCodesRepository.items.some((item) => confirmRes.backupCodes.includes(item.codeHash))).toBe(false);
    });

    it('SEGURANÇA (TOCTOU em confirm): deve lançar 409 e não sobrescrever backup codes se outra requisição ativar 2FA durante o hash', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const setupRes = await service.setup(user.id);
        const validCode = generateTotpCode(setupRes.manualEntryKey);

        await backupCodesRepository.replaceForUser(user.id, ['existing-backup-hash']);
        vi.spyOn(usersRepository, 'enableTwoFactorIfDisabled').mockResolvedValueOnce(null);

        await expect(service.confirm(user.id, validCode, 'correct-pass')).rejects.toMatchObject({
            statusCode: 409,
            message: 'A autenticação em dois fatores já está ativada nesta conta.',
        });
        expect(backupCodesRepository.items.map((item) => item.codeHash)).toEqual(['existing-backup-hash']);
    });

    it('TRANSAÇÃO (confirm): se o commit falhar após consumir o TOTP, deve liberar o contador anti-replay', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const setupRes = await service.setup(user.id);
        const validCode = generateTotpCode(setupRes.manualEntryKey);
        const fakeTx = { id: 'tx-confirm-commit-fail' } as unknown as TransactionClient;
        vi.spyOn(usersRepository, 'transaction').mockImplementationOnce(async (fn) => {
            await fn(fakeTx);
            throw new Error('commit failed');
        });

        await expect(service.confirm(user.id, validCode, 'correct-pass')).rejects.toThrow('commit failed');

        expect(stateProvider.tryMarkTotpCounterUsed).toHaveBeenCalledTimes(1);
        const consumedCounter = vi.mocked(stateProvider.tryMarkTotpCounterUsed).mock.calls[0][1];
        expect(stateProvider.releaseTotpCounterUsed).toHaveBeenCalledWith(user.id, consumedCounter);
        expect(await stateProvider.tryMarkTotpCounterUsed(user.id, consumedCounter)).toBe(true);
    });

    it('SEGURANÇA (rotação de chave 2FA): OtpAuthTotpProvider deve descriptografar segredos e validar backup codes cifrados/hasheados pela chave anterior via previousEncryptionKey', async () => {
        const oldKey = '11111111111111111111111111111111';
        const newKey = '22222222222222222222222222222222';
        const providerOld = new OtpAuthTotpProvider({ primaryEncryptionKey: oldKey });
        const providerRotating = new OtpAuthTotpProvider({ primaryEncryptionKey: newKey, previousEncryptionKey: oldKey });
        const providerNewOnly = new OtpAuthTotpProvider({ primaryEncryptionKey: newKey });

        const { secretBase32 } = providerOld.generateSecret('ana@vertice.com');
        const encryptedWithOld = providerOld.encryptSecret(secretBase32, 'user-rot-1');

        expect(providerRotating.decryptSecret(encryptedWithOld, 'user-rot-1')).toBe(secretBase32);
        expect(providerRotating.decryptSecret(encryptedWithOld, 'outro-user')).toBeNull();
        expect(providerNewOnly.decryptSecret(encryptedWithOld, 'user-rot-1')).toBeNull();

        // Backup code gerado antes da rotação continua sendo aceito em disable() durante a janela de rotação
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        await usersRepository.updateTwoFactor(user.id, providerOld.encryptSecret(secretBase32, user.id), true);
        const [legacyBackupCode] = providerOld.generateBackupCodes(1);
        await backupCodesRepository.replaceForUser(user.id, [providerOld.hashBackupCode(user.id, legacyBackupCode)]);

        const rotatingService = new TwoFactorService(usersRepository, backupCodesRepository, trustedDevicesRepository, hashProvider, providerRotating, stateProvider);
        await rotatingService.disable(user.id, { password: 'correct-pass', recoveryCode: legacyBackupCode });

        expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(false);
        expect(backupCodesRepository.items).toHaveLength(0);
    });

    it('SEGURANÇA (confirm): deve rejeitar com 400 se a senha atual estiver errada sem consumir o setup nem o código TOTP', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const setupRes = await service.setup(user.id);
        const validCode = generateTotpCode(setupRes.manualEntryKey);

        vi.spyOn(hashProvider, 'compare').mockResolvedValueOnce(false);
        await expect(service.confirm(user.id, validCode, 'wrong-pass')).rejects.toMatchObject({
            statusCode: 400,
            message: 'A senha atual está errada.',
        });

        expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(false);
        expect(stateProvider.tryMarkTotpCounterUsed).not.toHaveBeenCalled();
    });

    it('confirm: deve rejeitar com 400 se o código TOTP for inválido ou o setup tiver expirado', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));

        await expect(service.confirm(user.id, '123456', 'correct-pass')).rejects.toMatchObject({ statusCode: 400 });

        await service.setup(user.id);
        await expect(service.confirm(user.id, '000000', 'correct-pass')).rejects.toMatchObject({ statusCode: 400 });
    });

    it('disable: deve exigir senha + código TOTP válido (com anti-replay), limpar segredo, backup codes e trusted devices', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const { secretBase32 } = totpProvider.generateSecret(user.email);
        const encryptedSecret = totpProvider.encryptSecret(secretBase32, user.id);

        await usersRepository.updateTwoFactor(user.id, encryptedSecret, true);
        await backupCodesRepository.replaceForUser(user.id, ['hash-1', 'hash-2']);
        await trustedDevicesRepository.create({
            userId: user.id,
            tokenHash: hashToken('device-raw-1'),
            expiresAt: new Date(Date.now() + 60_000),
            ipAddress: '127.0.0.1',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
        });

        const validCode = generateTotpCode(secretBase32);

        // Senha errada
        vi.spyOn(hashProvider, 'compare').mockResolvedValueOnce(false);
        await expect(service.disable(user.id, { password: 'wrong-pass', code: validCode })).rejects.toMatchObject({
            statusCode: 400,
            message: 'A senha atual está errada.',
        });

        // Código TOTP inválido
        await expect(service.disable(user.id, { password: 'correct-pass', code: '000000' })).rejects.toMatchObject({
            statusCode: 400,
            message: 'Código de verificação inválido.',
        });

        // Desativação bem-sucedida com senha + código TOTP
        await service.disable(user.id, { password: 'correct-pass', code: validCode });

        const updatedUser = await usersRepository.findById(user.id);
        expect(updatedUser?.isTwoFactorEnabled).toBe(false);
        expect(updatedUser?.totpSecret).toBeNull();
        expect(backupCodesRepository.items).toHaveLength(0);
        expect(await trustedDevicesRepository.findActiveByUserId(user.id)).toHaveLength(0);
    });

    it('SEGURANÇA (disable): deve permitir desativar com código de recuperação válido e rejeitar código de recuperação inválido/já usado', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const { secretBase32 } = totpProvider.generateSecret(user.email);
        await usersRepository.updateTwoFactor(user.id, totpProvider.encryptSecret(secretBase32, user.id), true);

        const [validRecovery] = totpProvider.generateBackupCodes(1);
        await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, validRecovery)]);

        await expect(service.disable(user.id, { password: 'correct-pass', recoveryCode: 'INVALID-CODE' })).rejects.toMatchObject({
            statusCode: 400,
            message: 'Código de recuperação inválido ou já utilizado.',
        });
        expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(true);

        await service.disable(user.id, { password: 'correct-pass', recoveryCode: validRecovery });

        const updatedUser = await usersRepository.findById(user.id);
        expect(updatedUser?.isTwoFactorEnabled).toBe(false);
        expect(updatedUser?.totpSecret).toBeNull();
        expect(backupCodesRepository.items).toHaveLength(0);
    });

    it('SEGURANÇA (regenerateBackupCodes): deve exigir senha + TOTP válido (com anti-replay) e revalidar 2FA sob lock antes de substituir os códigos antigos por 8 novos', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const { secretBase32 } = totpProvider.generateSecret(user.email);
        await usersRepository.updateTwoFactor(user.id, totpProvider.encryptSecret(secretBase32, user.id), true);
        await backupCodesRepository.replaceForUser(user.id, ['old-hash']);

        const validCode = generateTotpCode(secretBase32);

        // Senha incorreta não substitui os códigos nem consome o TOTP
        vi.spyOn(hashProvider, 'compare').mockResolvedValueOnce(false);
        await expect(service.regenerateBackupCodes(user.id, 'wrong-pass', validCode)).rejects.toMatchObject({
            statusCode: 400,
            message: 'A senha atual está errada.',
        });
        expect(backupCodesRepository.items.map((item) => item.codeHash)).toEqual(['old-hash']);
        expect(stateProvider.tryMarkTotpCounterUsed).not.toHaveBeenCalled();

        // Código TOTP inválido bloqueia a regeneração
        await expect(service.regenerateBackupCodes(user.id, 'correct-pass', '000000')).rejects.toMatchObject({
            statusCode: 400,
            message: 'Código de verificação inválido.',
        });
        expect(backupCodesRepository.items.map((item) => item.codeHash)).toEqual(['old-hash']);

        // Senha + TOTP válidos substituem os códigos antigos por 8 novos
        const { backupCodes } = await service.regenerateBackupCodes(user.id, 'correct-pass', validCode);

        expect(backupCodes).toHaveLength(8);
        expect(backupCodesRepository.items).toHaveLength(8);
        expect(backupCodesRepository.items.some((item) => item.codeHash === 'old-hash')).toBe(false);

        // Anti-replay: reutilizar o mesmo código TOTP na mesma janela é bloqueado
        await expect(service.regenerateBackupCodes(user.id, 'correct-pass', validCode)).rejects.toMatchObject({
            statusCode: 400,
            message: 'Este código já foi utilizado. Aguarde a geração de um novo código.',
        });
    });

    it('TRANSAÇÃO (regenerateBackupCodes): se a transação falhar após consumir o TOTP, deve liberar o contador anti-replay', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const { secretBase32 } = totpProvider.generateSecret(user.email);
        await usersRepository.updateTwoFactor(user.id, totpProvider.encryptSecret(secretBase32, user.id), true);
        const validCode = generateTotpCode(secretBase32);
        const fakeTx = { id: 'tx-regenerate-fail' } as unknown as TransactionClient;
        vi.spyOn(usersRepository, 'transaction').mockImplementationOnce(async (fn) => {
            await fn(fakeTx);
            throw new Error('commit failed');
        });

        await expect(service.regenerateBackupCodes(user.id, 'correct-pass', validCode)).rejects.toThrow('commit failed');

        expect(stateProvider.tryMarkTotpCounterUsed).toHaveBeenCalledTimes(1);
        const consumedCounter = vi.mocked(stateProvider.tryMarkTotpCounterUsed).mock.calls[0][1];
        expect(stateProvider.releaseTotpCounterUsed).toHaveBeenCalledWith(user.id, consumedCounter);
        expect(await stateProvider.tryMarkTotpCounterUsed(user.id, consumedCounter)).toBe(true);
    });

    it('trustedDevices: deve listar marcando isCurrent sem expor tokenHash e permitir revogar um dispositivo', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        const currentRaw = 'trusted-raw-current';
        const d1 = await trustedDevicesRepository.create({
            userId: user.id,
            tokenHash: hashToken(currentRaw),
            expiresAt: new Date(Date.now() + 60_000),
            ipAddress: '127.0.0.1',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
        });
        const d2 = await trustedDevicesRepository.create({
            userId: user.id,
            tokenHash: hashToken('other-device'),
            expiresAt: new Date(Date.now() + 60_000),
            ipAddress: '127.0.0.1',
            browser: 'Safari',
            os: 'iOS',
            deviceType: 'mobile',
        });

        const list = await service.listTrustedDevices(user.id, currentRaw);
        expect(list).toHaveLength(2);
        expect(list.every((d) => !('tokenHash' in d))).toBe(true);
        expect(list.find((d) => d.id === d1.id)?.isCurrent).toBe(true);
        expect(list.find((d) => d.id === d2.id)?.isCurrent).toBe(false);

        const rev2 = await service.revokeTrustedDevice(user.id, d2.id, currentRaw);
        expect(rev2.isCurrentDevice).toBe(false);
        expect(await service.listTrustedDevices(user.id, currentRaw)).toHaveLength(1);

        const rev1 = await service.revokeTrustedDevice(user.id, d1.id, currentRaw);
        expect(rev1.isCurrentDevice).toBe(true);
        expect(await service.listTrustedDevices(user.id, currentRaw)).toHaveLength(0);
    });

    it('getStatus: deve retornar status consolidado de 2FA, backup codes restantes e total de dispositivos ativos', async () => {
        const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
        expect(await service.getStatus(user.id)).toEqual({
            isTwoFactorEnabled: false,
            remainingBackupCodes: 0,
            trustedDevicesCount: 0,
        });

        await usersRepository.updateTwoFactor(user.id, 'encrypted-secret', true);
        await backupCodesRepository.replaceForUser(user.id, ['h1', 'h2', 'h3']);
        await backupCodesRepository.consumeByHash(user.id, 'h1');
        await trustedDevicesRepository.create({
            userId: user.id,
            tokenHash: hashToken('d1'),
            expiresAt: new Date(Date.now() + 60_000),
            ipAddress: '127.0.0.1',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
        });

        expect(await service.getStatus(user.id)).toEqual({
            isTwoFactorEnabled: true,
            remainingBackupCodes: 2,
            trustedDevicesCount: 1,
        });
    });

    describe('disable com revogação de sessões e transação', () => {
        const buildSessionDeps = () => {
            const refreshTokenRepository = new InMemoryRefreshTokensRepository();
            const revocationProvider = {
                markTokensRevokedInCache: vi.fn().mockResolvedValue(undefined),
                invalidateRevokedAtCache: vi.fn().mockResolvedValue(undefined),
                markUserActiveInCache: vi.fn().mockResolvedValue(undefined),
                markUserRevokedInCache: vi.fn().mockResolvedValue(undefined),
            } as unknown as IUserSessionsRevocationProvider;
            const auditLogger: IAuditLogger = {
                record: vi.fn().mockResolvedValue(undefined),
                recordBestEffort: vi.fn().mockResolvedValue(undefined),
            };
            const fullService = new TwoFactorService(
                usersRepository,
                backupCodesRepository,
                trustedDevicesRepository,
                hashProvider,
                totpProvider,
                stateProvider,
                auditLogger,
                refreshTokenRepository,
                revocationProvider,
            );
            return { refreshTokenRepository, revocationProvider, auditLogger, fullService };
        };

        const createEnabledUser = async () => {
            const user = await usersRepository.create(makeCreateUser({ isEmailConfirmed: true }));
            const { secretBase32 } = totpProvider.generateSecret(user.email);
            await usersRepository.updateTwoFactor(user.id, totpProvider.encryptSecret(secretBase32, user.id), true);
            return { user, secretBase32 };
        };

        it('deve revogar refresh tokens e sessões do usuário, gravar tokensRevokedAt e propagar revogação para o cache', async () => {
            const { user, secretBase32 } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, auditLogger, fullService } = buildSessionDeps();

            const otherUserTokenId = await refreshTokenRepository.create('other-user', 'hash-other', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const userTokenId = await refreshTokenRepository.create(user.id, 'hash-user', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const validCode = generateTotpCode(secretBase32);

            await fullService.disable(user.id, { password: 'correct-pass', code: validCode });

            const updatedUser = await usersRepository.findById(user.id);
            expect(updatedUser?.isTwoFactorEnabled).toBe(false);
            expect(updatedUser?.totpSecret).toBeNull();
            expect(updatedUser?.tokensRevokedAt).toBeInstanceOf(Date);

            const userToken = await refreshTokenRepository.findById(userTokenId);
            expect(userToken?.revokedAt).toBeInstanceOf(Date);
            expect(userToken!.expiresAt.getTime()).toBeLessThan(Date.now());
            const otherToken = await refreshTokenRepository.findById(otherUserTokenId);
            expect(otherToken?.revokedAt).toBeNull();

            expect(revocationProvider.markTokensRevokedInCache).toHaveBeenCalledTimes(1);
            const [cacheUserId, cacheRevokedAt] = vi.mocked(revocationProvider.markTokensRevokedInCache!).mock.calls[0];
            expect(cacheUserId).toBe(user.id);
            expect(cacheRevokedAt?.getTime()).toBe(updatedUser?.tokensRevokedAt?.getTime());
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: user.id,
                    action: AUDIT_ACTIONS.AUTH_2FA_DISABLED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: { method: 'totp', revokedAllSessions: true },
                }),
                // transação real (tx) encaminhada ao logger de auditoria
                undefined,
            );
            expect(stateProvider.deletePendingSetup).toHaveBeenCalledWith(user.id);
        });

        it('SEGURANÇA (TOCTOU): deve rejeitar com 409 e não revogar sessões se a senha mudar antes do lock transacional', async () => {
            const { user, secretBase32 } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, fullService } = buildSessionDeps();
            await backupCodesRepository.replaceForUser(user.id, ['hash-backup']);
            await trustedDevicesRepository.create({
                userId: user.id,
                tokenHash: hashToken('device-raw'),
                expiresAt: new Date(Date.now() + 60_000),
                ipAddress: '127.0.0.1',
                browser: 'Chrome',
                os: 'Windows',
                deviceType: 'desktop',
            });
            const tokenId = await refreshTokenRepository.create(user.id, 'hash-token', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const currentUser = (await usersRepository.findById(user.id))!;
            vi.spyOn(usersRepository, 'findByIdForUpdate').mockResolvedValueOnce({ ...currentUser, passwordHash: 'changed-password-hash' });

            await expect(fullService.disable(user.id, { password: 'correct-pass', code: generateTotpCode(secretBase32) })).rejects.toMatchObject({
                statusCode: 409,
                message: 'A senha da conta foi alterada recentemente. Tente novamente.',
            });

            const stored = await usersRepository.findById(user.id);
            expect(stored?.isTwoFactorEnabled).toBe(true);
            expect(stored?.tokensRevokedAt).toBeNull();
            expect(stored?.totpSecret).not.toBeNull();
            expect(backupCodesRepository.items.map((item) => item.codeHash)).toEqual(['hash-backup']);
            expect(await trustedDevicesRepository.findActiveByUserId(user.id)).toHaveLength(1);
            expect((await refreshTokenRepository.findById(tokenId))?.revokedAt).toBeNull();
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
            expect(stateProvider.deletePendingSetup).not.toHaveBeenCalled();
        });

        it('SEGURANÇA (TOCTOU): deve rejeitar com 409 sem consumir recovery code se o segredo 2FA mudar durante o fluxo', async () => {
            const { user } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, fullService } = buildSessionDeps();
            const [recoveryCode] = totpProvider.generateBackupCodes(1);
            await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)]);
            const tokenId = await refreshTokenRepository.create(user.id, 'hash-token', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const currentUser = (await usersRepository.findById(user.id))!;
            vi.spyOn(usersRepository, 'findByIdForUpdate').mockResolvedValueOnce({ ...currentUser, totpSecret: 'rotated-secret' });

            await expect(fullService.disable(user.id, { password: 'correct-pass', recoveryCode })).rejects.toMatchObject({
                statusCode: 409,
                message: 'A configuração de 2FA foi alterada recentemente. Tente novamente.',
            });

            expect(await backupCodesRepository.countRemaining(user.id)).toBe(1);
            expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(true);
            expect((await refreshTokenRepository.findById(tokenId))?.revokedAt).toBeNull();
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
        });

        it('SEGURANÇA (TOCTOU): deve rejeitar com 401 sem consumir recovery code nem revogar sessões quando a conta for suspensa antes do lock', async () => {
            const { user } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, fullService } = buildSessionDeps();
            const [recoveryCode] = totpProvider.generateBackupCodes(1);
            await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)]);
            const tokenId = await refreshTokenRepository.create(user.id, 'hash-token', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const currentUser = (await usersRepository.findById(user.id))!;
            vi.spyOn(usersRepository, 'findByIdForUpdate').mockResolvedValueOnce({ ...currentUser, isActive: false });

            await expect(fullService.disable(user.id, { password: 'correct-pass', recoveryCode })).rejects.toMatchObject({
                statusCode: 401,
                message: 'Conta suspensa ou inativa. Entre em contato com o administrador.',
            });

            expect(await backupCodesRepository.countRemaining(user.id)).toBe(1);
            expect((await refreshTokenRepository.findById(tokenId))?.revokedAt).toBeNull();
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
        });

        it('código de recuperação inválido não deve revogar sessões, trusted devices nem apagar backup codes', async () => {
            const { user } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, fullService } = buildSessionDeps();
            const [validRecovery] = totpProvider.generateBackupCodes(1);
            await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, validRecovery)]);
            await trustedDevicesRepository.create({
                userId: user.id,
                tokenHash: hashToken('device-raw'),
                expiresAt: new Date(Date.now() + 60_000),
                ipAddress: '127.0.0.1',
                browser: 'Chrome',
                os: 'Windows',
                deviceType: 'desktop',
            });
            const tokenId = await refreshTokenRepository.create(user.id, 'hash-token', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);

            await expect(fullService.disable(user.id, { password: 'correct-pass', recoveryCode: 'INVALID-CODE' })).rejects.toMatchObject({
                statusCode: 400,
                message: 'Código de recuperação inválido ou já utilizado.',
            });

            expect(await backupCodesRepository.countRemaining(user.id)).toBe(1);
            expect(await trustedDevicesRepository.findActiveByUserId(user.id)).toHaveLength(1);
            expect((await refreshTokenRepository.findById(tokenId))?.revokedAt).toBeNull();
            expect((await usersRepository.findById(user.id))?.isTwoFactorEnabled).toBe(true);
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
        });

        it('TRANSAÇÃO: deve consumir recovery code, limpar 2FA/backup/devices e revogar tokens usando o MESMO tx antes de auditar', async () => {
            const { user } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, auditLogger, fullService } = buildSessionDeps();
            const [recoveryCode] = totpProvider.generateBackupCodes(1);
            await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)]);
            await refreshTokenRepository.create(user.id, 'hash-token', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            const fakeTx = { id: 'tx-1' } as unknown as TransactionClient;
            const txSpy = vi.spyOn(usersRepository, 'transaction').mockImplementation(async (fn) => fn(fakeTx));
            const consumeSpy = vi.spyOn(backupCodesRepository, 'consumeByAnyHash');
            const updateTwoFactorSpy = vi.spyOn(usersRepository, 'updateTwoFactor');
            const deleteBackupSpy = vi.spyOn(backupCodesRepository, 'deleteAllByUser');
            const revokeDevicesSpy = vi.spyOn(trustedDevicesRepository, 'revokeAllByUser');
            const setRevokedAtSpy = vi.spyOn(usersRepository, 'setTokensRevokedAt');
            const revokeTokensSpy = vi.spyOn(refreshTokenRepository, 'revokeAllTokensByUser');
            const recordSpy = vi.mocked(auditLogger.record);

            await fullService.disable(user.id, { password: 'correct-pass', recoveryCode });

            expect(txSpy).toHaveBeenCalledTimes(1);
            expect(consumeSpy).toHaveBeenCalledWith(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)], fakeTx);
            expect(updateTwoFactorSpy).toHaveBeenCalledWith(user.id, null, false, fakeTx);
            expect(deleteBackupSpy).toHaveBeenCalledWith(user.id, fakeTx);
            expect(revokeDevicesSpy).toHaveBeenCalledWith(user.id, undefined, fakeTx);
            expect(setRevokedAtSpy).toHaveBeenCalledWith(user.id, expect.any(Date), fakeTx);
            expect(revokeTokensSpy).toHaveBeenCalledWith(user.id, undefined, fakeTx);
            expect(recordSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.AUTH_2FA_DISABLED,
                    metadata: { method: 'recovery_code', revokedAllSessions: true },
                }),
                fakeTx,
            );
            const consumeOrder = consumeSpy.mock.invocationCallOrder[0];
            const auditOrder = recordSpy.mock.invocationCallOrder[0];
            const cacheOrder = vi.mocked(revocationProvider.markTokensRevokedInCache!).mock.invocationCallOrder[0];
            expect(consumeOrder).toBeLessThan(auditOrder);
            expect(auditOrder).toBeLessThan(cacheOrder);
            expect(stateProvider.deletePendingSetup).toHaveBeenCalledWith(user.id);
        });

        it('ATOMICIDADE: se a auditoria falhar dentro da transação, não propaga revogação para o cache nem limpa setup pendente', async () => {
            const { user } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, auditLogger, fullService } = buildSessionDeps();
            const [recoveryCode] = totpProvider.generateBackupCodes(1);
            await backupCodesRepository.replaceForUser(user.id, [totpProvider.hashBackupCode(user.id, recoveryCode)]);
            const fakeTx = { id: 'tx-rollback' } as unknown as TransactionClient;
            vi.spyOn(usersRepository, 'transaction').mockImplementation(async (fn) => fn(fakeTx));
            vi.mocked(auditLogger.record).mockRejectedValueOnce(new Error('Audit failure'));

            await expect(fullService.disable(user.id, { password: 'correct-pass', recoveryCode })).rejects.toThrow('Audit failure');

            expect(auditLogger.record).toHaveBeenCalledWith(expect.objectContaining({ action: AUDIT_ACTIONS.AUTH_2FA_DISABLED }), fakeTx);
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
            expect(stateProvider.deletePendingSetup).not.toHaveBeenCalled();
            // A revogação em si foi encaminhada ao repositório de refresh tokens com o tx (rollback real fica a cargo do PostgreSQL)
            expect(refreshTokenRepository.items[0]?.revokedAt).not.toBeNull();
        });

        it('TRANSAÇÃO: se o commit falhar após consumir o TOTP, deve liberar o contador anti-replay', async () => {
            const { user, secretBase32 } = await createEnabledUser();
            const { refreshTokenRepository, revocationProvider, fullService } = buildSessionDeps();
            const validCode = generateTotpCode(secretBase32);
            const fakeTx = { id: 'tx-commit-fail' } as unknown as TransactionClient;
            vi.spyOn(usersRepository, 'transaction').mockImplementationOnce(async (fn) => {
                await fn(fakeTx);
                throw new Error('commit failed');
            });

            await expect(fullService.disable(user.id, { password: 'correct-pass', code: validCode })).rejects.toThrow('commit failed');

            expect(stateProvider.tryMarkTotpCounterUsed).toHaveBeenCalledTimes(1);
            const consumedCounter = vi.mocked(stateProvider.tryMarkTotpCounterUsed).mock.calls[0][1];
            expect(stateProvider.releaseTotpCounterUsed).toHaveBeenCalledWith(user.id, consumedCounter);
            // O código pode ser reutilizado após o rollback
            expect(await stateProvider.tryMarkTotpCounterUsed(user.id, consumedCounter)).toBe(true);
            expect(revocationProvider.markTokensRevokedInCache).not.toHaveBeenCalled();
            expect(stateProvider.deletePendingSetup).not.toHaveBeenCalled();
            expect(refreshTokenRepository.items).toHaveLength(0);
        });
    });
});
