import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider, persistGlobalRevocationInCache } from '@/modules/authentication/providers/authentication.provider';
import { ILoginAttemptsRepository } from '@/modules/authentication/repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '@/modules/authentication/repositories/trusted-devices.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { assertActorCoversTargetUserPermissions } from '@/modules/user-access/helpers/assert-actor-covers-target';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUserPermissionsRepository } from '@/modules/user-access/repositories/user-permissions.repository';
import { PaginatedUsersResponse, SafeUser, toSafeUser, UpdateOwnProfileDTO, UpdateUserDTO, User, UsersFilters } from '@/modules/users/types/users.types';
import { IUserEmailConfirmationProvider, persistEmailUnconfirmedInCache } from './providers/email-confirmation-cache.provider';
import { IUsersRepository } from './repositories/users.repository';
import { RegisterUserDTO } from './schemas/users.schemas';
import { IUserAvatarUploadManager, UserAvatarService } from './services/user-avatar.service';
import { UserEmailVerificationService } from './services/user-email-verification.service';
import { UserProfessionalCouncilDocumentService } from './services/user-professional-council-document.service';
import { UserSelfService } from './services/user-self.service';

export interface IProfessionalCommissionDefaultsProvider {
    ensureDefaultCommissionRule(professionalId: string, db?: TransactionClient): Promise<void>;
}

export interface UserServiceDeps {
    userRepository: IUsersRepository;
    hashProvider: IHashProvider;
    tokenProvider: ITokenProvider;
    mailProvider: IMailProvider;
    userPermissionsProvider: IUserPermissionsProvider;
    userPermissionsRepository?: Pick<IUserPermissionsRepository, 'checkPermissionsExist' | 'getPermissionCodesByIds' | 'setPermissions'>;
    userSessionRevocationProvider?: IUserSessionsRevocationProvider;
    refreshTokenRepository?: IRefreshTokensRepository;
    loginAttemptsRepository?: ILoginAttemptsRepository;
    userEmailConfirmationProvider?: IUserEmailConfirmationProvider;
    auditLogger?: IAuditLogger;
    trustedDevicesRepository?: ITrustedDevicesRepository;
    userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsByUserId'>;
    uploadsService?: IUserAvatarUploadManager;
    professionalCommissionDefaultsProvider?: IProfessionalCommissionDefaultsProvider;
}

let lastUserStatusChangeMs = 0;

function allocateUserStatusChangeDate(): Date {
    const now = Date.now();
    lastUserStatusChangeMs = Math.max(now, lastUserStatusChangeMs + 1);
    return new Date(lastUserStatusChangeMs);
}

export class UserService {
    private readonly userRepository: IUsersRepository;
    private readonly hashProvider: IHashProvider;
    private readonly tokenProvider: ITokenProvider;
    private readonly mailProvider: IMailProvider;
    private readonly userPermissionsProvider: IUserPermissionsProvider;
    private readonly userPermissionsRepository?: Pick<IUserPermissionsRepository, 'checkPermissionsExist' | 'getPermissionCodesByIds' | 'setPermissions'>;
    private readonly userSessionRevocationProvider?: IUserSessionsRevocationProvider;
    private readonly refreshTokenRepository?: IRefreshTokensRepository;
    private readonly loginAttemptsRepository?: ILoginAttemptsRepository;
    private readonly userEmailConfirmationProvider?: IUserEmailConfirmationProvider;
    private readonly auditLogger: IAuditLogger;
    private readonly trustedDevicesRepository?: ITrustedDevicesRepository;
    private readonly uploadsService?: IUserAvatarUploadManager;
    private readonly professionalCommissionDefaultsProvider?: IProfessionalCommissionDefaultsProvider;
    private readonly emailVerificationService: UserEmailVerificationService;
    private readonly selfService: UserSelfService;
    private readonly avatarService: UserAvatarService;
    private readonly professionalCouncilDocumentService: UserProfessionalCouncilDocumentService;

    constructor(deps: UserServiceDeps) {
        this.userRepository = deps.userRepository;
        this.hashProvider = deps.hashProvider;
        this.tokenProvider = deps.tokenProvider;
        this.mailProvider = deps.mailProvider;
        this.userPermissionsProvider = deps.userPermissionsProvider;
        this.userPermissionsRepository = deps.userPermissionsRepository;
        this.userSessionRevocationProvider = deps.userSessionRevocationProvider;
        this.refreshTokenRepository = deps.refreshTokenRepository;
        this.loginAttemptsRepository = deps.loginAttemptsRepository;
        this.userEmailConfirmationProvider = deps.userEmailConfirmationProvider;
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
        this.trustedDevicesRepository = deps.trustedDevicesRepository;
        this.uploadsService = deps.uploadsService;
        this.professionalCommissionDefaultsProvider = deps.professionalCommissionDefaultsProvider;
        this.emailVerificationService = new UserEmailVerificationService({
            userRepository: deps.userRepository,
            tokenProvider: deps.tokenProvider,
            mailProvider: deps.mailProvider,
            userEmailConfirmationProvider: deps.userEmailConfirmationProvider,
            auditLogger: this.auditLogger,
        });
        this.selfService = new UserSelfService({
            userRepository: deps.userRepository,
            userPermissionsProvider: deps.userPermissionsProvider,
            userDepartmentsRepository: deps.userDepartmentsRepository,
            auditLogger: this.auditLogger,
        });
        this.avatarService = new UserAvatarService({
            userRepository: deps.userRepository,
            uploadsService: deps.uploadsService,
            auditLogger: this.auditLogger,
        });
        this.professionalCouncilDocumentService = new UserProfessionalCouncilDocumentService({
            userRepository: deps.userRepository,
            uploadsService: deps.uploadsService,
            auditLogger: this.auditLogger,
        });
    }

    private async assertCanManageTargetUser(targetUser: User, actorId: string, action: 'update' | 'delete'): Promise<void> {
        assertActorId(actorId);
        if (actorId === targetUser.id) {
            return;
        }
        if (targetUser.isSuperUser) {
            const isActorSuperAdmin = await this.userRepository.isUserSuperAdmin(actorId);
            if (!isActorSuperAdmin) {
                const message =
                    action === 'delete'
                        ? 'Acesso negado. Apenas Super Admins podem excluir um Super Admin.'
                        : 'Acesso negado. Apenas Super Admins podem alterar outro Super Admin.';
                throw new AppError(message, 403);
            }
            return;
        }
        await assertActorCoversTargetUserPermissions(actorId, targetUser.id, this.userPermissionsProvider, this.userRepository);
    }

    private async assertCanChangeUserEmail(actorId: string): Promise<void> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.USERS_CHANGE_EMAIL)) {
            return;
        }
        const isActorSuperAdmin = await this.userRepository.isUserSuperAdmin(actorId);
        if (isActorSuperAdmin) {
            return;
        }
        throw new AppError('Acesso negado. Você precisa da permissão users:change-email para alterar o e-mail de um usuário.', 403);
    }

    private async revokeSessionTokensAndDevices(userId: string, tx: TransactionClient): Promise<void> {
        if (this.refreshTokenRepository) {
            await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
        }
        if (this.trustedDevicesRepository) {
            await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
        }
    }

    async list(page: number, limit: number, filters?: UsersFilters): Promise<PaginatedUsersResponse> {
        const { users, total } = await this.userRepository.findMany(page, limit, filters);
        const totalPages = Math.ceil(total / limit) || 1;
        return {
            users: users.map((u) => toSafeUser(u)),
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    }

    getOwnPermissions(userId: string): Promise<{ isSuperUser: boolean; permissions: string[] }> {
        return this.selfService.getOwnPermissions(userId);
    }

    getOwnDepartments(userId: string): Promise<{ departments: Department[] }> {
        return this.selfService.getOwnDepartments(userId);
    }

    getProfile(userId: string): Promise<SafeUser> {
        return this.selfService.getProfile(userId);
    }

    updateOwnProfile(userId: string, data: UpdateOwnProfileDTO): Promise<SafeUser> {
        return this.selfService.updateOwnProfile(userId, data);
    }

    setOwnAvatar(userId: string, uploadId: string): Promise<SafeUser> {
        return this.avatarService.setAvatar(userId, uploadId, userId);
    }

    removeOwnAvatar(userId: string): Promise<SafeUser> {
        return this.avatarService.removeAvatar(userId, userId);
    }

    async updateUserAvatar(id: string, uploadId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        return this.avatarService.setAvatar(id, uploadId, actorId);
    }

    async removeUserAvatar(id: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        return this.avatarService.removeAvatar(id, actorId);
    }

    async updateUserProfessionalCouncilDocument(id: string, uploadId: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        return this.professionalCouncilDocumentService.setDocument(id, uploadId, actorId);
    }

    async removeUserProfessionalCouncilDocument(id: string, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        return this.professionalCouncilDocumentService.removeDocument(id, actorId);
    }

    confirmEmail(confirmEmailToken: string): Promise<void> {
        return this.emailVerificationService.confirmEmail(confirmEmailToken);
    }

    resendConfirmEmail(userId: string): Promise<void> {
        return this.emailVerificationService.resendConfirmEmail(userId);
    }

    async registerUser(data: RegisterUserDTO, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        const {
            password: rawPassword,
            passwordConfirmation: _passwordConfirmation,
            permissions: requestedPermissions,
            professionalCouncilDocumentUploadId,
            ...userData
        } = data;
        if (professionalCouncilDocumentUploadId && !this.uploadsService) {
            throw new AppError('Serviço de uploads não configurado.', 500, 'UPLOAD_SERVICE_UNAVAILABLE');
        }
        const userAlreadyExists = await this.userRepository.findByEmail(data.email);
        if (userAlreadyExists) {
            throw new AppError('Esse e-mail já está vinculado a uma conta cadastrada no sistema.', 409);
        }
        const uniquePermissions = requestedPermissions ? [...new Set(requestedPermissions)] : [];
        if (data.departments && data.departments.length > 0) {
            const departmentsExists = await this.userRepository.checkDepartmentsExist(data.departments);
            if (!departmentsExists) {
                throw new AppError('Um ou mais IDs de departamentos informados são inválidos ou não existem.', 400);
            }
            const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
            if (!actorPermissions.includes(PERMISSIONS.ALL)) {
                const departmentPermissionCodes = await this.userRepository.getDepartmentsPermissionCodes(data.departments);
                const hasAllPermissions = departmentPermissionCodes.every((code) => actorPermissions.includes(code));
                if (!hasAllPermissions) {
                    throw new AppError('Você não pode vincular departamentos que concedam permissões que você não possui.', 403);
                }
            }
        }
        if (uniquePermissions.length > 0) {
            if (!this.userPermissionsRepository) {
                throw new AppError('Repositório de permissões de usuário não configurado.', 500);
            }
            const permissionsExist = await this.userPermissionsRepository.checkPermissionsExist(uniquePermissions);
            if (!permissionsExist) {
                throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
            }
            const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
            if (!actorPermissions.includes(PERMISSIONS.ALL)) {
                const requestedPermissionCodes = await this.userPermissionsRepository.getPermissionCodesByIds(uniquePermissions);
                const hasAllPermissions = requestedPermissionCodes.every((code) => actorPermissions.includes(code));
                if (!hasAllPermissions) {
                    throw new AppError('Você não pode conceder permissões que você não possui.', 403);
                }
            }
        }
        const hashedPassword = await this.hashProvider.hash(rawPassword);
        const createdUser = await this.userRepository.transaction(async (tx) => {
            const user = await this.userRepository.create(
                {
                    ...userData,
                    ...(professionalCouncilDocumentUploadId ? { professionalCouncilDocumentUploadId } : {}),
                    passwordHash: hashedPassword,
                },
                actorId,
                tx,
            );
            if (professionalCouncilDocumentUploadId) {
                await this.uploadsService!.claimUpload(
                    {
                        uploadId: professionalCouncilDocumentUploadId,
                        actorId,
                        expectedPurpose: 'professional_council_document',
                        ownerEntityType: 'user',
                        ownerEntityId: user.id,
                    },
                    tx,
                );
            }
            await this.professionalCommissionDefaultsProvider?.ensureDefaultCommissionRule(user.id, tx);
            if (uniquePermissions.length > 0) {
                await this.userPermissionsRepository!.setPermissions(user.id, uniquePermissions, actorId, tx);
            }
            const confirmationToken = this.tokenProvider.generateEmailConfirmationToken(user.id, user.email, false);
            await this.emailVerificationService.sendConfirmationEmail(user, confirmationToken, 'EMAIL CONFIRMATION - LINK', tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_CREATED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: {
                        departmentIds: data.departments ?? [],
                        ...(uniquePermissions.length > 0 ? { permissionIds: uniquePermissions } : {}),
                        ...(professionalCouncilDocumentUploadId ? { professionalCouncilDocumentUploadId } : {}),
                    },
                },
                tx,
            );
            return user;
        });
        this.mailProvider.notifyEnqueued?.();
        return { ...toSafeUser(createdUser) };
    }

    private async applyAdminEmailChangeUpdate(
        id: string,
        updatePayload: UpdateUserDTO,
        previousEmail: string,
        changedFields: string[],
        actorId: string,
        revokedAt: Date,
    ): Promise<User | null> {
        return this.userRepository.transaction(async (tx) => {
            const savedUser = await this.userRepository.update(id, updatePayload, tx);
            if (!savedUser) {
                return null;
            }
            if (this.userSessionRevocationProvider) {
                await this.userRepository.setTokensRevokedAt(id, revokedAt, tx);
            }
            await this.revokeSessionTokensAndDevices(id, tx);
            const confirmationToken = this.tokenProvider.generateEmailConfirmationToken(savedUser.id, savedUser.email, false);
            await this.emailVerificationService.sendConfirmationEmail(savedUser, confirmationToken, 'EMAIL CHANGE CONFIRMATION - LINK', tx);
            await this.emailVerificationService.sendEmailChangedSecurityNotice(
                {
                    previousEmail,
                    newEmail: savedUser.email,
                    firstName: savedUser.firstName,
                    lastName: savedUser.lastName,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_EMAIL_CHANGED,
                    entityType: 'user',
                    entityId: id,
                    subjectId: id,
                    metadata: { changedFields },
                },
                tx,
            );
            return savedUser;
        });
    }

    private async applyAdminProfileUpdate(id: string, updatePayload: UpdateUserDTO, changedFields: string[], actorId: string): Promise<User | null> {
        return this.userRepository.transaction(async (tx) => {
            const savedUser = await this.userRepository.update(id, updatePayload, tx);
            if (!savedUser) {
                return null;
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_UPDATED,
                    entityType: 'user',
                    entityId: id,
                    subjectId: id,
                    metadata: { changedFields },
                },
                tx,
            );
            return savedUser;
        });
    }

    async updateUser(id: string, data: UpdateUserDTO, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        if (Object.keys(data).length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        const previousEmail = targetUser.email;
        const emailChanged = Boolean(data.email && data.email !== previousEmail);
        if (actorId === id && emailChanged) {
            throw new AppError('Você não pode alterar seu próprio e-mail por esta rota.', 403);
        }
        if (emailChanged) {
            await this.assertCanChangeUserEmail(actorId);
        }
        if (emailChanged && data.email) {
            const existingEmail = await this.userRepository.findByEmail(data.email);
            if (existingEmail && existingEmail.id !== id) {
                throw new AppError('Esse e-mail já está vinculado a uma conta cadastrada no sistema.', 409);
            }
        }
        const updatePayload: UpdateUserDTO = { ...data };
        if (emailChanged) {
            updatePayload.isEmailConfirmed = false;
        }
        const changedFields = Object.entries(updatePayload)
            .filter(([key, value]) => value !== undefined && targetUser[key as keyof typeof targetUser] !== value)
            .map(([key]) => key);
        if (changedFields.length === 0) {
            return { ...toSafeUser(targetUser) };
        }
        const revokedAt = emailChanged ? new Date() : null;
        const updatedUser = emailChanged
            ? await this.applyAdminEmailChangeUpdate(id, updatePayload, previousEmail, changedFields, actorId, revokedAt!)
            : await this.applyAdminProfileUpdate(id, updatePayload, changedFields, actorId);
        if (!updatedUser) {
            throw new AppError('Ocorreu algum problema durante a atualização do usuário.', 500);
        }
        if (!emailChanged) {
            return { ...toSafeUser(updatedUser) };
        }
        await Promise.all([
            persistEmailUnconfirmedInCache(this.userEmailConfirmationProvider, id),
            revokedAt ? persistGlobalRevocationInCache(this.userSessionRevocationProvider, id, revokedAt) : Promise.resolve(),
        ]);
        this.mailProvider.notifyEnqueued?.();
        return { ...toSafeUser(updatedUser) };
    }

    async deleteUser(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        if (actorId === id) {
            throw new AppError('Você não pode excluir sua própria conta por esta rota.', 400);
        }
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'delete');
        const releasedRefs = await this.userRepository.transaction(async (tx) => {
            const lockedUser = await this.userRepository.findByIdForUpdate(id, tx);
            if (!lockedUser) {
                throw new AppError('Usuário não encontrado.', 404);
            }
            if (this.loginAttemptsRepository) {
                await this.loginAttemptsRepository.anonymizeByUser(id, lockedUser.email, tx);
            }
            const releasedAvatarRef =
                lockedUser.avatarUploadId && this.uploadsService
                    ? await this.uploadsService.releaseUpload(
                          {
                              uploadId: lockedUser.avatarUploadId,
                              expectedOwnerEntityType: 'user',
                              expectedOwnerEntityId: lockedUser.id,
                          },
                          tx,
                      )
                    : null;
            const releasedDocumentRef =
                lockedUser.professionalCouncilDocumentUploadId && this.uploadsService
                    ? await this.uploadsService.releaseUpload(
                          {
                              uploadId: lockedUser.professionalCouncilDocumentUploadId,
                              expectedOwnerEntityType: 'user',
                              expectedOwnerEntityId: lockedUser.id,
                          },
                          tx,
                      )
                    : null;
            await this.userRepository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_DELETED,
                    entityType: 'user',
                    entityId: id,
                    subjectId: id,
                },
                tx,
            );
            return { releasedAvatarRef, releasedDocumentRef };
        });
        await Promise.all([
            this.uploadsService ? this.uploadsService.deleteObjectAfterCommit(releasedRefs.releasedAvatarRef) : Promise.resolve(),
            this.uploadsService ? this.uploadsService.deleteObjectAfterCommit(releasedRefs.releasedDocumentRef) : Promise.resolve(),
            this.userPermissionsProvider.invalidatePermissions(id),
            this.userEmailConfirmationProvider ? this.userEmailConfirmationProvider.invalidate(id) : Promise.resolve(),
            this.userSessionRevocationProvider ? this.userSessionRevocationProvider.markUserRevokedInCache(id) : Promise.resolve(),
        ]);
    }

    async updateUserStatus(id: string, isActive: boolean, actorId: string): Promise<SafeUser> {
        assertActorId(actorId);
        if (actorId === id) {
            throw new AppError('Você não pode alterar o status da sua própria conta.', 400);
        }
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        if (targetUser.isActive === isActive) {
            return { ...toSafeUser(targetUser) };
        }
        const statusChangedAtInsideTx = { value: allocateUserStatusChangeDate() };
        const updatedUser = await this.userRepository.transaction(async (tx) => {
            const savedUser = await this.userRepository.updateStatus(id, isActive, tx);
            if (!savedUser) {
                return null;
            }
            // A data é alocada após o UPDATE (que já adquiriu o lock da linha),
            // garantindo que mudanças concorrentes de status tenham timestamps ordenados.
            statusChangedAtInsideTx.value = allocateUserStatusChangeDate();
            if (!isActive) {
                await this.userRepository.setTokensRevokedAt(id, statusChangedAtInsideTx.value, tx);
                await this.revokeSessionTokensAndDevices(id, tx);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: isActive ? AUDIT_ACTIONS.USER_REACTIVATED : AUDIT_ACTIONS.USER_SUSPENDED,
                    entityType: 'user',
                    entityId: id,
                    subjectId: id,
                    metadata: { isActive },
                },
                tx,
            );
            return savedUser;
        });
        if (!updatedUser) {
            throw new AppError('Ocorreu algum problema durante a atualização do status do usuário.', 500);
        }
        if (this.userSessionRevocationProvider) {
            if (!isActive) {
                await this.userSessionRevocationProvider.markUserRevokedInCache(id, statusChangedAtInsideTx.value);
            } else {
                await this.userSessionRevocationProvider.markUserActiveInCache(id, statusChangedAtInsideTx.value);
            }
        }
        return { ...toSafeUser(updatedUser) };
    }

    async revokeUserSessions(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        if (actorId === id) {
            throw new AppError('Para encerrar suas próprias sessões, utilize a rota de gerenciamento de sessões da sua conta.', 400);
        }
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'update');
        const revokedAt = new Date();
        await this.userRepository.transaction(async (tx) => {
            await this.userRepository.setTokensRevokedAt(id, revokedAt, tx);
            await this.revokeSessionTokensAndDevices(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_SESSIONS_REVOKED_BY_ADMIN,
                    entityType: 'user',
                    entityId: id,
                    subjectId: id,
                },
                tx,
            );
        });
        await persistGlobalRevocationInCache(this.userSessionRevocationProvider, id, revokedAt);
    }
}
