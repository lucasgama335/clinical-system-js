import { AppError } from '@/common/exceptions/AppError';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { hashToken } from '@/common/utils/hash-token';
import { env } from '@/env';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IAuditLogger, noopAuditLogger } from '../audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '../audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider, persistGlobalRevocationInCache } from './providers/authentication.provider';
import { ITotpProvider } from './providers/totp.provider';
import { ITwoFactorStateProvider } from './providers/two-factor-state.provider';
import { IRefreshTokensRepository } from './repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from './repositories/trusted-devices.repository';
import { IUserBackupCodesRepository } from './repositories/user-backup-codes.repository';
import { DisableTwoFactorDTO } from './schemas/two-factor.schemas';
import { SafeTrustedDevice } from './types/authentication.types';
export interface TwoFactorStatusResponse {
    isTwoFactorEnabled: boolean;
    remainingBackupCodes: number;
    trustedDevicesCount: number;
}
export interface TwoFactorSetupResponse {
    otpauthUrl: string;
    manualEntryKey: string;
    expiresInSeconds: number;
}
export class TwoFactorService {
    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly userBackupCodesRepository: IUserBackupCodesRepository,
        private readonly trustedDevicesRepository: ITrustedDevicesRepository,
        private readonly hashProvider: IHashProvider,
        private readonly totpProvider: ITotpProvider,
        private readonly twoFactorStateProvider: ITwoFactorStateProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly refreshTokenRepository?: IRefreshTokensRepository,
        private readonly userSessionRevocationProvider?: IUserSessionsRevocationProvider,
    ) {}
    private verifyTotpCodeOrThrow(userId: string, encryptedTotpSecret: string, code: string): number {
        const secretBase32 = this.totpProvider.decryptSecret(encryptedTotpSecret, userId);
        if (!secretBase32) {
            throw new AppError('Não foi possível validar o segundo fator. Contate o suporte.', 500);
        }
        const validatedCounter = this.totpProvider.verifyCode(secretBase32, code);
        if (validatedCounter === null) {
            throw new AppError('Código de verificação inválido.', 400);
        }
        return validatedCounter;
    }

    private async consumeTotpCounterOrThrow(userId: string, counter: number): Promise<void> {
        const isFirstUse = await this.twoFactorStateProvider.tryMarkTotpCounterUsed(userId, counter);
        if (!isFirstUse) {
            throw new AppError('Este código já foi utilizado. Aguarde a geração de um novo código.', 400);
        }
    }

    private async runWithTotpCounterCompensation<T>(
        userId: string,
        operation: (markConsumed: (counter: number) => Promise<void>) => Promise<T>,
    ): Promise<T> {
        let consumedCounter: number | null = null;
        const markConsumed = async (counter: number): Promise<void> => {
            await this.consumeTotpCounterOrThrow(userId, counter);
            consumedCounter = counter;
        };
        try {
            return await operation(markConsumed);
        } catch (error) {
            if (consumedCounter !== null) {
                // Falha na transação/commit após o consumo: libera o contador para reutilização do código.
                await this.twoFactorStateProvider.releaseTotpCounterUsed(userId, consumedCounter);
            }
            throw error;
        }
    }
    async getStatus(userId: string): Promise<TwoFactorStatusResponse> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const [remainingBackupCodes, activeDevices] = await Promise.all([
            user.isTwoFactorEnabled ? this.userBackupCodesRepository.countRemaining(userId) : Promise.resolve(0),
            this.trustedDevicesRepository.findActiveByUserId(userId),
        ]);
        return {
            isTwoFactorEnabled: user.isTwoFactorEnabled,
            remainingBackupCodes,
            trustedDevicesCount: activeDevices.length,
        };
    }
    async setup(userId: string): Promise<TwoFactorSetupResponse> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (user.isTwoFactorEnabled) {
            throw new AppError('A autenticação em dois fatores já está ativada nesta conta.', 409);
        }
        const { secretBase32, otpauthUrl } = this.totpProvider.generateSecret(user.email);
        const encryptedSecret = this.totpProvider.encryptSecret(secretBase32, userId);
        await this.twoFactorStateProvider.savePendingSetup(userId, encryptedSecret, env.TWO_FACTOR_SETUP_TTL_SECONDS);
        return {
            otpauthUrl,
            manualEntryKey: secretBase32,
            expiresInSeconds: env.TWO_FACTOR_SETUP_TTL_SECONDS,
        };
    }
    async confirm(userId: string, code: string, password: string): Promise<{ backupCodes: string[] }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (user.isTwoFactorEnabled) {
            throw new AppError('A autenticação em dois fatores já está ativada nesta conta.', 409);
        }
        const passwordMatch = await this.hashProvider.compare(password, user.passwordHash);
        if (!passwordMatch) {
            throw new AppError('A senha atual está errada.', 400);
        }
        const encryptedSecret = await this.twoFactorStateProvider.getPendingSetup(userId);
        if (!encryptedSecret) {
            throw new AppError('Configuração de 2FA expirada ou não iniciada. Gere um novo QR Code.', 400);
        }
        const secretBase32 = this.totpProvider.decryptSecret(encryptedSecret, userId);
        if (!secretBase32) {
            await this.twoFactorStateProvider.deletePendingSetup(userId);
            throw new AppError('Configuração de 2FA inválida. Gere um novo QR Code.', 400);
        }
        const validatedCounter = this.totpProvider.verifyCode(secretBase32, code);
        if (validatedCounter === null) {
            throw new AppError('Código de verificação inválido. Verifique o horário do seu dispositivo e tente novamente.', 400);
        }
        const backupCodes = this.totpProvider.generateBackupCodes(8);
        const backupCodeHashes = backupCodes.map((raw) => this.totpProvider.hashBackupCode(userId, raw));
        await this.runWithTotpCounterCompensation(userId, async (markTotpConsumed) => {
            await this.userRepository.transaction(async (tx) => {
                await markTotpConsumed(validatedCounter);
                const activated = await this.userRepository.enableTwoFactorIfDisabled(userId, encryptedSecret, tx);
                if (!activated) {
                    throw new AppError('A autenticação em dois fatores já está ativada nesta conta.', 409);
                }
                await this.userBackupCodesRepository.replaceForUser(userId, backupCodeHashes, tx);
                await this.auditLogger.record(
                    {
                        actorId: userId,
                        action: AUDIT_ACTIONS.AUTH_2FA_ENABLED,
                        entityType: 'user',
                        entityId: userId,
                        subjectId: userId,
                    },
                    tx,
                );
            });
        });
        await this.twoFactorStateProvider.deletePendingSetup(userId);
        return { backupCodes };
    }
    async disable(userId: string, data: DisableTwoFactorDTO): Promise<void> {
        if (!data.code && !data.recoveryCode) {
            throw new AppError('Informe o código de 6 dígitos ou um código de recuperação.', 400);
        }
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (!user.isTwoFactorEnabled || !user.totpSecret) {
            throw new AppError('A autenticação em dois fatores não está ativada nesta conta.', 400);
        }
        const passwordMatch = await this.hashProvider.compare(data.password, user.passwordHash);
        if (!passwordMatch) {
            throw new AppError('A senha atual está errada.', 400);
        }
        const expectedPasswordHash = user.passwordHash;
        const expectedTotpSecret = user.totpSecret;
        let recoveryCodeHashes: string[] | null = null;
        let totpCounter: number | null = null;
        if (data.code) {
            totpCounter = this.verifyTotpCodeOrThrow(userId, expectedTotpSecret, data.code);
        } else if (data.recoveryCode) {
            recoveryCodeHashes = this.totpProvider.hashBackupCodeCandidates(userId, data.recoveryCode);
        }
        const revokedAt = new Date();
        await this.runWithTotpCounterCompensation(userId, async (markTotpConsumed) => {
            await this.userRepository.transaction(async (tx) => {
                const lockedUser = await this.userRepository.findByIdForUpdate(userId, tx);
                if (!lockedUser || !lockedUser.isActive) {
                    throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
                }
                if (lockedUser.passwordHash !== expectedPasswordHash) {
                    throw new AppError('A senha da conta foi alterada recentemente. Tente novamente.', 409);
                }
                if (!lockedUser.isTwoFactorEnabled || !lockedUser.totpSecret) {
                    throw new AppError('A autenticação em dois fatores não está ativada nesta conta.', 400);
                }
                if (lockedUser.totpSecret !== expectedTotpSecret) {
                    throw new AppError('A configuração de 2FA foi alterada recentemente. Tente novamente.', 409);
                }
                if (recoveryCodeHashes) {
                    const consumed = await this.userBackupCodesRepository.consumeByAnyHash(userId, recoveryCodeHashes, tx);
                    if (!consumed) {
                        throw new AppError('Código de recuperação inválido ou já utilizado.', 400);
                    }
                }
                if (totpCounter !== null) {
                    await markTotpConsumed(totpCounter);
                }
                await this.userRepository.updateTwoFactor(userId, null, false, tx);
                await this.userBackupCodesRepository.deleteAllByUser(userId, tx);
                await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
                await this.userRepository.setTokensRevokedAt(userId, revokedAt, tx);
                if (this.refreshTokenRepository) {
                    await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
                }
                await this.auditLogger.record(
                    {
                        actorId: userId,
                        action: AUDIT_ACTIONS.AUTH_2FA_DISABLED,
                        entityType: 'user',
                        entityId: userId,
                        subjectId: userId,
                        metadata: {
                            method: data.code ? 'totp' : 'recovery_code',
                            revokedAllSessions: Boolean(this.refreshTokenRepository),
                        },
                    },
                    tx,
                );
            });
        });
        await Promise.all([this.twoFactorStateProvider.deletePendingSetup(userId), persistGlobalRevocationInCache(this.userSessionRevocationProvider, userId, revokedAt)]);
    }
    async regenerateBackupCodes(userId: string, password: string, code: string): Promise<{ backupCodes: string[] }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (!user.isTwoFactorEnabled || !user.totpSecret) {
            throw new AppError('Ative a autenticação em dois fatores antes de gerar códigos de recuperação.', 400);
        }
        const passwordMatch = await this.hashProvider.compare(password, user.passwordHash);
        if (!passwordMatch) {
            throw new AppError('A senha atual está errada.', 400);
        }
        const validatedCounter = this.verifyTotpCodeOrThrow(userId, user.totpSecret, code);
        const backupCodes = this.totpProvider.generateBackupCodes(8);
        const backupCodeHashes = backupCodes.map((raw) => this.totpProvider.hashBackupCode(userId, raw));
        await this.runWithTotpCounterCompensation(userId, async (markTotpConsumed) => {
            await this.userRepository.transaction(async (tx) => {
                const lockedUser = await this.userRepository.findByIdForUpdate(userId, tx);
                if (!lockedUser || !lockedUser.isTwoFactorEnabled) {
                    throw new AppError('Ative a autenticação em dois fatores antes de gerar códigos de recuperação.', 400);
                }
                await markTotpConsumed(validatedCounter);
                await this.userBackupCodesRepository.replaceForUser(userId, backupCodeHashes, tx);
                await this.auditLogger.record(
                    {
                        actorId: userId,
                        action: AUDIT_ACTIONS.AUTH_2FA_BACKUP_CODES_REGENERATED,
                        entityType: 'user',
                        entityId: userId,
                        subjectId: userId,
                    },
                    tx,
                );
            });
        });
        return { backupCodes };
    }
    async listTrustedDevices(userId: string, currentDeviceToken?: string): Promise<SafeTrustedDevice[]> {
        const devices = await this.trustedDevicesRepository.findActiveByUserId(userId);
        const currentHash = currentDeviceToken ? hashToken(currentDeviceToken) : null;
        return devices.map(({ tokenHash, ...device }) => ({
            ...device,
            isCurrent: Boolean(currentHash && tokenHash === currentHash),
        }));
    }
    async revokeTrustedDevice(userId: string, deviceId: string, currentDeviceToken?: string): Promise<{ isCurrentDevice: boolean }> {
        const revoked = await this.trustedDevicesRepository.revokeById(userId, deviceId);
        if (!revoked) {
            throw new AppError('Dispositivo confiável não encontrado.', 404);
        }
        const isCurrentDevice = Boolean(currentDeviceToken && revoked.tokenHash === hashToken(currentDeviceToken));
        await this.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.AUTH_TRUSTED_DEVICE_REVOKED,
            entityId: deviceId,
            entityType: 'trusted_device',
            subjectId: userId,
        });
        return { isCurrentDevice };
    }
    async revokeAllTrustedDevices(userId: string): Promise<void> {
        await this.trustedDevicesRepository.revokeAllByUser(userId);
        await this.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.AUTH_TRUSTED_DEVICES_REVOKED_ALL,
            entityId: userId,
            entityType: 'user',
            subjectId: userId,
        });
    }
}
