import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { UploadsService } from '@/modules/uploads/uploads.service';
import { IUsersRepository } from '../repositories/users.repository';
import { SafeUser, toSafeUser } from '../types/users.types';

export type IUserAvatarUploadManager = Pick<UploadsService, 'claimUpload' | 'releaseUpload' | 'deleteObjectAfterCommit'>;

export interface UserAvatarServiceDeps {
    userRepository: IUsersRepository;
    uploadsService?: IUserAvatarUploadManager;
    auditLogger: IAuditLogger;
}

export class UserAvatarService {
    constructor(private readonly deps: UserAvatarServiceDeps) {}

    private requireUploadsService(): IUserAvatarUploadManager {
        if (!this.deps.uploadsService) {
            throw new AppError('Serviço de uploads não configurado.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
        }

        return this.deps.uploadsService;
    }

    async setAvatar(targetUserId: string, uploadId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();

        const { user, releasedRef } = await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(targetUserId, tx);
            if (!lockedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const previousAvatarUploadId = lockedUser.avatarUploadId;

            if (previousAvatarUploadId === uploadId) {
                return { user: lockedUser, releasedRef: null };
            }

            const claimed = await uploadsService.claimUpload(
                {
                    uploadId,
                    actorId,
                    expectedPurpose: 'user_avatar',
                    ownerEntityType: 'user',
                    ownerEntityId: lockedUser.id,
                },
                tx,
            );

            const updatedUser = await this.deps.userRepository.updateAvatar(lockedUser.id, claimed.id, tx);
            if (!updatedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const released = previousAvatarUploadId
                ? await uploadsService.releaseUpload(
                      {
                          uploadId: previousAvatarUploadId,
                          expectedOwnerEntityType: 'user',
                          expectedOwnerEntityId: lockedUser.id,
                      },
                      tx,
                  )
                : null;

            await this.deps.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_AVATAR_UPDATED,
                    entityType: 'user',
                    entityId: lockedUser.id,
                    subjectId: lockedUser.id,
                    metadata: {
                        avatarUploadId: claimed.id,
                        replacedPrevious: Boolean(previousAvatarUploadId),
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

    async removeAvatar(targetUserId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const uploadsService = this.requireUploadsService();

        const { user, releasedRef } = await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(targetUserId, tx);
            if (!lockedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const previousAvatarUploadId = lockedUser.avatarUploadId;
            if (!previousAvatarUploadId) {
                return { user: lockedUser, releasedRef: null };
            }

            const updatedUser = await this.deps.userRepository.updateAvatar(lockedUser.id, null, tx);
            if (!updatedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }

            const released = await uploadsService.releaseUpload(
                {
                    uploadId: previousAvatarUploadId,
                    expectedOwnerEntityType: 'user',
                    expectedOwnerEntityId: lockedUser.id,
                },
                tx,
            );

            await this.deps.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_AVATAR_REMOVED,
                    entityType: 'user',
                    entityId: lockedUser.id,
                    subjectId: lockedUser.id,
                    metadata: {
                        previousAvatarUploadId,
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
