import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { TransactionClient } from '@/database';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS, RecordAuditLogInput } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { ILoginAttemptsRepository } from '@/modules/authentication/repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '@/modules/authentication/repositories/trusted-devices.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IUserEmailConfirmationProvider } from '../providers/email-confirmation-cache.provider';
import { IUsersRepository } from '../repositories/users.repository';
import { changeUserEmailSchema, updateUserStatusSchema, usersListQuerySchema } from '../schemas/users.schemas';
import { CreateUserDTO, toSafeUser, UpdateUserDTO, User, UsersFilters, UsersFindManyResponse } from '../types/users.types';
import { UserService } from '../users.service';

class InMemoryUsersRepo implements IUsersRepository {
    public items: User[] = [];

    async checkDepartmentsExist(): Promise<boolean> {
        return true;
    }

    async getDepartmentsPermissionCodes(): Promise<string[]> {
        return [];
    }

    async findMany(page: number, limit: number, filters?: UsersFilters): Promise<UsersFindManyResponse> {
        let filtered = [...this.items];

        if (typeof filters?.isActive === 'boolean') {
            filtered = filtered.filter((u) => u.isActive === filters.isActive);
        }
        if (typeof filters?.isEmailConfirmed === 'boolean') {
            filtered = filtered.filter((u) => u.isEmailConfirmed === filters.isEmailConfirmed);
        }
        if (filters?.search) {
            const term = filters.search.toLowerCase();
            filtered = filtered.filter((u) => u.firstName.toLowerCase().includes(term) || u.lastName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term));
        }

        const start = (page - 1) * limit;
        return {
            users: filtered.slice(start, start + limit).map((u) => ({
                ...toSafeUser(u),
                departments: (u.departments ?? []).map((d) => ({ id: d.id, name: d.name })),
            })),
            total: filtered.length,
        };
    }

    async findByEmail(email: string): Promise<User | null> {
        return this.items.find((u) => u.email === email) ?? null;
    }

    async findById(id: string): Promise<User | null> {
        return this.items.find((u) => u.id === id) ?? null;
    }

    async findByIdForUpdate(id: string, _db: TransactionClient): Promise<User | null> {
        return this.findById(id);
    }

    async create(data: CreateUserDTO): Promise<User> {
        const now = new Date();
        const user: User = {
            id: data.id ?? crypto.randomUUID(),
            firstName: data.firstName,
            lastName: data.lastName,
            phone: data.phone ?? null,
            birthDate: data.birthDate ?? null,
            avatarUploadId: data.avatarUploadId ?? null,
            professionalCouncilDocumentUploadId: data.professionalCouncilDocumentUploadId ?? null,
            professionalCouncilType: data.professionalCouncilType ?? null,
            professionalCouncilState: data.professionalCouncilState ?? null,
            professionalCouncilNumber: data.professionalCouncilNumber ?? null,
            professionalRqe: data.professionalRqe ?? null,
            email: data.email,
            passwordHash: data.passwordHash,
            isEmailConfirmed: data.isEmailConfirmed ?? true,
            isSuperUser: data.isSuperUser ?? false,
            isActive: data.isActive ?? true,
            defaultDashboard: data.defaultDashboard ?? 'professional',
            totpSecret: data.totpSecret ?? null,
            isTwoFactorEnabled: data.isTwoFactorEnabled ?? false,
            tokensRevokedAt: data.tokensRevokedAt ?? null,
            createdAt: now,
            updatedAt: now,
            lastLoginAt: data.lastLoginAt ?? null,
        };
        this.items.push(user);
        return { ...user };
    }

    async update(userId: string, data: UpdateUserDTO): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        Object.assign(user, data, { updatedAt: new Date() });
        return { ...user };
    }

    async updateAvatar(userId: string, avatarUploadId: string | null): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        user.avatarUploadId = avatarUploadId;
        user.updatedAt = new Date();
        return { ...user };
    }

    async updateProfessionalCouncilDocument(userId: string, uploadId: string | null): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        user.professionalCouncilDocumentUploadId = uploadId;
        user.updatedAt = new Date();
        return { ...user };
    }

    async delete(userId: string): Promise<void> {
        this.items = this.items.filter((u) => u.id !== userId);
    }

    async isUserSuperAdmin(userId: string): Promise<boolean> {
        return this.items.find((u) => u.id === userId)?.isSuperUser ?? false;
    }

    async isUserActive(userId: string): Promise<boolean> {
        return this.items.find((u) => u.id === userId)?.isActive ?? false;
    }

    async updateStatus(userId: string, isActive: boolean): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        user.isActive = isActive;
        user.updatedAt = new Date();
        return { ...user };
    }

    async getTokensRevokedAt(userId: string): Promise<Date | null> {
        return this.items.find((u) => u.id === userId)?.tokensRevokedAt ?? null;
    }

    async setTokensRevokedAt(userId: string, now: Date): Promise<void> {
        const user = this.items.find((u) => u.id === userId);
        if (user) {
            user.tokensRevokedAt = now;
        }
    }

    async updatePassword(userId: string, newPassword: string, options?: { confirmEmail?: boolean }): Promise<User> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) throw new Error('User not found');
        user.passwordHash = newPassword;
        if (options?.confirmEmail) user.isEmailConfirmed = true;
        user.updatedAt = new Date();
        return { ...user };
    }

    async updateLastLogin(userId: string, date: Date): Promise<void> {
        const user = this.items.find((u) => u.id === userId);
        if (user) user.lastLoginAt = date;
    }

    async confirmEmail(userId: string, expectedEmail?: string): Promise<boolean> {
        const user = this.items.find((u) => u.id === userId);
        if (!user || !user.isActive || user.isEmailConfirmed) {
            return false;
        }
        if (expectedEmail && user.email !== expectedEmail) {
            return false;
        }
        user.isEmailConfirmed = true;
        user.updatedAt = new Date();
        return true;
    }

    async updateTwoFactor(userId: string, totpSecret: string | null, isTwoFactorEnabled: boolean): Promise<User> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) throw new Error('User not found');
        user.totpSecret = totpSecret;
        user.isTwoFactorEnabled = isTwoFactorEnabled;
        return { ...user };
    }

    async enableTwoFactorIfDisabled(userId: string, totpSecret: string): Promise<User | null> {
        const user = this.items.find((u) => u.id === userId && !u.isTwoFactorEnabled);
        if (!user) return null;
        user.totpSecret = totpSecret;
        user.isTwoFactorEnabled = true;
        user.updatedAt = new Date();
        return { ...user };
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return fn(undefined as unknown as TransactionClient);
    }

    async getAuthSecurityState(userId: string): Promise<{ isActive: boolean; tokensRevokedAt: Date | null; isEmailConfirmed: boolean } | null> {
        const user = this.items.find((u) => u.id === userId);
        if (!user) return null;
        return {
            isActive: user.isActive,
            tokensRevokedAt: user.tokensRevokedAt,
            isEmailConfirmed: user.isEmailConfirmed,
        };
    }
}

function makeUserInput(overrides: Partial<CreateUserDTO> = {}): CreateUserDTO {
    return {
        firstName: 'Maria',
        lastName: 'Silva',
        email: `user-${crypto.randomUUID().slice(0, 8)}@vertice.com`,
        passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
        isEmailConfirmed: true,
        isSuperUser: false,
        isActive: true,
        ...overrides,
    };
}

describe('[UNIT TEST]: Bloco 2 - Schemas de Status e Troca de E-mail', () => {
    it('updateUserStatusSchema deve exigir isActive booleano estrito', () => {
        expect(updateUserStatusSchema.safeParse({ isActive: false }).success).toBe(true);
        expect(updateUserStatusSchema.safeParse({ isActive: true }).success).toBe(true);
        expect(updateUserStatusSchema.safeParse({ isActive: 'false' }).success).toBe(false);
        expect(updateUserStatusSchema.safeParse({}).success).toBe(false);
    });

    it('changeUserEmailSchema deve validar e normalizar o e-mail', () => {
        const parsed = changeUserEmailSchema.safeParse({ email: '  Novo.Email@Vertice.COM  ' });
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(parsed.data.email).toBe('novo.email@vertice.com');
        }

        expect(changeUserEmailSchema.safeParse({ email: 'invalido' }).success).toBe(false);
        expect(changeUserEmailSchema.safeParse({}).success).toBe(false);
    });

    it('usersListQuerySchema deve converter filtro isActive ("true"/"false") para booleano', () => {
        const activeQuery = usersListQuerySchema.safeParse({ isActive: 'true' });
        expect(activeQuery.success).toBe(true);
        if (activeQuery.success) expect(activeQuery.data.isActive).toBe(true);

        const inactiveQuery = usersListQuerySchema.safeParse({ isActive: 'false' });
        expect(inactiveQuery.success).toBe(true);
        if (inactiveQuery.success) expect(inactiveQuery.data.isActive).toBe(false);

        expect(usersListQuerySchema.safeParse({ isActive: 'yes' }).success).toBe(false);
    });
});

describe('[UNIT TEST]: Bloco 2 - UserService (Suspensão, Revogação Administrativa e users:change-email)', () => {
    let usersRepository: InMemoryUsersRepo;
    let hashProvider: IHashProvider;
    let tokenProvider: ITokenProvider;
    let mailProvider: IMailProvider;
    let userPermissionsProvider: IUserPermissionsProvider;
    let userSessionRevocationProvider: IUserSessionsRevocationProvider;
    let refreshTokenRepository: IRefreshTokensRepository;
    let loginAttemptsRepository: ILoginAttemptsRepository;
    let userEmailConfirmationProvider: IUserEmailConfirmationProvider;
    let trustedDevicesRepository: ITrustedDevicesRepository;
    let auditRecords: RecordAuditLogInput[];
    let auditLogger: IAuditLogger;
    let userService: UserService;

    beforeEach(() => {
        vi.clearAllMocks();
        usersRepository = new InMemoryUsersRepo();
        auditRecords = [];

        hashProvider = {
            hash: vi.fn().mockResolvedValue('hashed-pwd'),
            compare: vi.fn().mockResolvedValue(true),
        };

        tokenProvider = {
            generate: vi.fn().mockReturnValue('access-token'),
            generatePasswordResetToken: vi.fn().mockReturnValue('reset-token'),
            generateEmailConfirmationToken: vi.fn().mockReturnValue('confirm.email.token'),
            verify: vi.fn(),
            verifyPasswordResetToken: vi.fn(),
            verifyEmailConfirmationToken: vi.fn(),
            decode: vi.fn(),
        };

        mailProvider = {
            sendMail: vi.fn().mockResolvedValue(undefined),
            notifyEnqueued: vi.fn(),
        };

        userPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue([]),
            invalidatePermissions: vi.fn().mockResolvedValue(undefined),
            invalidatePermissionsForUsers: vi.fn().mockResolvedValue(undefined),
            getAffectedUserIdsByDepartment: vi.fn().mockResolvedValue([]),
            getAffectedUserIdsByPermission: vi.fn().mockResolvedValue([]),
            invalidatePermissionsByDepartment: vi.fn().mockResolvedValue(undefined),
            invalidatePermissionsByPermission: vi.fn().mockResolvedValue(undefined),
        };

        userSessionRevocationProvider = {
            getRevokedAt: vi.fn().mockResolvedValue(null),
            revokeAllTokens: vi.fn().mockResolvedValue(undefined),
            invalidateRevokedAtCache: vi.fn().mockResolvedValue(undefined),
            markTokensRevokedInCache: vi.fn().mockResolvedValue(undefined),
            markUserRevokedInCache: vi.fn().mockResolvedValue(undefined),
            revokeSession: vi.fn().mockResolvedValue(undefined),
            isSessionRevoked: vi.fn().mockResolvedValue(false),
            isUserActive: vi.fn().mockResolvedValue(true),
            markUserActiveInCache: vi.fn().mockResolvedValue(undefined),
            getSessionValidationState: vi.fn().mockResolvedValue({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            }),
        };

        refreshTokenRepository = {
            create: vi.fn(),
            findById: vi.fn(),
            findByTokenHash: vi.fn(),
            findActiveByUserId: vi.fn(),
            revokeToken: vi.fn(),
            revokeAllTokensByUser: vi.fn().mockResolvedValue(undefined),
            deleteExpiredOrOldRevoked: vi.fn(),
            transaction: vi.fn(),
            findByTokenHashForUpdate: vi.fn(),
            revokeOldestActiveSessionsBeyondLimit: vi.fn().mockResolvedValue([]),
        };

        loginAttemptsRepository = {
            generateAttempt: vi.fn(),
            findByUserId: vi.fn(),
            anonymizeByUser: vi.fn().mockResolvedValue(undefined),
            deleteOlderThan: vi.fn(),
        };

        userEmailConfirmationProvider = {
            getStatus: vi.fn().mockResolvedValue('confirmed'),
            invalidate: vi.fn().mockResolvedValue(undefined),
        };

        trustedDevicesRepository = {
            create: vi.fn(),
            findValidByTokenHash: vi.fn(),
            touchLastUsed: vi.fn(),
            findActiveByUserId: vi.fn(),
            revokeById: vi.fn(),
            revokeAllByUser: vi.fn().mockResolvedValue(undefined),
            deleteExpiredOrOldRevoked: vi.fn(),
            revokeOldestActiveDevicesBeyondLimit: vi.fn().mockResolvedValue(0),
        };

        auditLogger = {
            record: vi.fn(async (input) => {
                auditRecords.push(input);
            }),
            recordBestEffort: vi.fn(async (input) => {
                auditRecords.push(input);
            }),
        };

        userService = new UserService({
            userRepository: usersRepository,
            hashProvider,
            tokenProvider,
            mailProvider,
            userPermissionsProvider,
            userSessionRevocationProvider,
            refreshTokenRepository,
            loginAttemptsRepository,
            userEmailConfirmationProvider,
            auditLogger,
            trustedDevicesRepository,
        });
    });

    it('SEGURANÇA (fail-closed): deve lançar 401 se actorId vier vazio em updateUserStatus e revokeUserSessions', async () => {
        const target = await usersRepository.create(makeUserInput());

        await expect(userService.updateUserStatus(target.id, false, '')).rejects.toMatchObject({
            statusCode: 401,
            message: 'Usuário não autenticado.',
        });
        await expect(userService.revokeUserSessions(target.id, '   ')).rejects.toMatchObject({
            statusCode: 401,
            message: 'Usuário não autenticado.',
        });
    });

    it('SEGURANÇA (users:change-email): bloqueia operador com apenas users:update de trocar e-mail, mas permite editar nome e permite troca com users:change-email', async () => {
        const actor = await usersRepository.create(makeUserInput({ isSuperUser: false }));
        const target = await usersRepository.create(makeUserInput({ isSuperUser: false, email: 'alvo@vertice.com' }));

        vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
            if (userId === actor.id) return ['users:update', 'users:show'];
            return ['users:show'];
        });

        // Edição cadastral comum continua permitida
        const renamed = await userService.updateUser(target.id, { firstName: 'Carlos' }, actor.id);
        expect(renamed.firstName).toBe('Carlos');

        // Troca de e-mail bloqueada sem users:change-email
        await expect(userService.updateUser(target.id, { email: 'novo@vertice.com' }, actor.id)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você precisa da permissão users:change-email para alterar o e-mail de um usuário.',
        });
        expect(refreshTokenRepository.revokeAllTokensByUser).not.toHaveBeenCalled();
        expect(trustedDevicesRepository.revokeAllByUser).not.toHaveBeenCalled();

        // Concedendo users:change-email -> troca de e-mail revoga sessões + trusted devices + envia e-mails + grava revogação ativa no Redis + audita
        vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
            if (userId === actor.id) return ['users:update', 'users:show', 'users:change-email'];
            return ['users:show'];
        });

        const updated = await userService.updateUser(target.id, { email: 'novo@vertice.com' }, actor.id);
        expect(updated.email).toBe('novo@vertice.com');
        expect(updated.isEmailConfirmed).toBe(false);
        expect(refreshTokenRepository.revokeAllTokensByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(trustedDevicesRepository.revokeAllByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(mailProvider.sendMail).toHaveBeenCalledTimes(2);
        expect(mailProvider.notifyEnqueued).toHaveBeenCalledTimes(1);
        expect(userEmailConfirmationProvider.invalidate).toHaveBeenCalledWith(target.id);
        expect(userSessionRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith(target.id, expect.any(Date));
        expect(userSessionRevocationProvider.invalidateRevokedAtCache).not.toHaveBeenCalled();
        expect(auditRecords.some((r) => r.action === AUDIT_ACTIONS.USER_EMAIL_CHANGED && r.subjectId === target.id)).toBe(true);
    });

    it('updateUserStatus: deve suspender usuário, revogar tokens/trusted devices, marcar bloqueio imediato no cache, auditar e permitir reativação', async () => {
        const admin = await usersRepository.create(makeUserInput({ isSuperUser: true }));
        const target = await usersRepository.create(makeUserInput({ isSuperUser: false, isActive: true }));
        vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['*']);

        const suspended = await userService.updateUserStatus(target.id, false, admin.id);
        expect(suspended.isActive).toBe(false);
        expect(await usersRepository.getTokensRevokedAt(target.id)).not.toBeNull();
        expect(refreshTokenRepository.revokeAllTokensByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(trustedDevicesRepository.revokeAllByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(userSessionRevocationProvider.markUserRevokedInCache).toHaveBeenCalledWith(target.id, expect.any(Date));
        expect(auditRecords.some((r) => r.action === AUDIT_ACTIONS.USER_SUSPENDED && r.subjectId === target.id)).toBe(true);

        // Idempotência: suspender novamente não dispara nova escrita/auditoria
        const countBefore = auditRecords.length;
        const alreadySuspended = await userService.updateUserStatus(target.id, false, admin.id);
        expect(alreadySuspended.isActive).toBe(false);
        expect(auditRecords.length).toBe(countBefore);

        // Reativar conta
        const reactivated = await userService.updateUserStatus(target.id, true, admin.id);
        expect(reactivated.isActive).toBe(true);
        expect(userSessionRevocationProvider.markUserActiveInCache).toHaveBeenCalledTimes(1);
        expect(userSessionRevocationProvider.markUserActiveInCache).toHaveBeenCalledWith(target.id, expect.any(Date));
        expect(auditRecords.some((r) => r.action === AUDIT_ACTIONS.USER_REACTIVATED && r.subjectId === target.id)).toBe(true);
    });

    it('updateUserStatus & revokeUserSessions: deve bloquear auto-ação, usuário inexistente e alvos mais privilegiados ou Super Admin', async () => {
        const operator = await usersRepository.create(makeUserInput({ isSuperUser: false }));
        const manager = await usersRepository.create(makeUserInput({ isSuperUser: false }));
        const superAdmin = await usersRepository.create(makeUserInput({ isSuperUser: true }));

        vi.mocked(userPermissionsProvider.getPermissions).mockImplementation(async (userId) => {
            if (userId === operator.id) return ['users:update'];
            if (userId === manager.id) return ['users:update', 'finance:approve'];
            if (userId === superAdmin.id) return ['*'];
            return [];
        });

        await expect(userService.updateUserStatus(operator.id, false, operator.id)).rejects.toMatchObject({ statusCode: 400 });
        await expect(userService.revokeUserSessions(operator.id, operator.id)).rejects.toMatchObject({ statusCode: 400 });

        await expect(userService.updateUserStatus(crypto.randomUUID(), false, operator.id)).rejects.toMatchObject({ statusCode: 404 });
        await expect(userService.revokeUserSessions(crypto.randomUUID(), operator.id)).rejects.toMatchObject({ statusCode: 404 });

        await expect(userService.updateUserStatus(manager.id, false, operator.id)).rejects.toMatchObject({ statusCode: 403 });
        await expect(userService.revokeUserSessions(manager.id, operator.id)).rejects.toMatchObject({ statusCode: 403 });

        await expect(userService.updateUserStatus(superAdmin.id, false, operator.id)).rejects.toMatchObject({ statusCode: 403 });
        await expect(userService.revokeUserSessions(superAdmin.id, operator.id)).rejects.toMatchObject({ statusCode: 403 });
    });

    it('revokeUserSessions: deve derrubar sessões e dispositivos confiáveis do alvo, gravar revogação ativa no cache e registrar auditoria', async () => {
        const admin = await usersRepository.create(makeUserInput({ isSuperUser: true }));
        const target = await usersRepository.create(makeUserInput({ isSuperUser: false }));
        vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['*']);

        await userService.revokeUserSessions(target.id, admin.id);

        expect(await usersRepository.getTokensRevokedAt(target.id)).not.toBeNull();
        expect(refreshTokenRepository.revokeAllTokensByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(trustedDevicesRepository.revokeAllByUser).toHaveBeenCalledWith(target.id, undefined, undefined);
        expect(userSessionRevocationProvider.markTokensRevokedInCache).toHaveBeenCalledWith(target.id, expect.any(Date));
        expect(userSessionRevocationProvider.invalidateRevokedAtCache).not.toHaveBeenCalled();
        expect(auditRecords.some((r) => r.action === AUDIT_ACTIONS.USER_SESSIONS_REVOKED_BY_ADMIN && r.actorId === admin.id && r.subjectId === target.id)).toBe(true);
    });

    it('list: deve filtrar usuários por isActive corretamente', async () => {
        await usersRepository.create(makeUserInput({ firstName: 'Ativo', isActive: true }));
        await usersRepository.create(makeUserInput({ firstName: 'Suspenso', isActive: false }));

        const onlyActive = await userService.list(1, 20, { isActive: true });
        const onlyInactive = await userService.list(1, 20, { isActive: false });

        expect(onlyActive.users).toHaveLength(1);
        expect(onlyActive.users[0].firstName).toBe('Ativo');
        expect(onlyInactive.users).toHaveLength(1);
        expect(onlyInactive.users[0].firstName).toBe('Suspenso');
    });
});
