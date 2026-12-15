import { InMemoryMailOutboxRepository } from '@/common/queues/tests/repositories/in-memory-mail-outbox.repository';
import { logger } from '@/common/utils/logger';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { InMemoryLoginAttemptsRepository } from '@/modules/authentication/tests/repositories/in-memory-login-attempts.repository';
import { InMemoryRefreshTokensRepository } from '@/modules/authentication/tests/repositories/in-memory-refresh-tokens.repository';
import { InMemoryTrustedDevicesRepository } from '@/modules/authentication/tests/repositories/in-memory-trusted-devices.repository';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ICleanupLockClient, runSessionCleanup } from '../session-cleanup.job';

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

describe('[UNIT TEST]: Session Cleanup Job', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('deve remover refresh tokens, login_attempts e trusted_devices expirados/revogados antigos mantendo os válidos', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const trustedDevicesRepository = new InMemoryTrustedDevicesRepository();

        const now = new Date();
        const expiredDate = new Date(now.getTime() - 60_000);
        const futureDate = new Date(now.getTime() + 60_000 * 60);
        const oldDate = new Date(now.getTime() - 100 * 24 * 60 * 60 * 1000);

        await refreshTokenRepository.create('user-1', 'expired-hash', expiredDate, '1.1.1.1', null, null, null, null, null);
        await refreshTokenRepository.create('user-1', 'valid-hash', futureDate, '1.1.1.1', null, null, null, null, null);
        await refreshTokenRepository.create('user-1', 'old-revoked-hash', futureDate, '1.1.1.1', null, null, null, null, null);
        refreshTokenRepository.items[2].revokedAt = oldDate;

        await loginAttemptsRepository.generateAttempt('fail', '1.1.1.1', null, null, null, null, null, 'a@b.com', 'user-1');
        loginAttemptsRepository.items[0].createdAt = oldDate;
        await loginAttemptsRepository.generateAttempt('success', '1.1.1.1', null, null, null, null, null, 'a@b.com', 'user-1');

        await trustedDevicesRepository.create({
            userId: 'user-1',
            tokenHash: 'expired-device',
            expiresAt: expiredDate,
            ipAddress: '1.1.1.1',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
        });
        await trustedDevicesRepository.create({
            userId: 'user-1',
            tokenHash: 'valid-device',
            expiresAt: futureDate,
            ipAddress: '1.1.1.1',
            browser: 'Chrome',
            os: 'Windows',
            deviceType: 'desktop',
        });

        const lockClient: ICleanupLockClient = {
            set: vi.fn().mockResolvedValue('OK'),
        };

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            trustedDevicesRepository,
            lockClient,
            revokedTokenRetentionDays: 7,
            loginAttemptsRetentionDays: 90,
        });

        expect(lockClient.set).toHaveBeenCalledWith('lock:session-cleanup', expect.any(String), 'EX', 300, 'NX');
        expect(result).toEqual({
            deletedRefreshTokens: 2,
            deletedLoginAttempts: 1,
            deletedTrustedDevices: 1,
            deletedAuditLogs: 0,
            deletedMailOutbox: 0,
        });
        expect(refreshTokenRepository.items).toHaveLength(1);
        expect(refreshTokenRepository.items[0].hashedToken).toBe('valid-hash');
        expect(loginAttemptsRepository.items).toHaveLength(1);
        expect(trustedDevicesRepository.items).toHaveLength(1);
        expect(trustedDevicesRepository.items[0].tokenHash).toBe('valid-device');
    });

    it('deve pular a limpeza sem tocar nos repositórios quando o lock distribuído já estiver ocupado por outra instância', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const expiredDate = new Date(Date.now() - 60_000);
        await refreshTokenRepository.create('user-1', 'expired-hash', expiredDate, '1.1.1.1', null, null, null, null, null);

        const lockClient: ICleanupLockClient = {
            set: vi.fn().mockResolvedValue(null),
        };

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            lockClient,
        });

        expect(result).toEqual({
            deletedRefreshTokens: 0,
            deletedLoginAttempts: 0,
            deletedTrustedDevices: 0,
            deletedAuditLogs: 0,
            deletedMailOutbox: 0,
        });
        expect(refreshTokenRepository.items).toHaveLength(1);
    });

    it('FAIL-OPEN: deve executar a limpeza normalmente caso o Redis falhe ao adquirir o lock', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const expiredDate = new Date(Date.now() - 60_000);
        await refreshTokenRepository.create('user-1', 'expired-hash', expiredDate, '1.1.1.1', null, null, null, null, null);

        const lockClient: ICleanupLockClient = {
            set: vi.fn().mockRejectedValue(new Error('Redis offline')),
        };

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            lockClient,
        });

        expect(logger.warn).toHaveBeenCalled();
        expect(result.deletedRefreshTokens).toBe(1);
        expect(refreshTokenRepository.items).toHaveLength(0);
    });

    it('LGPD: deve remover audit_logs mais antigos que auditLogRetentionDays e preservar os recentes', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const auditLogsRepository = new InMemoryAuditLogsRepository();

        const oldLog = await auditLogsRepository.create({
            actorId: null,
            action: 'user.created',
            status: 'success',
            entityType: 'user',
            entityId: 'u-old',
            subjectId: 'u-old',
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        });
        oldLog.createdAt = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000); // 400 dias atrás

        await auditLogsRepository.create({
            actorId: null,
            action: 'user.updated',
            status: 'success',
            entityType: 'user',
            entityId: 'u-new',
            subjectId: 'u-new',
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        });

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            auditLogsRepository,
            auditLogRetentionDays: 365,
        });

        expect(result.deletedAuditLogs).toBe(1);
        expect(auditLogsRepository.items).toHaveLength(1);
        expect(auditLogsRepository.items[0].entityId).toBe('u-new');
    });

    it('OUTBOX: deve remover registros sent/dead mais antigos que mailOutboxRetentionDays preservando recentes e pending/processing', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const mailOutboxRepository = new InMemoryMailOutboxRepository();

        const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000); // 10 dias atrás

        const oldSent = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-old-sent' });
        const oldDead = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-old-dead' });
        const recentSent = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-recent-sent' });
        await mailOutboxRepository.claimBatch('worker-test', 3);

        await mailOutboxRepository.markSent(oldSent.id, 'worker-test');
        oldSent.updatedAt = oldDate;

        await mailOutboxRepository.markFailed(oldDead.id, 'SMTP definitivo', null, 'worker-test');
        oldDead.updatedAt = oldDate;

        await mailOutboxRepository.markSent(recentSent.id, 'worker-test');

        const oldPending = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-old-pending' });
        oldPending.updatedAt = oldDate;

        const oldProcessing = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-old-processing' });
        oldProcessing.status = 'processing';
        oldProcessing.updatedAt = oldDate;

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            mailOutboxRepository,
            mailOutboxRetentionDays: 7,
        });

        expect(result.deletedMailOutbox).toBe(2);
        expect(mailOutboxRepository.items.map((item) => item.id)).toEqual([recentSent.id, oldPending.id, oldProcessing.id]);
    });

    it('RESILIÊNCIA: deve isolar falhas por etapa e continuar expurgando as demais tabelas quando um passo falhar', async () => {
        const refreshTokenRepository = new InMemoryRefreshTokensRepository();
        const loginAttemptsRepository = new InMemoryLoginAttemptsRepository();
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const mailOutboxRepository = new InMemoryMailOutboxRepository();

        const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);

        await loginAttemptsRepository.generateAttempt('fail', '1.1.1.1', null, null, null, null, null, 'a@b.com', 'user-1');
        loginAttemptsRepository.items[0].createdAt = oldDate;

        const oldLog = await auditLogsRepository.create({
            actorId: null,
            action: 'user.created',
            status: 'success',
            entityType: 'user',
            entityId: 'u-old',
            subjectId: 'u-old',
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        });
        oldLog.createdAt = oldDate;

        const oldSent = await mailOutboxRepository.enqueue({ encryptedPayload: 'enc-old-sent' });
        await mailOutboxRepository.claimBatch('worker-test', 1);
        await mailOutboxRepository.markSent(oldSent.id, 'worker-test');
        oldSent.updatedAt = oldDate;

        const timeoutError = new Error('canceling statement due to statement timeout');
        vi.spyOn(refreshTokenRepository, 'deleteExpiredOrOldRevoked').mockRejectedValueOnce(timeoutError);

        const result = await runSessionCleanup({
            refreshTokenRepository,
            loginAttemptsRepository,
            auditLogsRepository,
            mailOutboxRepository,
        });

        expect(result).toEqual({
            deletedRefreshTokens: 0,
            deletedLoginAttempts: 1,
            deletedTrustedDevices: 0,
            deletedAuditLogs: 1,
            deletedMailOutbox: 1,
        });
        expect(loginAttemptsRepository.items).toHaveLength(0);
        expect(auditLogsRepository.items).toHaveLength(0);
        expect(mailOutboxRepository.items).toHaveLength(0);
        expect(logger.error).toHaveBeenCalledWith({ err: timeoutError, step: 'refresh_tokens' }, '[SessionCleanup] Falha ao executar expurgo de refresh_tokens');
        expect(Sentry.captureException).toHaveBeenCalledWith(timeoutError, {
            tags: { component: 'session-cleanup', step: 'refresh_tokens' },
        });
        expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ failedSteps: ['refresh_tokens'] }), '[SessionCleanup] Limpeza periódica concluída com falhas parciais');
    });
});
