import { AppError } from '@/common/exceptions/AppError';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { UploadRecord, UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserProfessionalCouncilDocumentService } from '../services/user-professional-council-document.service';
import type { IUserAvatarUploadManager } from '../services/user-avatar.service';
import { makeCreateUser } from './factories/users.factory';
import { InMemoryUsersRepository } from './repositories/in-memory-users.repository';

const DOCUMENT_UPLOAD_ID = '11111111-1111-4111-8111-111111111111';
const PREVIOUS_DOCUMENT_UPLOAD_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_UPLOAD_ID = '33333333-3333-4333-8333-333333333333';

function makeClaimedUpload(override: Partial<UploadRecord> = {}): UploadRecord {
    const now = new Date();
    return {
        id: DOCUMENT_UPLOAD_ID,
        purpose: 'professional_council_document',
        status: 'claimed',
        storageDriver: 'local',
        storageKey: 'professional_council_document/2026/12/object.pdf',
        originalFilename: 'carteira.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 256,
        sha256: 'hash',
        uploadedById: 'actor-id',
        ownerEntityType: 'user',
        ownerEntityId: 'target-id',
        expiresAt: null,
        claimedAt: now,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        ...override,
    };
}

describe('[UNIT TEST]: UserProfessionalCouncilDocumentService', () => {
    let usersRepository: InMemoryUsersRepository;
    let uploadsService: IUserAvatarUploadManager & {
        claimUpload: ReturnType<typeof vi.fn>;
        releaseUpload: ReturnType<typeof vi.fn>;
        deleteObjectAfterCommit: ReturnType<typeof vi.fn>;
    };
    let auditLogger: {
        record: ReturnType<typeof vi.fn>;
        recordBestEffort: ReturnType<typeof vi.fn>;
    };
    let service: UserProfessionalCouncilDocumentService;

    beforeEach(() => {
        vi.clearAllMocks();
        usersRepository = new InMemoryUsersRepository();
        uploadsService = {
            claimUpload: vi.fn(async (params) =>
                makeClaimedUpload({
                    id: params.uploadId,
                    ownerEntityId: params.ownerEntityId,
                    uploadedById: params.actorId,
                }),
            ),
            releaseUpload: vi.fn(async (params): Promise<UploadStorageRef> => ({
                id: params.uploadId,
                storageDriver: 'local',
                storageKey: `professional_council_document/2026/12/${params.uploadId}.pdf`,
            })),
            deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
        };
        auditLogger = {
            record: vi.fn().mockResolvedValue(undefined),
            recordBestEffort: vi.fn().mockResolvedValue(undefined),
        };
        service = new UserProfessionalCouncilDocumentService({
            userRepository: usersRepository,
            uploadsService,
            auditLogger: auditLogger as unknown as IAuditLogger,
        });
    });

    describe('[method]: #setDocument', () => {
        it('deve exigir actorId válido e uploadsService configurado', async () => {
            await expect(service.setDocument('user-1', DOCUMENT_UPLOAD_ID, '   ')).rejects.toMatchObject({
                statusCode: 401,
            });

            const serviceWithoutUploads = new UserProfessionalCouncilDocumentService({
                userRepository: usersRepository,
                auditLogger: auditLogger as unknown as IAuditLogger,
            });
            await expect(
                serviceWithoutUploads.setDocument('user-1', DOCUMENT_UPLOAD_ID, 'actor-1'),
            ).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });
        });

        it('deve lançar 404 quando o usuário alvo não existir sem chamar claim/auditoria', async () => {
            await expect(
                service.setDocument('user-inexistente', DOCUMENT_UPLOAD_ID, 'actor-1'),
            ).rejects.toMatchObject({ statusCode: 404 });

            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve ser no-op quando o mesmo upload já for o documento atual', async () => {
            const user = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: DOCUMENT_UPLOAD_ID }),
            );
            const updateSpy = vi.spyOn(usersRepository, 'updateProfessionalCouncilDocument');

            const result = await service.setDocument(user.id, DOCUMENT_UPLOAD_ID, user.id);

            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
            expect(result.professionalCouncilDocumentUploadId).toBe(DOCUMENT_UPLOAD_ID);
            expect(result.professionalCouncilDocumentUrl).toBe(
                `/api/uploads/${DOCUMENT_UPLOAD_ID}/content`,
            );
        });

        it('deve vincular o documento, auditar e retornar URL de conteúdo', async () => {
            const user = await usersRepository.create(makeCreateUser());

            const result = await service.setDocument(user.id, DOCUMENT_UPLOAD_ID, user.id);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: DOCUMENT_UPLOAD_ID,
                    actorId: user.id,
                    expectedPurpose: 'professional_council_document',
                    ownerEntityType: 'user',
                    ownerEntityId: user.id,
                },
                undefined,
            );
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(auditLogger.record).toHaveBeenCalledWith(
                {
                    actorId: user.id,
                    action: AUDIT_ACTIONS.USER_PROFESSIONAL_COUNCIL_DOCUMENT_UPDATED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: {
                        uploadId: DOCUMENT_UPLOAD_ID,
                        replacedPrevious: false,
                        updatedBySelf: true,
                    },
                },
                undefined,
            );
            expect(result.professionalCouncilDocumentUploadId).toBe(DOCUMENT_UPLOAD_ID);
            expect(result.professionalCouncilDocumentUrl).toBe(
                `/api/uploads/${DOCUMENT_UPLOAD_ID}/content`,
            );
            expect(result).not.toHaveProperty('passwordHash');
        });

        it('deve substituir o documento anterior, liberar o upload antigo e remover o objeto após commit', async () => {
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: PREVIOUS_DOCUMENT_UPLOAD_ID }),
            );
            const previousRef: UploadStorageRef = {
                id: PREVIOUS_DOCUMENT_UPLOAD_ID,
                storageDriver: 'local',
                storageKey: 'professional_council_document/2026/12/previous.pdf',
            };
            uploadsService.releaseUpload.mockResolvedValueOnce(previousRef);

            const result = await service.setDocument(target.id, DOCUMENT_UPLOAD_ID, actor.id);

            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_DOCUMENT_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(previousRef);
            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: actor.id,
                    action: AUDIT_ACTIONS.USER_PROFESSIONAL_COUNCIL_DOCUMENT_UPDATED,
                    metadata: {
                        uploadId: DOCUMENT_UPLOAD_ID,
                        replacedPrevious: true,
                        updatedBySelf: false,
                    },
                }),
                undefined,
            );
            expect(result.professionalCouncilDocumentUploadId).toBe(DOCUMENT_UPLOAD_ID);
        });

        it('deve propagar erro de claim sem atualizar o usuário, liberar anterior ou auditar', async () => {
            const user = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: PREVIOUS_DOCUMENT_UPLOAD_ID }),
            );
            const claimError = new AppError('Upload inválido.', 400, 'UPLOAD_CLAIM_FAILED');
            uploadsService.claimUpload.mockRejectedValueOnce(claimError);

            await expect(service.setDocument(user.id, OTHER_UPLOAD_ID, user.id)).rejects.toBe(
                claimError,
            );

            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
            expect((await usersRepository.findById(user.id))?.professionalCouncilDocumentUploadId).toBe(
                PREVIOUS_DOCUMENT_UPLOAD_ID,
            );
        });
    });

    describe('[method]: #removeDocument', () => {
        it('deve ser no-op quando o usuário não possuir documento', async () => {
            const user = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: null }),
            );
            const updateSpy = vi.spyOn(usersRepository, 'updateProfessionalCouncilDocument');

            const result = await service.removeDocument(user.id, user.id);

            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
            expect(result.professionalCouncilDocumentUrl).toBeNull();
        });

        it('deve remover o documento, liberar o upload, auditar e retornar URL nula', async () => {
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: PREVIOUS_DOCUMENT_UPLOAD_ID }),
            );
            const releasedRef: UploadStorageRef = {
                id: PREVIOUS_DOCUMENT_UPLOAD_ID,
                storageDriver: 'local',
                storageKey: 'professional_council_document/2026/12/previous.pdf',
            };
            uploadsService.releaseUpload.mockResolvedValueOnce(releasedRef);

            const result = await service.removeDocument(target.id, actor.id);

            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_DOCUMENT_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(releasedRef);
            expect(auditLogger.record).toHaveBeenCalledWith(
                {
                    actorId: actor.id,
                    action: AUDIT_ACTIONS.USER_PROFESSIONAL_COUNCIL_DOCUMENT_REMOVED,
                    entityType: 'user',
                    entityId: target.id,
                    subjectId: target.id,
                    metadata: {
                        previousUploadId: PREVIOUS_DOCUMENT_UPLOAD_ID,
                        updatedBySelf: false,
                    },
                },
                undefined,
            );
            expect(result.professionalCouncilDocumentUploadId).toBeNull();
            expect(result.professionalCouncilDocumentUrl).toBeNull();
        });

        it('deve propagar erro de releaseUpload sem remover objeto após commit', async () => {
            const user = await usersRepository.create(
                makeCreateUser({ professionalCouncilDocumentUploadId: PREVIOUS_DOCUMENT_UPLOAD_ID }),
            );
            const releaseError = new Error('release failed');
            uploadsService.releaseUpload.mockRejectedValueOnce(releaseError);

            await expect(service.removeDocument(user.id, user.id)).rejects.toBe(releaseError);

            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });
    });
});
