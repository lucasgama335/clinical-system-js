import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { ensureAuthenticatedMiddleware } from '@/common/http/middlewares/ensure-authenticated-middleware';
import { GeoipLiteProvider } from '@/common/infra/providers/geo-location.provider';
import { Argon2Provider } from '@/common/infra/providers/hash.provider';
import { JsonWebTokenProvider } from '@/common/infra/providers/token.provider';
import { UaParserJsProvider } from '@/common/infra/providers/user-agent.provider';
import { redisClient } from '@/common/infra/redis-client.provider';
import {
    appointmentGrantsRepository,
    auditLogsRepository,
    consentsRepository,
    documentSignaturesRepository,
    mailOutboxRepository,
    noticesRepository,
    patientBudgetContractsRepository,
    patientAccessGrantsRepository,
    patientClinicalEvolutionGrantsRepository,
    patientClinicalEvolutionsRepository,
    patientsRepository,
    refreshTokenRepository,
    uploadsRepository,
    userDepartmentsRepository,
    userPermissionsRepository,
    userRepository,
} from '@/database/repositories';
import { env } from '@/env';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { MetricsCacheService } from '@/modules/metrics/utils/metrics-cache';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { OtpAuthTotpProvider } from '@/modules/authentication/providers/totp.provider';
import { TwoFactorStateProvider } from '@/modules/authentication/providers/two-factor-state.provider';
import { UserConsentsComplianceProvider } from '@/modules/consents/providers/consents-compliance-cache.provider';
import { NoticesBlockingProvider } from '@/modules/notices/providers/notices-blocking.provider';
import { canReadEvolution, resolveEvolutionReadPolicy } from '@/modules/patients/clinical-evolutions/evolution-access-policy';
import { resolveBudgetCapabilities } from '@/modules/patients/budgets/patient-budgets.domain';
import { PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import type { UploadReadAuthorizerRegistry } from '@/modules/uploads/types/uploads.types';
import { type ActorEmailConfirmationContext, UploadsService } from '@/modules/uploads/uploads.service';
import { UserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { UserSessionsRevocationProvider } from '../modules/authentication/providers/authentication.provider';
import { RefreshGraceCacheProvider } from '../modules/authentication/providers/refresh-grace-cache.provider';
import { UserPermissionsProvider } from '../modules/user-access/providers/user-access.provider';
import { ensureAuthorizedMiddleware } from './http/middlewares/ensure-authorized-middleware';
import { ensureConsentsAcceptedMiddleware } from './http/middlewares/ensure-consents-accepted-middleware';
import { ensureEmailConfirmedMiddleware } from './http/middlewares/ensure-email-confirmed-middleware';
import { ensureNoPendingBlockingNoticesMiddleware } from './http/middlewares/ensure-no-pending-blocking-notices-middleware';
import { createRateLimiterFactory } from './http/middlewares/rate-limiter.middleware';
import { OutboxMailProvider } from './infra/providers/outbox-mail.provider';
import { createStorageProvider } from './infra/providers/storage/storage-provider.factory';

const UPLOAD_READY_TTL_MINUTES = 60;
const UPLOAD_ACCESS_DENIED_DEDUPE_TTL_SECONDS = 60;

export const hashProvider = new Argon2Provider({
    maxConcurrent: env.ARGON2_MAX_CONCURRENT,
    maxQueueSize: env.ARGON2_MAX_QUEUE_SIZE,
});
export const tokenProvider = new JsonWebTokenProvider();
export const geolocationProvider = new GeoipLiteProvider();
export const userAgentProvider = new UaParserJsProvider();
export const userConsentsComplianceProvider = new UserConsentsComplianceProvider(consentsRepository, redisClient);
export const userEmailConfirmationProvider = new UserEmailConfirmationProvider(userRepository, redisClient);
export const userSessionRevocationProvider = new UserSessionsRevocationProvider(
    userRepository,
    redisClient,
    refreshTokenRepository,
    userConsentsComplianceProvider.getFingerprint(),
    (userId) => userEmailConfirmationProvider.hasPending(userId),
    (userId) => userConsentsComplianceProvider.hasPending(userId),
);
export const userPermissionsProvider = new UserPermissionsProvider(userPermissionsRepository, userDepartmentsRepository, redisClient);
export const totpProvider = new OtpAuthTotpProvider();
export const refreshGraceCacheProvider = new RefreshGraceCacheProvider(redisClient);
export const twoFactorStateProvider = new TwoFactorStateProvider(redisClient);
export const mailProvider = new OutboxMailProvider(mailOutboxRepository);
export const auditLogsService = new AuditLogsService(auditLogsRepository);
export const metricsCacheService = new MetricsCacheService(redisClient);

export const storageProvider = createStorageProvider();

export const patientAccessPolicy = new PatientAccessPolicy(userPermissionsProvider, patientsRepository, patientAccessGrantsRepository, auditLogsService);

async function assertActorEmailConfirmed(context: ActorEmailConfirmationContext): Promise<void> {
    if (typeof context.isEmailConfirmed === 'boolean') {
        if (!context.isEmailConfirmed) {
            throw new AppError('Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.', 403);
        }
        return;
    }

    const status = await userEmailConfirmationProvider.getStatus(context.actorId);
    if (status === 'not_found') {
        throw new AppError('Usuário não encontrado.', 404);
    }
    if (status === 'unconfirmed') {
        throw new AppError('Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.', 403);
    }
}

const uploadReadAuthorizers: UploadReadAuthorizerRegistry = {
    user_avatar: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'user' || !upload.ownerEntityId) {
            throw new Error(`Upload de avatar de usuário "${upload.id}" está em estado inconsistente.`);
        }

        if (upload.ownerEntityId === actorId) {
            return;
        }

        const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
        if (
            actorPermissions.includes(PERMISSIONS.ALL) ||
            actorPermissions.includes(PERMISSIONS.USERS_SHOW) ||
            actorPermissions.includes(PERMISSIONS.APPOINTMENTS_SHOW_ALL) ||
            actorPermissions.includes(PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE)
        ) {
            return;
        }

        const activeAppointmentGrant = await appointmentGrantsRepository.findActiveMatching({
            granteeUserId: actorId,
            targetProfessionalId: upload.ownerEntityId,
        });
        if (activeAppointmentGrant) {
            return;
        }

        let shouldRecordAudit: boolean;
        const dedupeKey = `audit:upload-access-denied:${actorId}:${upload.id}`;
        try {
            const acquired = await redisClient.set(dedupeKey, '1', 'EX', UPLOAD_ACCESS_DENIED_DEDUPE_TTL_SECONDS, 'NX');
            shouldRecordAudit = acquired === 'OK';
        } catch {
            shouldRecordAudit = true;
        }

        if (shouldRecordAudit) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: {
                    reason: 'user_avatar_access_denied',
                    purpose: upload.purpose,
                },
            });
        }

        throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
    },
    professional_council_document: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'user' || !upload.ownerEntityId) {
            throw new Error(`Upload de documento do conselho "${upload.id}" está em estado inconsistente.`);
        }
        if (upload.ownerEntityId === actorId) {
            return;
        }
        const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.USERS_SHOW) || actorPermissions.includes(PERMISSIONS.USERS_UPDATE)) {
            return;
        }
        await auditLogsService.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'upload',
            entityId: upload.id,
            subjectId: upload.ownerEntityId,
            metadata: {
                reason: 'professional_council_document_access_denied',
                purpose: upload.purpose,
            },
        });
        throw new AppError('Upload não encontrado.', 404, 'UPLOAD_NOT_FOUND');
    },
    patient_avatar: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'patient' || !upload.ownerEntityId) {
            throw new Error(`Upload de avatar de paciente "${upload.id}" está em estado inconsistente.`);
        }

        await patientAccessPolicy.assertCanAccessPatient(actorId, upload.ownerEntityId, 'patient_avatar_read');
    },
    document_signature_file: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'patient' || !upload.ownerEntityId) {
            throw new Error(`Upload de documento assinado "${upload.id}" está em estado inconsistente.`);
        }

        await patientAccessPolicy.assertCanAccessPatient(actorId, upload.ownerEntityId, 'document_signature_file_read');

        const signatureRequest = await documentSignaturesRepository.findByUploadId(upload.id);
        if (!signatureRequest || signatureRequest.request.patientId !== upload.ownerEntityId) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: { reason: 'document_signature_file_owner_not_found', purpose: upload.purpose },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
        }

        if (signatureRequest.request.targetType === 'budget_contract') {
            const contractId = signatureRequest.request.budgetContractId;
            const context = contractId ? await patientBudgetContractsRepository.findAccessContextById(contractId) : null;
            if (!context || context.patientId !== upload.ownerEntityId) {
                await auditLogsService.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: upload.id,
                    subjectId: upload.ownerEntityId,
                    metadata: { reason: 'document_signature_file_budget_contract_not_found', purpose: upload.purpose },
                });
                throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
            }
            const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
            const capabilities = resolveBudgetCapabilities(context.budget, actorId, actorPermissions);
            if (!capabilities.canView) {
                await auditLogsService.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: upload.id,
                    subjectId: upload.ownerEntityId,
                    metadata: { reason: 'document_signature_file_budget_scope_denied', purpose: upload.purpose },
                });
                throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
            }
            return;
        }

        if (signatureRequest.request.targetType === 'clinical_evolution') {
            if (!signatureRequest.request.clinicalEvolutionId) {
                throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
            }
            const evolution = await patientClinicalEvolutionsRepository.findByIdAndPatientId(signatureRequest.request.clinicalEvolutionId, upload.ownerEntityId);
            if (!evolution) {
                throw new AppError('Arquivo não encontrado.', 404);
            }
            const { policy } = await resolveEvolutionReadPolicy(
                {
                    userPermissionsProvider,
                    userDepartmentsRepository,
                    auditLogger: auditLogsService,
                    grantsRepository: patientClinicalEvolutionGrantsRepository,
                },
                actorId,
                upload.ownerEntityId,
                'document_signature_file_read',
            );
            if (
                !canReadEvolution(
                    {
                        authorId: evolution.author?.id ?? null,
                        departmentId: evolution.department?.id ?? null,
                    },
                    policy,
                )
            ) {
                await auditLogsService.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: upload.id,
                    subjectId: upload.ownerEntityId,
                    metadata: { reason: 'document_signature_file_evolution_scope_denied', purpose: upload.purpose },
                });
                throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
            }
            return;
        }

        const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
        const canReadDocument =
            actorPermissions.includes(PERMISSIONS.ALL) ||
            actorPermissions.includes(PERMISSIONS.MEDICAL_RECORDS_SHOW) ||
            actorPermissions.includes(PERMISSIONS.MEDICAL_RECORDS_UPDATE);
        if (!canReadDocument) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: { reason: 'document_signature_file_permission_denied', purpose: upload.purpose },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
        }
    },
    budget_contract_file: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'patient' || !upload.ownerEntityId) {
            throw new Error(`Upload de contrato de orçamento "${upload.id}" está em estado inconsistente.`);
        }
        await patientAccessPolicy.assertCanAccessPatient(actorId, upload.ownerEntityId, 'budget_contract_file_read');
        const context = await patientBudgetContractsRepository.findAccessContextByPdfUploadId(upload.id);
        if (!context || context.patientId !== upload.ownerEntityId) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: { reason: 'budget_contract_file_not_found', purpose: upload.purpose },
            });
            throw new AppError('Arquivo não encontrado.', 404);
        }
        const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
        const capabilities = resolveBudgetCapabilities(context.budget, actorId, actorPermissions);
        if (!capabilities.canView) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: { reason: 'budget_contract_file_scope_denied', purpose: upload.purpose },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
        }
    },
    patient_file: async ({ upload, actorId }) => {
        if (upload.ownerEntityType !== 'patient' || !upload.ownerEntityId) {
            throw new Error(`Upload de arquivo do paciente "${upload.id}" está em estado inconsistente.`);
        }

        const actorPermissions = await userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes(PERMISSIONS.ALL) && !actorPermissions.includes(PERMISSIONS.PATIENT_FILES_SHOW)) {
            await auditLogsService.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'upload',
                entityId: upload.id,
                subjectId: upload.ownerEntityId,
                metadata: { reason: 'patient_file_permission_denied', purpose: upload.purpose },
            });
            throw new AppError('Acesso negado. Você não possui permissão para acessar este arquivo.', 403);
        }

        await patientAccessPolicy.assertCanAccessPatient(actorId, upload.ownerEntityId, 'patient_file_read');
    },
};

export const uploadsService = new UploadsService(
    uploadsRepository,
    storageProvider,
    uploadReadAuthorizers,
    {
        pendingTtlMinutes: env.UPLOAD_PENDING_TTL_MINUTES,
        readyTtlMinutes: UPLOAD_READY_TTL_MINUTES,
        presignExpiresSeconds: env.S3_PRESIGN_EXPIRES_SECONDS,
    },
    auditLogsService,
    assertActorEmailConfirmed,
);

export const createRateLimiter = createRateLimiterFactory(redisClient);
export const globalApiLimiter = createRateLimiter({
    scope: 'ip',
    windowMs: 60 * 1000,
    max: 1_000,
    prefix: 'rl:global:ip:',
    name: 'global-api',
});
export const authenticatedUserApiLimiter = createRateLimiter({
    scope: 'userId',
    windowMs: 60 * 1000,
    max: 180,
    prefix: 'rl:global:user_id:',
    name: 'authenticated-api',
});
export const healthCheckLimiter = createRateLimiter({
    scope: 'ip',
    windowMs: 60 * 1000,
    max: 60,
    prefix: 'rl:health:ip:',
    name: 'health-check',
});
export const authMiddleware = ensureAuthenticatedMiddleware(tokenProvider, userSessionRevocationProvider);
export const emailConfirmationMiddleware = ensureEmailConfirmedMiddleware(userEmailConfirmationProvider);
export const authorize = (requiredPermissions: string[]) => ensureAuthorizedMiddleware(userPermissionsProvider, requiredPermissions, auditLogsService, redisClient, 'all');
export const authorizeAny = (requiredPermissions: string[]) => ensureAuthorizedMiddleware(userPermissionsProvider, requiredPermissions, auditLogsService, redisClient, 'any');
export const consentsComplianceMiddleware = ensureConsentsAcceptedMiddleware(userConsentsComplianceProvider);
export const noticesBlockingProvider = new NoticesBlockingProvider(noticesRepository, redisClient);
export const blockingNoticesMiddleware = ensureNoPendingBlockingNoticesMiddleware(noticesBlockingProvider);
