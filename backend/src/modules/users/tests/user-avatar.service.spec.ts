import { AppError } from '@/common/exceptions/AppError';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadRecord, UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import { UserAvatarService, type IUserAvatarUploadManager } from '../services/user-avatar.service';
import { makeCreateUser } from './factories/users.factory';
import { InMemoryUsersRepository } from './repositories/in-memory-users.repository';

const AVATAR_UPLOAD_ID = '11111111-1111-4111-8111-111111111111';
const PREVIOUS_AVATAR_UPLOAD_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_UPLOAD_ID = '33333333-3333-4333-8333-333333333333';

function makeClaimedUpload(override: Partial<UploadRecord> = {}): UploadRecord {
    const now = new Date();
    return {
        id: AVATAR_UPLOAD_ID,
        purpose: 'user_avatar',
        status: 'claimed',
        storageDriver: 'local',
        storageKey: 'user_avatar/2026/12/object.png',
        originalFilename: 'avatar.png',
        mimeType: 'image/png',
        sizeBytes: 128,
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

describe('[UNIT TEST]: UserAvatarService', () => {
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
    let service: UserAvatarService;

    beforeEach(() => {
        vi.clearAllMocks();
        usersRepository = new InMemoryUsersRepository();
        uploadsService = {
            claimUpload: vi.fn(async (params) => makeClaimedUpload({ id: params.uploadId, ownerEntityId: params.ownerEntityId, uploadedById: params.actorId })),
            releaseUpload: vi.fn(async (params): Promise<UploadStorageRef> => ({
                id: params.uploadId,
                storageDriver: 'local',
                storageKey: `user_avatar/2026/12/${params.uploadId}.png`,
            })),
            deleteObjectAfterCommit: vi.fn().mockResolvedValue(undefined),
        };
        auditLogger = {
            record: vi.fn().mockResolvedValue(undefined),
            recordBestEffort: vi.fn().mockResolvedValue(undefined),
        };
        service = new UserAvatarService({
            userRepository: usersRepository,
            uploadsService,
            auditLogger: auditLogger as unknown as IAuditLogger,
        });
    });

    describe('[method]: #setAvatar', () => {
        it('deve exigir actorId válido antes de verificar/configurar uploads', async () => {
            await expect(service.setAvatar('user-1', AVATAR_UPLOAD_ID, '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });

        it('deve lançar 500 UPLOAD_SERVICE_UNAVAILABLE quando uploadsService não for configurado', async () => {
            const serviceWithoutUploads = new UserAvatarService({
                userRepository: usersRepository,
                auditLogger: auditLogger as unknown as IAuditLogger,
            });

            await expect(serviceWithoutUploads.setAvatar('user-1', AVATAR_UPLOAD_ID, 'actor-1')).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
                message: 'Serviço de uploads não configurado.',
            });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
        });

        it('deve lançar 404 quando o usuário alvo não existir sem chamar claim/auditoria', async () => {
            await expect(service.setAvatar('user-inexistente', AVATAR_UPLOAD_ID, 'actor-1')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve retornar usuário sem efeitos colaterais quando o mesmo upload já for o avatar atual', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: AVATAR_UPLOAD_ID }));
            const updateSpy = vi.spyOn(usersRepository, 'updateAvatar');

            const result = await service.setAvatar(user.id, AVATAR_UPLOAD_ID, user.id);

            expect(result.id).toBe(user.id);
            expect(result.avatarUrl).toBe(`/api/uploads/${AVATAR_UPLOAD_ID}/content`);
            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.claimUpload).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve adquirir upload, atualizar avatar sem anterior e registrar auditoria com updatedBySelf=true para o próprio usuário', async () => {
            const user = await usersRepository.create(makeCreateUser());
            const updateSpy = vi.spyOn(usersRepository, 'updateAvatar');

            const result = await service.setAvatar(user.id, AVATAR_UPLOAD_ID, user.id);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                {
                    uploadId: AVATAR_UPLOAD_ID,
                    actorId: user.id,
                    expectedPurpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: user.id,
                },
                undefined,
            );
            expect(updateSpy).toHaveBeenCalledWith(user.id, AVATAR_UPLOAD_ID, undefined);
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(auditLogger.record).toHaveBeenCalledWith(
                {
                    actorId: user.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_UPDATED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: {
                        avatarUploadId: AVATAR_UPLOAD_ID,
                        replacedPrevious: false,
                        updatedBySelf: true,
                    },
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(result.avatarUploadId).toBe(AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${AVATAR_UPLOAD_ID}/content`);
            expect(result).not.toHaveProperty('passwordHash');
            expect(await usersRepository.findById(user.id)).toMatchObject({ avatarUploadId: AVATAR_UPLOAD_ID });
        });

        it('deve substituir avatar anterior, liberar upload antigo e remover objeto somente após commit quando administrador troca avatar de outro usuário', async () => {
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const previousRef: UploadStorageRef = {
                id: PREVIOUS_AVATAR_UPLOAD_ID,
                storageDriver: 'local',
                storageKey: 'user_avatar/2026/12/previous.png',
            };
            uploadsService.claimUpload.mockResolvedValueOnce(makeClaimedUpload({ id: AVATAR_UPLOAD_ID, ownerEntityId: target.id, uploadedById: actor.id }));
            uploadsService.releaseUpload.mockResolvedValueOnce(previousRef);

            const result = await service.setAvatar(target.id, AVATAR_UPLOAD_ID, actor.id);

            expect(uploadsService.claimUpload).toHaveBeenCalledWith(
                expect.objectContaining({
                    uploadId: AVATAR_UPLOAD_ID,
                    actorId: actor.id,
                    expectedPurpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: target.id,
                }),
                undefined,
            );
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: target.id,
                },
                undefined,
            );
            expect(auditLogger.record).toHaveBeenCalledWith(
                {
                    actorId: actor.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_UPDATED,
                    entityType: 'user',
                    entityId: target.id,
                    subjectId: target.id,
                    metadata: {
                        avatarUploadId: AVATAR_UPLOAD_ID,
                        replacedPrevious: true,
                        updatedBySelf: false,
                    },
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(previousRef);
            const auditOrder = auditLogger.record.mock.invocationCallOrder[0];
            const deleteOrder = uploadsService.deleteObjectAfterCommit.mock.invocationCallOrder[0];
            expect(deleteOrder).toBeGreaterThan(auditOrder);
            expect(result.avatarUploadId).toBe(AVATAR_UPLOAD_ID);
            expect(result.avatarUrl).toBe(`/api/uploads/${AVATAR_UPLOAD_ID}/content`);
        });

        it('deve propagar erro de claim sem atualizar avatar, liberar anterior ou auditar', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const claimError = new AppError('Upload inválido.', 400, 'UPLOAD_CLAIM_FAILED');
            uploadsService.claimUpload.mockRejectedValueOnce(claimError);
            const updateSpy = vi.spyOn(usersRepository, 'updateAvatar');

            await expect(service.setAvatar(user.id, OTHER_UPLOAD_ID, user.id)).rejects.toBe(claimError);

            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
            expect((await usersRepository.findById(user.id))?.avatarUploadId).toBe(PREVIOUS_AVATAR_UPLOAD_ID);
        });

        it('deve lançar 404 quando updateAvatar não encontrar o usuário após o claim', async () => {
            const user = await usersRepository.create(makeCreateUser());
            vi.spyOn(usersRepository, 'updateAvatar').mockResolvedValueOnce(null);

            await expect(service.setAvatar(user.id, AVATAR_UPLOAD_ID, user.id)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve propagar erro de auditoria sem chamar deleteObjectAfterCommit', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const auditError = new Error('audit down');
            auditLogger.record.mockRejectedValueOnce(auditError);

            await expect(service.setAvatar(user.id, AVATAR_UPLOAD_ID, user.id)).rejects.toThrow('audit down');

            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });

        it('deve propagar erro de deleteObjectAfterCommit após a atualização já persistida', async () => {
            const user = await usersRepository.create(makeCreateUser());
            const deleteError = new Error('storage unavailable');
            uploadsService.deleteObjectAfterCommit.mockRejectedValueOnce(deleteError);

            await expect(service.setAvatar(user.id, AVATAR_UPLOAD_ID, user.id)).rejects.toBe(deleteError);
            expect((await usersRepository.findById(user.id))?.avatarUploadId).toBe(AVATAR_UPLOAD_ID);
        });
    });

    describe('[method]: #removeAvatar', () => {
        it('deve exigir actorId válido e uploadsService configurado', async () => {
            await expect(service.removeAvatar('user-1', '')).rejects.toMatchObject({ statusCode: 401 });
            const serviceWithoutUploads = new UserAvatarService({
                userRepository: usersRepository,
                auditLogger: auditLogger as unknown as IAuditLogger,
            });
            await expect(serviceWithoutUploads.removeAvatar('user-1', 'actor-1')).rejects.toMatchObject({
                statusCode: 500,
                code: 'UPLOAD_SERVICE_UNAVAILABLE',
            });
        });

        it('deve lançar 404 quando usuário não existir', async () => {
            await expect(service.removeAvatar('user-inexistente', 'actor-1')).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
        });

        it('deve ser no-op quando usuário não possuir avatar', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: null }));
            const updateSpy = vi.spyOn(usersRepository, 'updateAvatar');

            const result = await service.removeAvatar(user.id, user.id);

            expect(result.avatarUploadId).toBeNull();
            expect(result.avatarUrl).toBeNull();
            expect(updateSpy).not.toHaveBeenCalled();
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(null);
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve remover avatar, liberar upload e registrar auditoria para o próprio usuário', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const releasedRef: UploadStorageRef = {
                id: PREVIOUS_AVATAR_UPLOAD_ID,
                storageDriver: 'local',
                storageKey: 'user_avatar/2026/12/previous.png',
            };
            uploadsService.releaseUpload.mockResolvedValueOnce(releasedRef);

            const result = await service.removeAvatar(user.id, user.id);

            expect(usersRepository.items[0].avatarUploadId).toBeNull();
            expect(uploadsService.releaseUpload).toHaveBeenCalledWith(
                {
                    uploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: user.id,
                },
                undefined,
            );
            expect(auditLogger.record).toHaveBeenCalledWith(
                {
                    actorId: user.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_REMOVED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: {
                        previousAvatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                        updatedBySelf: true,
                    },
                },
                undefined,
            );
            expect(uploadsService.deleteObjectAfterCommit).toHaveBeenCalledWith(releasedRef);
            expect(result.avatarUploadId).toBeNull();
            expect(result.avatarUrl).toBeNull();
        });

        it('deve registrar updatedBySelf=false quando outro ator remove o avatar', async () => {
            const actor = await usersRepository.create(makeCreateUser());
            const target = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));

            await service.removeAvatar(target.id, actor.id);

            expect(auditLogger.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: actor.id,
                    action: AUDIT_ACTIONS.USER_AVATAR_REMOVED,
                    entityId: target.id,
                    subjectId: target.id,
                    metadata: {
                        previousAvatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID,
                        updatedBySelf: false,
                    },
                }),
                undefined,
            );
        });

        it('deve lançar 404 quando updateAvatar não encontrar usuário e não liberar/auditar', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            vi.spyOn(usersRepository, 'updateAvatar').mockResolvedValueOnce(null);

            await expect(service.removeAvatar(user.id, user.id)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Usuário não encontrado.',
            });
            expect(uploadsService.releaseUpload).not.toHaveBeenCalled();
            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });

        it('deve propagar erro de releaseUpload sem remover objeto após commit', async () => {
            const user = await usersRepository.create(makeCreateUser({ avatarUploadId: PREVIOUS_AVATAR_UPLOAD_ID }));
            const releaseError = new Error('release failed');
            uploadsService.releaseUpload.mockRejectedValueOnce(releaseError);

            await expect(service.removeAvatar(user.id, user.id)).rejects.toBe(releaseError);

            expect(uploadsService.deleteObjectAfterCommit).not.toHaveBeenCalled();
            expect(auditLogger.record).not.toHaveBeenCalled();
        });
    });
});
