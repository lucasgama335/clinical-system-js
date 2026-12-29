import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IUsersRepository } from '../repositories/users.repository';
import { SafeUser, toSafeUser } from '../types/users.types';
import type { IUserAvatarUploadManager } from './user-avatar.service';

export interface UserProfessionalCouncilDocumentServiceDeps {
    userRepository: IUsersRepository;
    uploadsService?: IUserAvatarUploadManager;
    auditLogger: IAuditLogger;
}

export class UserProfessionalCouncilDocumentService {
    constructor(private readonly deps: UserProfessionalCouncilDocumentServiceDeps) {}

    private requireUploadsService(): IUserAvatarUploadManager {
        if (!this.deps.uploadsService) {
            throw new AppError('Serviço de uploads não configurado.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
        }
        return this.deps.uploadsService;
    }

    async setDocument(targetUserId: string, uploadId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();

        const { user, releasedRef } = await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(targetUserId, tx);
            if (!lockedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const previousUploadId = lockedUser.professionalCouncilDocumentUploadId;
            if (previousUploadId === uploadId) {
                return { user: lockedUser, releasedRef: null };
            }

            const claimed = await uploadsService.claimUpload(
                {
                    uploadId,
                    actorId,
                    expectedPurpose: 'professional_council_document',
                    ownerEntityType: 'user',
                    ownerEntityId: lockedUser.id,
                },
                tx,
            );

            const updatedUser = await this.deps.userRepository.updateProfessionalCouncilDocument(lockedUser.id, claimed.id, tx);
            if (!updatedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const released = previousUploadId
                ? await uploadsService.releaseUpload(
                      {
                          uploadId: previousUploadId,
                          expectedOwnerEntityType: 'user',
                          expectedOwnerEntityId: lockedUser.id,
                      },
                      tx,
                  )
                : null;

            await this.deps.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_PROFESSIONAL_COUNCIL_DOCUMENT_UPDATED,
                    entityType: 'user',
                    entityId: lockedUser.id,
                    subjectId: lockedUser.id,
                    metadata: {
                        uploadId: claimed.id,
                        replacedPrevious: Boolean(previousUploadId),
                        updatedBySelf: actorId === lockedUser.id,
                    },
                },
                tx,
            );

            return { user: updatedUser, releasedRef: released };
        });

        await uploadsService.deleteObjectAfterCommit(releasedRef);
        return toSafeUser(user);
    }

    async removeDocument(targetUserId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();

        const { user, releasedRef } = await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(targetUserId, tx);
            if (!lockedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const previousUploadId = lockedUser.professionalCouncilDocumentUploadId;
            if (!previousUploadId) {
                return { user: lockedUser, releasedRef: null };
            }

            const updatedUser = await this.deps.userRepository.updateProfessionalCouncilDocument(lockedUser.id, null, tx);
            if (!updatedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const released = await uploadsService.releaseUpload(
                {
                    uploadId: previousUploadId,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: lockedUser.id,
                },
                tx,
            );

            await this.deps.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_PROFESSIONAL_COUNCIL_DOCUMENT_REMOVED,
                    entityType: 'user',
                    entityId: lockedUser.id,
                    subjectId: lockedUser.id,
                    metadata: {
                        previousUploadId,
                        updatedBySelf: actorId === lockedUser.id,
                    },
                },
                tx,
            );

            return { user: updatedUser, releasedRef: released };
        });

        await uploadsService.deleteObjectAfterCommit(releasedRef);
        return toSafeUser(user);
    }
}
