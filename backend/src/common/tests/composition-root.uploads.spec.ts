import { AppError } from '@/common/exceptions/AppError';
import { PERMISSIONS } from '@/common/constants/permissions';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { UploadRecord } from '@/modules/uploads/types/uploads.types';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    redisSet: vi.fn(),
    redisGet: vi.fn(),
    redisDel: vi.fn(),
    redisMget: vi.fn(),
    redisCall: vi.fn(),
    redisEval: vi.fn(),
    findActiveMatching: vi.fn(),
    uploadsFindById: vi.fn(),
    getPermissions: vi.fn(),
    getEmailStatus: vi.fn(),
    patientAssertCanAccess: vi.fn(),
    auditCreate: vi.fn(),
    storageGetObjectStream: vi.fn(),
}));

vi.mock('@/env', () => ({
    env: {
        NODE_ENV: 'test',
        ARGON2_MAX_CONCURRENT: 2,
        ARGON2_MAX_QUEUE_SIZE: 20,
        UPLOAD_PENDING_TTL_MINUTES: 30,
        S3_PRESIGN_EXPIRES_SECONDS: 120,
        TWO_FACTOR_ENCRYPTION_KEY: 'k'.repeat(32),
        TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY: undefined,
        JWT_SECRET: 's'.repeat(32),
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: './uploads',
    },
}));

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
        fatal: vi.fn(),
        trace: vi.fn(),
    },
}));

vi.mock('@/common/infra/redis-client.provider', () => ({
    redisClient: {
        set: mocks.redisSet,
        get: mocks.redisGet,
        del: mocks.redisDel,
        mget: mocks.redisMget,
        call: mocks.redisCall,
        eval: mocks.redisEval,
        status: 'ready',
    },
}));

vi.mock('@/database/repositories', () => ({
    appointmentGrantsRepository: { findActiveMatching: mocks.findActiveMatching },
    auditLogsRepository: { create: mocks.auditCreate },
    consentsRepository: {},
    mailOutboxRepository: {},
    noticesRepository: { hasPendingBlockingNotice: vi.fn() },
    patientAccessGrantsRepository: {},
    patientsRepository: {},
    refreshTokenRepository: {},
    uploadsRepository: { findById: mocks.uploadsFindById },
    userDepartmentsRepository: {},
    userPermissionsRepository: {},
    userRepository: {},
}));

vi.mock('@/common/infra/providers/mail.provider', () => ({
    MailProvider: class {},
    mailTransporter: vi.fn(),
}));

vi.mock('@/common/infra/providers/outbox-mail.provider', () => ({
    OutboxMailProvider: class {},
}));

vi.mock('@/common/infra/providers/storage/storage-provider.factory', () => ({
    createStorageProvider: () => ({
        driver: 'local',
        getObjectStream: mocks.storageGetObjectStream,
    }),
}));

vi.mock('@/common/http/middlewares/rate-limiter.middleware', () => ({
    createRateLimiterFactory: () => () => ({
        middleware: (_req: unknown, _res: unknown, next: () => void) => next(),
    }),
}));

vi.mock('@/modules/users/providers/email-confirmation-cache.provider', () => ({
    UserEmailConfirmationProvider: class {
        getStatus = mocks.getEmailStatus;
        invalidate = vi.fn();
    },
}));

vi.mock('@/modules/user-access/providers/user-access.provider', () => ({
    UserPermissionsProvider: class {
        getPermissions = mocks.getPermissions;
        invalidatePermissions = vi.fn();
        invalidatePermissionsForUsers = vi.fn();
        getAffectedUserIdsByDepartment = vi.fn();
        getAffectedUserIdsByPermission = vi.fn();
        invalidatePermissionsByDepartment = vi.fn();
        invalidatePermissionsByPermission = vi.fn();
    },
}));

vi.mock('@/modules/patients/shared/patient-access-policy', () => ({
    PatientAccessPolicy: class {
        assertCanAccessPatient = mocks.patientAssertCanAccess;
    },
}));

import { uploadsService } from '../composition-root';

const ACTOR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PATIENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UPLOAD_ID = '11111111-1111-4111-8111-111111111111';

function makeUploadRecord(overrides: Partial<UploadRecord> = {}): UploadRecord {
    return {
        id: UPLOAD_ID,
        purpose: 'user_avatar',
        status: 'claimed',
        storageDriver: 'local',
        storageKey: 'user_avatar/2026/12/file.webp',
        originalFilename: 'avatar.png',
        mimeType: 'image/webp',
        sizeBytes: 3,
        sha256: null,
        uploadedById: ACTOR_ID,
        ownerEntityType: 'user',
        ownerEntityId: OTHER_USER_ID,
        expiresAt: null,
        claimedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        ...overrides,
    };
}

describe('[UNIT TEST]: composition-root - e-mail e autorização de leitura de uploads', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.redisSet.mockResolvedValue('OK');
        mocks.getPermissions.mockResolvedValue([]);
        mocks.getEmailStatus.mockResolvedValue('confirmed');
        mocks.findActiveMatching.mockResolvedValue(null);
        mocks.patientAssertCanAccess.mockResolvedValue(undefined);
        mocks.auditCreate.mockResolvedValue(undefined);
        mocks.storageGetObjectStream.mockImplementation(async () => ({
            stream: Readable.from(Buffer.from('img')),
            sizeBytes: 3,
            contentType: 'image/webp',
        }));
    });

    describe('assertActorEmailConfirmed', () => {
        it('deve permitir quando isEmailConfirmed=true sem consultar o provider', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    status: 'ready',
                    uploadedById: ACTOR_ID,
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });

            expect(mocks.getEmailStatus).not.toHaveBeenCalled();
            expect(content.mimeType).toBe('image/webp');
            content.stream.destroy();
        });

        it('deve bloquear com 403 quando isEmailConfirmed=false sem consultar o provider', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ status: 'ready', uploadedById: ACTOR_ID }));

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: false,
                }),
            ).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.',
            });

            expect(mocks.getEmailStatus).not.toHaveBeenCalled();
            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });

        it('deve permitir quando provider retorna confirmed', async () => {
            mocks.getEmailStatus.mockResolvedValue('confirmed');
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    status: 'ready',
                    uploadedById: ACTOR_ID,
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
            });

            expect(mocks.getEmailStatus).toHaveBeenCalledWith(ACTOR_ID);
            expect(content.mimeType).toBe('image/webp');
            content.stream.destroy();
        });

        it('deve bloquear com 403 quando provider retorna unconfirmed', async () => {
            mocks.getEmailStatus.mockResolvedValue('unconfirmed');
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ status: 'ready', uploadedById: ACTOR_ID }));

            await expect(uploadsService.getUploadContent({ uploadId: UPLOAD_ID, actorId: ACTOR_ID })).rejects.toMatchObject({
                statusCode: 403,
                message: 'Acesso negado. Por favor, confirme seu e-mail para realizar esta ação.',
            });

            expect(mocks.getEmailStatus).toHaveBeenCalledWith(ACTOR_ID);
        });

        it('deve retornar 404 quando provider retorna not_found', async () => {
            mocks.getEmailStatus.mockResolvedValue('not_found');
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ status: 'ready', uploadedById: ACTOR_ID }));

            await expect(uploadsService.getUploadContent({ uploadId: UPLOAD_ID, actorId: ACTOR_ID })).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });

            expect(mocks.getEmailStatus).toHaveBeenCalledWith(ACTOR_ID);
        });

        it('deve ignorar o checker de e-mail para o próprio user_avatar reivindicado e não excluído', async () => {
            mocks.getEmailStatus.mockResolvedValue('unconfirmed');
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    status: 'claimed',
                    purpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: ACTOR_ID,
                    expiresAt: null,
                    deletedAt: null,
                }),
            );

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: false,
            });

            expect(mocks.getEmailStatus).not.toHaveBeenCalled();
            expect(mocks.getPermissions).not.toHaveBeenCalled();
            expect(content.mimeType).toBe('image/webp');
            content.stream.destroy();
        });

        it.each([
            [
                'user_avatar reivindicado por outro usuário',
                {
                    ownerEntityType: 'user' as const,
                    ownerEntityId: OTHER_USER_ID,
                    purpose: 'user_avatar' as const,
                    deletedAt: null,
                },
            ],
            [
                'user_avatar próprio com deletedAt preenchido',
                {
                    ownerEntityType: 'user' as const,
                    ownerEntityId: ACTOR_ID,
                    purpose: 'user_avatar' as const,
                    deletedAt: new Date(),
                },
            ],
            [
                'patient_avatar reivindicado pelo próprio usuário ator',
                {
                    ownerEntityType: 'patient' as const,
                    ownerEntityId: PATIENT_ID,
                    purpose: 'patient_avatar' as const,
                    deletedAt: null,
                },
            ],
        ])('não deve ignorar o checker de e-mail para %s', async (_label, override) => {
            mocks.getEmailStatus.mockResolvedValue('unconfirmed');
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord(override));

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: false,
                }),
            ).rejects.toMatchObject({ statusCode: 403 });
        });
    });

    describe('uploadReadAuthorizers.user_avatar', () => {
        it('deve lançar erro de estado inconsistente quando ownerEntityType não é user', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    ownerEntityType: 'patient',
                    ownerEntityId: PATIENT_ID,
                }),
            );

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toThrow('estado inconsistente');
            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });

        it('deve lançar erro de estado inconsistente quando ownerEntityId está ausente', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: null }));

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toThrow('estado inconsistente');
        });

        it('deve permitir ao dono do avatar sem consultar permissões', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: ACTOR_ID }));

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });

            expect(mocks.getPermissions).not.toHaveBeenCalled();
            expect(content.mimeType).toBe('image/webp');
            content.stream.destroy();
        });

        it.each([PERMISSIONS.ALL, PERMISSIONS.USERS_SHOW, PERMISSIONS.APPOINTMENTS_SHOW_ALL, PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE])(
            'deve permitir leitura por permissão %s',
            async (permission) => {
                mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: OTHER_USER_ID }));
                mocks.getPermissions.mockResolvedValue([permission]);

                const content = await uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                });

                expect(mocks.getPermissions).toHaveBeenCalledWith(ACTOR_ID);
                expect(mocks.findActiveMatching).not.toHaveBeenCalled();
                content.stream.destroy();
            },
        );

        it('deve permitir leitura quando existe grant ativo para o profissional dono do avatar', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: OTHER_USER_ID }));
            mocks.findActiveMatching.mockResolvedValue({ id: 'grant-1', accessLevel: 'read' });

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });

            expect(mocks.findActiveMatching).toHaveBeenCalledWith({
                granteeUserId: ACTOR_ID,
                targetProfessionalId: OTHER_USER_ID,
            });
            content.stream.destroy();
        });

        it('deve negar com 404, auditar ACCESS_DENIED e respeitar dedupe no Redis', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: OTHER_USER_ID }));
            mocks.redisSet.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);

            const first = uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });
            await expect(first).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });

            const second = uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });
            await expect(second).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });

            expect(mocks.redisSet).toHaveBeenCalledTimes(2);
            expect(mocks.redisSet).toHaveBeenCalledWith(`audit:upload-access-denied:${ACTOR_ID}:${UPLOAD_ID}`, '1', 'EX', 60, 'NX');
            expect(mocks.auditCreate).toHaveBeenCalledOnce();
            expect(mocks.auditCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: ACTOR_ID,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: UPLOAD_ID,
                    subjectId: OTHER_USER_ID,
                    metadata: {
                        reason: 'user_avatar_access_denied',
                        purpose: 'user_avatar',
                    },
                }),
            );
            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });

        it('deve auditar denegação mesmo quando o Redis falhar no controle de dedupe', async () => {
            mocks.uploadsFindById.mockResolvedValue(makeUploadRecord({ ownerEntityId: OTHER_USER_ID }));
            mocks.redisSet.mockRejectedValueOnce(new Error('redis offline'));

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });

            expect(mocks.auditCreate).toHaveBeenCalledOnce();
        });
    });

    describe('uploadReadAuthorizers.professional_council_document', () => {
        it('deve lançar erro de estado inconsistente quando owner não for user ou estiver ausente', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'professional_council_document',
                    ownerEntityType: 'patient',
                    ownerEntityId: PATIENT_ID,
                }),
            );

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toThrow('estado inconsistente');

            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'professional_council_document',
                    ownerEntityType: 'user',
                    ownerEntityId: null,
                }),
            );

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toThrow('estado inconsistente');
            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });

        it('deve permitir ao dono do documento sem consultar permissões', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'professional_council_document',
                    ownerEntityId: ACTOR_ID,
                }),
            );

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });

            expect(mocks.getPermissions).not.toHaveBeenCalled();
            content.stream.destroy();
        });

        it.each([PERMISSIONS.ALL, PERMISSIONS.USERS_SHOW, PERMISSIONS.USERS_UPDATE])(
            'deve permitir leitura por permissão %s',
            async (permission) => {
                mocks.uploadsFindById.mockResolvedValue(
                    makeUploadRecord({
                        purpose: 'professional_council_document',
                        ownerEntityId: OTHER_USER_ID,
                    }),
                );
                mocks.getPermissions.mockResolvedValue([permission]);

                const content = await uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                });

                expect(mocks.getPermissions).toHaveBeenCalledWith(ACTOR_ID);
                content.stream.destroy();
            },
        );

        it('deve negar com 404 e auditar ACCESS_DENIED quando o ator não tem permissão', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'professional_council_document',
                    ownerEntityId: OTHER_USER_ID,
                }),
            );
            mocks.getPermissions.mockResolvedValue([PERMISSIONS.USERS_CREATE]);

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });

            expect(mocks.auditCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: ACTOR_ID,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: UPLOAD_ID,
                    subjectId: OTHER_USER_ID,
                    metadata: {
                        reason: 'professional_council_document_access_denied',
                        purpose: 'professional_council_document',
                    },
                }),
            );
            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });
    });

    describe('uploadReadAuthorizers.patient_avatar', () => {
        it('deve delegar a verificação de acesso ao PatientAccessPolicy', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'patient_avatar',
                    ownerEntityType: 'patient',
                    ownerEntityId: PATIENT_ID,
                }),
            );

            const content = await uploadsService.getUploadContent({
                uploadId: UPLOAD_ID,
                actorId: ACTOR_ID,
                isEmailConfirmed: true,
            });

            expect(mocks.patientAssertCanAccess).toHaveBeenCalledWith(ACTOR_ID, PATIENT_ID, 'patient_avatar_read');
            expect(mocks.getPermissions).not.toHaveBeenCalled();
            content.stream.destroy();
        });

        it('deve propagar negação do PatientAccessPolicy sem acessar o armazenamento', async () => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'patient_avatar',
                    ownerEntityType: 'patient',
                    ownerEntityId: PATIENT_ID,
                }),
            );
            mocks.patientAssertCanAccess.mockRejectedValueOnce(new AppError('Acesso negado.', 403));

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toMatchObject({ statusCode: 403 });

            expect(mocks.storageGetObjectStream).not.toHaveBeenCalled();
        });

        it.each([
            { ownerEntityType: 'user' as const, ownerEntityId: PATIENT_ID },
            { ownerEntityType: 'patient' as const, ownerEntityId: null },
        ])('deve lançar erro de estado inconsistente para owner inválido ($ownerEntityType)', async (override) => {
            mocks.uploadsFindById.mockResolvedValue(
                makeUploadRecord({
                    purpose: 'patient_avatar',
                    ...override,
                }),
            );

            await expect(
                uploadsService.getUploadContent({
                    uploadId: UPLOAD_ID,
                    actorId: ACTOR_ID,
                    isEmailConfirmed: true,
                }),
            ).rejects.toThrow('estado inconsistente');
            expect(mocks.patientAssertCanAccess).not.toHaveBeenCalled();
        });
    });
});
