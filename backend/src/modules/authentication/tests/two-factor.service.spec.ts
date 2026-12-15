import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { hashToken } from '@/common/utils/hash-token';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import * as OTPAuth from 'otpauth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OtpAuthTotpProvider } from '../providers/totp.provider';
import { ITwoFactorStateProvider, TwoFactorChallengeState } from '../providers/two-factor-state.provider';
import { TwoFactorService } from '../two-factor.service';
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
});
