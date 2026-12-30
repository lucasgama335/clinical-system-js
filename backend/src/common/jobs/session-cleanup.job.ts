import { IMailOutboxRepository } from '@/common/queues/mail-outbox.repository';
import { logger } from '@/common/utils/logger';
import { IAuditLogsRepository } from '@/modules/audit-logs/repositories/audit-logs.repository';
import { ILoginAttemptsRepository } from '@/modules/authentication/repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '@/modules/authentication/repositories/trusted-devices.repository';
import * as Sentry from '@sentry/node';

export interface ICleanupLockClient {
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
}

export interface SessionCleanupDeps {
    refreshTokenRepository: IRefreshTokensRepository;
    loginAttemptsRepository: ILoginAttemptsRepository;
    trustedDevicesRepository?: ITrustedDevicesRepository;
    auditLogsRepository?: IAuditLogsRepository;
    mailOutboxRepository?: IMailOutboxRepository;
    lockClient?: ICleanupLockClient;
    revokedTokenRetentionDays?: number;
    loginAttemptsRetentionDays?: number;
    auditLogRetentionDays?: number;
    mailOutboxRetentionDays?: number;
}

export interface SessionCleanupHandle {
    stop(): void;
    waitForCurrentRun(): Promise<void>;
}

interface CleanupStepResult {
    deleted: number;
    failed: boolean;
}

const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_INITIAL_DELAY_MS = 60 * 1000;
const DEFAULT_REVOKED_RETENTION_DAYS = 7;
const DEFAULT_LOGIN_ATTEMPTS_RETENTION_DAYS = 90;
const DEFAULT_AUDIT_LOG_RETENTION_DAYS = 365;
const DEFAULT_MAIL_OUTBOX_RETENTION_DAYS = 7;
const CLEANUP_LOCK_KEY = 'lock:session-cleanup';
const CLEANUP_LOCK_TTL_SECONDS = 300;

async function executeCleanupStep(stepName: string, action: () => Promise<number>): Promise<CleanupStepResult> {
    try {
        const deleted = await action();
        return { deleted, failed: false };
    } catch (error) {
        logger.error({ err: error, step: stepName }, `[SessionCleanup] Falha ao executar expurgo de ${stepName}`);
        Sentry.captureException(error, {
            tags: { component: 'session-cleanup', step: stepName },
        });
        return { deleted: 0, failed: true };
    }
}

export async function runSessionCleanup({
    refreshTokenRepository,
    loginAttemptsRepository,
    trustedDevicesRepository,
    auditLogsRepository,
    mailOutboxRepository,
    lockClient,
    revokedTokenRetentionDays = DEFAULT_REVOKED_RETENTION_DAYS,
    loginAttemptsRetentionDays = DEFAULT_LOGIN_ATTEMPTS_RETENTION_DAYS,
    auditLogRetentionDays = DEFAULT_AUDIT_LOG_RETENTION_DAYS,
    mailOutboxRetentionDays = DEFAULT_MAIL_OUTBOX_RETENTION_DAYS,
}: SessionCleanupDeps): Promise<{
    deletedRefreshTokens: number;
    deletedLoginAttempts: number;
    deletedTrustedDevices: number;
    deletedAuditLogs: number;
    deletedMailOutbox: number;
}> {
    if (lockClient) {
        try {
            const acquired = await lockClient.set(CLEANUP_LOCK_KEY, String(process.pid), 'EX', CLEANUP_LOCK_TTL_SECONDS, 'NX');
            if (acquired !== 'OK') {
                logger.info('[SessionCleanup] Limpeza ignorada — outra instância já executou ou está executando recentemente');
                return {
                    deletedRefreshTokens: 0,
                    deletedLoginAttempts: 0,
                    deletedTrustedDevices: 0,
                    deletedAuditLogs: 0,
                    deletedMailOutbox: 0,
                };
            }
        } catch (error) {
            logger.warn({ err: error }, '[SessionCleanup] Falha ao adquirir lock no Redis — prosseguindo com limpeza local');
        }
    }

    const revokedBefore = new Date();
    revokedBefore.setDate(revokedBefore.getDate() - revokedTokenRetentionDays);

    const attemptsBefore = new Date();
    attemptsBefore.setDate(attemptsBefore.getDate() - loginAttemptsRetentionDays);

    const auditLogsBefore = new Date();
    auditLogsBefore.setDate(auditLogsBefore.getDate() - auditLogRetentionDays);

    const mailOutboxBefore = new Date();
    mailOutboxBefore.setDate(mailOutboxBefore.getDate() - mailOutboxRetentionDays);

    const refreshTokensStep = await executeCleanupStep('refresh_tokens', () => refreshTokenRepository.deleteExpiredOrOldRevoked(revokedBefore));
    const loginAttemptsStep = await executeCleanupStep('login_attempts', () => loginAttemptsRepository.deleteOlderThan(attemptsBefore));
    const trustedDevicesStep = trustedDevicesRepository
        ? await executeCleanupStep('trusted_devices', () => trustedDevicesRepository.deleteExpiredOrOldRevoked(revokedBefore))
        : { deleted: 0, failed: false };
    const auditLogsStep = auditLogsRepository ? await executeCleanupStep('audit_logs', () => auditLogsRepository.deleteOlderThan(auditLogsBefore)) : { deleted: 0, failed: false };
    const mailOutboxStep = mailOutboxRepository
        ? await executeCleanupStep('mail_outbox', () => mailOutboxRepository.deleteFinishedOlderThan(mailOutboxBefore))
        : { deleted: 0, failed: false };

    const result = {
        deletedRefreshTokens: refreshTokensStep.deleted,
        deletedLoginAttempts: loginAttemptsStep.deleted,
        deletedTrustedDevices: trustedDevicesStep.deleted,
        deletedAuditLogs: auditLogsStep.deleted,
        deletedMailOutbox: mailOutboxStep.deleted,
    };

    const failedSteps = [
        refreshTokensStep.failed && 'refresh_tokens',
        loginAttemptsStep.failed && 'login_attempts',
        trustedDevicesStep.failed && 'trusted_devices',
        auditLogsStep.failed && 'audit_logs',
        mailOutboxStep.failed && 'mail_outbox',
    ].filter((step): step is string => Boolean(step));

    if (failedSteps.length > 0) {
        logger.warn({ ...result, failedSteps }, '[SessionCleanup] Limpeza periódica concluída com falhas parciais');
    } else {
        logger.info(result, '[SessionCleanup] Limpeza periódica concluída');
    }

    return result;
}

export function startSessionCleanupJob(deps: SessionCleanupDeps, intervalMs = DEFAULT_INTERVAL_MS, initialDelayMs = DEFAULT_INITIAL_DELAY_MS): SessionCleanupHandle {
    let inFlight: Promise<void> | null = null;

    const execute = async () => {
        if (inFlight) {
            return;
        }
        const currentRun = (async () => {
            try {
                await runSessionCleanup(deps);
            } catch (error) {
                logger.error({ err: error }, '[SessionCleanup] Falha ao executar rotina de limpeza periódica');
            }
        })();
        inFlight = currentRun;
        try {
            await currentRun;
        } finally {
            if (inFlight === currentRun) {
                inFlight = null;
            }
        }
    };

    const initialTimer = setTimeout(() => {
        void execute();
    }, initialDelayMs);
    initialTimer.unref();

    const intervalTimer = setInterval(() => {
        void execute();
    }, intervalMs);
    intervalTimer.unref();

    return {
        stop() {
            clearTimeout(initialTimer);
            clearInterval(intervalTimer);
        },
        async waitForCurrentRun() {
            if (inFlight) {
                await inFlight;
            }
        },
    };
}
