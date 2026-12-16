import { AppError } from '@/common/exceptions/AppError';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { escapeHtml } from '@/common/utils/escape-html';
import { TransactionClient } from '@/database';
import { env } from '@/env';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { ILoginAttemptsRepository } from '@/modules/authentication/repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { PaginatedUsersResponse, SafeUser, toSafeUser, UpdateOwnProfileDTO, UpdateUserDTO, User, UsersFilters } from '@/modules/users/types/users.types';
import { IAuditLogger, noopAuditLogger } from '../audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '../audit-logs/types/audit-logs.types';
import { ITrustedDevicesRepository } from '../authentication/repositories/trusted-devices.repository';
import { assertActorCoversTargetUserPermissions } from '../user-access/helpers/assert-actor-covers-target';
import { IUserEmailConfirmationProvider } from './providers/email-confirmation-cache.provider';
import { IUsersRepository } from './repositories/users.repository';
import { RegisterUserDTO } from './schemas/users.schemas';

export class UserService {
    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly hashProvider: IHashProvider,
        private readonly tokenProvider: ITokenProvider,
        private readonly mailProvider: IMailProvider,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly userSessionRevocationProvider?: IUserSessionsRevocationProvider,
        private readonly refreshTokenRepository?: IRefreshTokensRepository,
        private readonly loginAttemptsRepository?: ILoginAttemptsRepository,
        private readonly userEmailConfirmationProvider?: IUserEmailConfirmationProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly trustedDevicesRepository?: ITrustedDevicesRepository,
        private readonly userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsByUserId'>,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    private async persistGlobalRevocationInCache(userId: string, revokedAt: Date): Promise<void> {
        if (!this.userSessionRevocationProvider) {
            return;
        }
        if (this.userSessionRevocationProvider.markTokensRevokedInCache) {
            await this.userSessionRevocationProvider.markTokensRevokedInCache(userId, revokedAt);
            return;
        }
        await this.userSessionRevocationProvider.invalidateRevokedAtCache(userId);
    }

    private async assertCanManageTargetUser(targetUser: User, actorId: string, action: 'update' | 'delete'): Promise<void> {
        this.assertActorId(actorId);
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
        this.assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes('*') || actorPermissions.includes('users:change-email')) {
            return;
        }
        const isActorSuperAdmin = await this.userRepository.isUserSuperAdmin(actorId);
        if (isActorSuperAdmin) {
            return;
        }
        throw new AppError('Acesso negado. Você precisa da permissão users:change-email para alterar o e-mail de um usuário.', 403);
    }

    private async sendConfirmationEmail(user: { email: string; firstName: string; lastName: string }, token: string, logTag: string, tx?: TransactionClient): Promise<void> {
        const confirmationUrl = `${env.FRONTEND_URL}/confirmar-email?token=${token}`;
        if (env.NODE_ENV === 'development') {
            console.log(`📧 [${logTag}]: ${confirmationUrl}`);
        }
        const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
        const html = `
                <p>Olá, ${safeName}!</p>
                <p>Confirme seu e-mail clicando no botão abaixo:</p>
                <a href="${confirmationUrl}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Confirmar E-mail</a>
                <p>Se você não solicitou esta confirmação, ignore este email.</p>
            `;
        if (tx) {
            await this.mailProvider.sendMail(user.email, 'Confirmação de E-mail', html, { tx });
        } else {
            await this.mailProvider.sendMail(user.email, 'Confirmação de E-mail', html);
        }
    }

    private async sendEmailChangedSecurityNotice(target: { previousEmail: string; newEmail: string; firstName: string; lastName: string }, tx?: TransactionClient): Promise<void> {
        const safeName = `${escapeHtml(target.firstName)} ${escapeHtml(target.lastName)}`.trim();
        const safeNewEmail = escapeHtml(target.newEmail);
        const html = `
                <p>Olá, ${safeName}!</p>
                <p>O endereço de e-mail vinculado à sua conta foi alterado para <strong>${safeNewEmail}</strong> e todas as suas sessões ativas foram encerradas.</p>
                <p>Se você não reconhece esta alteração, entre em contato imediatamente com o administrador do sistema.</p>
            `;
        if (tx) {
            await this.mailProvider.sendMail(target.previousEmail, 'Alerta de Segurança — E-mail da conta alterado', html, { tx });
        } else {
            await this.mailProvider.sendMail(target.previousEmail, 'Alerta de Segurança — E-mail da conta alterado', html);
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

    async getOwnPermissions(userId: string): Promise<{ isSuperUser: boolean; permissions: string[] }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const permissions = await this.userPermissionsProvider.getPermissions(userId);
        const isSuperUser = user.isSuperUser || permissions.includes('*');
        return {
            isSuperUser,
            permissions: isSuperUser ? ['*'] : [...permissions].sort(),
        };
    }

    async getOwnDepartments(userId: string): Promise<{ departments: Department[] }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (!this.userDepartmentsRepository) {
            return { departments: [] };
        }
        const departments = await this.userDepartmentsRepository.getDepartmentsByUserId(userId);
        departments.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        return { departments };
    }

    async getProfile(userId: string): Promise<SafeUser> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const safeUser = toSafeUser(user);
        return { ...safeUser };
    }

    async registerUser(data: RegisterUserDTO, actorId: string): Promise<SafeUser> {
        this.assertActorId(actorId);
        const { password: rawPassword, passwordConfirmation: _passwordConfirmation, ...userData } = data;
        const userAlreadyExists = await this.userRepository.findByEmail(data.email);
        if (userAlreadyExists) {
            throw new AppError('Esse e-mail já está vinculado a uma conta cadastrada no sistema.', 409);
        }
        if (data.departments && data.departments.length > 0) {
            const departmentsExists = await this.userRepository.checkDepartmentsExist(data.departments);
            if (!departmentsExists) {
                throw new AppError('Um ou mais IDs de departamentos informados são inválidos ou não existem.', 400);
            }
            const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
            if (!actorPermissions.includes('*')) {
                const departmentPermissionCodes = await this.userRepository.getDepartmentsPermissionCodes(data.departments);
                const hasAllPermissions = departmentPermissionCodes.every((code) => actorPermissions.includes(code));
                if (!hasAllPermissions) {
                    throw new AppError('Você não pode vincular departamentos que concedam permissões que você não possui.', 403);
                }
            }
        }
        const hashedPassword = await this.hashProvider.hash(rawPassword);
        const createdUser = await this.userRepository.transaction(async (tx) => {
            const user = await this.userRepository.create(
                {
                    ...userData,
                    passwordHash: hashedPassword,
                },
                actorId,
                tx,
            );
            const confirmationToken = this.tokenProvider.generateEmailConfirmationToken(user.id, user.email, false);
            await this.sendConfirmationEmail(user, confirmationToken, 'EMAIL CONFIRMATION - LINK', tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.USER_CREATED,
                    entityType: 'user',
                    entityId: user.id,
                    subjectId: user.id,
                    metadata: { departmentIds: data.departments ?? [] },
                },
                tx,
            );
            return user;
        });
        this.mailProvider.notifyEnqueued?.();
        return { ...toSafeUser(createdUser) };
    }

    async updateOwnProfile(userId: string, data: UpdateOwnProfileDTO): Promise<SafeUser> {
        if (Object.keys(data).length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const changedFields = Object.entries(data)
            .filter(([key, value]) => value !== undefined && user[key as keyof typeof user] !== value)
            .map(([key]) => key);
        if (changedFields.length === 0) {
            return { ...toSafeUser(user) };
        }
        const updatedUser = await this.userRepository.update(userId, data);
        if (!updatedUser) {
            throw new AppError('Ocorreu algum problema durante a atualização do usuário.', 500);
        }
        await this.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.USER_PROFILE_UPDATED,
            entityType: 'user',
            entityId: userId,
            subjectId: userId,
            metadata: { changedFields },
        });
        return { ...toSafeUser(updatedUser) };
    }

    async updateUser(id: string, data: UpdateUserDTO, actorId: string): Promise<SafeUser> {
        this.assertActorId(actorId);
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
        let updatedUser: User | null;
        let revokedAt: Date | null = null;
        if (emailChanged) {
            revokedAt = new Date();
            const currentRevokedAt = revokedAt;
            updatedUser = await this.userRepository.transaction(async (tx) => {
                const savedUser = await this.userRepository.update(id, updatePayload, tx);
                if (!savedUser) {
                    return null;
                }
                if (this.userSessionRevocationProvider) {
                    await this.userRepository.setTokensRevokedAt(id, currentRevokedAt, tx);
                }
                if (this.refreshTokenRepository) {
                    await this.refreshTokenRepository.revokeAllTokensByUser(id, undefined, tx);
                }
                if (this.trustedDevicesRepository) {
                    await this.trustedDevicesRepository.revokeAllByUser(id, undefined, tx);
                }
                const confirmationToken = this.tokenProvider.generateEmailConfirmationToken(savedUser.id, savedUser.email, false);
                await this.sendConfirmationEmail(savedUser, confirmationToken, 'EMAIL CHANGE CONFIRMATION - LINK', tx);
                await this.sendEmailChangedSecurityNotice(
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
        } else {
            updatedUser = await this.userRepository.transaction(async (tx) => {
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
        if (!updatedUser) {
            throw new AppError('Ocorreu algum problema durante a atualização do usuário.', 500);
        }
        if (!emailChanged) {
            return { ...toSafeUser(updatedUser) };
        }
        await Promise.all([
            this.userEmailConfirmationProvider ? this.userEmailConfirmationProvider.invalidate(id) : Promise.resolve(),
            revokedAt ? this.persistGlobalRevocationInCache(id, revokedAt) : Promise.resolve(),
        ]);
        this.mailProvider.notifyEnqueued?.();
        return { ...toSafeUser(updatedUser) };
    }

    async deleteUser(id: string, actorId: string): Promise<void> {
        this.assertActorId(actorId);
        if (actorId === id) {
            throw new AppError('Você não pode excluir sua própria conta por esta rota.', 400);
        }
        const targetUser = await this.userRepository.findById(id);
        if (!targetUser) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        await this.assertCanManageTargetUser(targetUser, actorId, 'delete');
        await this.userRepository.transaction(async (tx) => {
            if (this.loginAttemptsRepository) {
                await this.loginAttemptsRepository.anonymizeByUser(id, targetUser.email, tx);
            }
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
        });
        await Promise.all([
            this.userPermissionsProvider.invalidatePermissions(id),
            this.userEmailConfirmationProvider ? this.userEmailConfirmationProvider.invalidate(id) : Promise.resolve(),
            this.userSessionRevocationProvider ? this.userSessionRevocationProvider.markUserRevokedInCache(id) : Promise.resolve(),
        ]);
    }

    async confirmEmail(confirmEmailToken: string): Promise<void> {
        const decoded = this.tokenProvider.decode(confirmEmailToken);
        if (!decoded || !decoded.sub || typeof decoded.sub !== 'string') {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        const user = await this.userRepository.findById(decoded.sub);
        if (!user) {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        let verified: { sub?: string; email?: string; purpose?: string };
        try {
            verified = this.tokenProvider.verifyEmailConfirmationToken(confirmEmailToken, user.email, false);
        } catch {
            throw new AppError('Token de confirmação inválido ou expirado.', 401);
        }
        if (!verified || verified.sub !== user.id || verified.purpose !== 'email-confirmation' || verified.email !== user.email.trim().toLowerCase()) {
            throw new AppError('Token de confirmação de e-mail inválido.', 400);
        }
        if (!user.isActive) {
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }
        if (user.isEmailConfirmed) {
            throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
        }
        const confirmed = await this.userRepository.confirmEmail(user.id, user.email);
        if (!confirmed) {
            const latestUser = await this.userRepository.findById(user.id);
            if (!latestUser || latestUser.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
                throw new AppError('Token de confirmação inválido ou expirado.', 401);
            }
            if (!latestUser.isActive) {
                throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
            }
            if (latestUser.isEmailConfirmed) {
                throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
            }
            throw new AppError('Não foi possível confirmar o e-mail. Tente novamente.', 409);
        }
        if (this.userEmailConfirmationProvider) {
            await this.userEmailConfirmationProvider.invalidate(user.id);
        }
        await this.auditLogger.recordBestEffort({
            actorId: user.id,
            action: AUDIT_ACTIONS.USER_EMAIL_CONFIRMED,
            entityType: 'user',
            entityId: user.id,
            subjectId: user.id,
        });
    }

    async resendConfirmEmail(userId: string): Promise<void> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (user.isEmailConfirmed) {
            throw new AppError('Este e-mail já foi confirmado anteriormente.', 400);
        }
        const resendToken = this.tokenProvider.generateEmailConfirmationToken(user.id, user.email, false);
        await this.sendConfirmationEmail(user, resendToken, 'RESEND CONFIRM EMAIL - LINK');
    }

    async updateUserStatus(id: string, isActive: boolean, actorId: string): Promise<SafeUser> {
        this.assertActorId(actorId);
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
        const revokedAt = new Date();
        const updatedUser = await this.userRepository.transaction(async (tx) => {
            const savedUser = await this.userRepository.updateStatus(id, isActive, tx);
            if (!savedUser) {
                return null;
            }
            if (!isActive) {
                await this.userRepository.setTokensRevokedAt(id, revokedAt, tx);
                if (this.refreshTokenRepository) {
                    await this.refreshTokenRepository.revokeAllTokensByUser(id, undefined, tx);
                }
                if (this.trustedDevicesRepository) {
                    await this.trustedDevicesRepository.revokeAllByUser(id, undefined, tx);
                }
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
                await this.userSessionRevocationProvider.markUserRevokedInCache(id, revokedAt);
            } else {
                await this.userSessionRevocationProvider.invalidateUserActiveCache(id);
            }
        }
        return { ...toSafeUser(updatedUser) };
    }

    async revokeUserSessions(id: string, actorId: string): Promise<void> {
        this.assertActorId(actorId);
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
            if (this.refreshTokenRepository) {
                await this.refreshTokenRepository.revokeAllTokensByUser(id, undefined, tx);
            }
            if (this.trustedDevicesRepository) {
                await this.trustedDevicesRepository.revokeAllByUser(id, undefined, tx);
            }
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
        await this.persistGlobalRevocationInCache(id, revokedAt);
    }
}
