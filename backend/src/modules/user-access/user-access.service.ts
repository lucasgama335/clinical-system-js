import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS, AuditAction } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Permission } from '@/modules/permissions/types/permissions.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '../users/repositories/users.repository';
import { SafeUserWith, toSafeUser, User } from '../users/types/users.types';
import { assertActorCoversTargetUserPermissions } from './helpers/assert-actor-covers-target';
import { IUserDeniedPermissionsRepository } from './repositories/user-denied-permissions.repository';
import { IUserPermissionsRepository } from './repositories/user-permissions.repository';
import { UserAccessOverview } from './types/user-access.types';

function computeSymmetricDiff(currentIds: string[], incomingIds: string[]): string[] {
    const currentSet = new Set(currentIds);
    const incomingSet = new Set(incomingIds);

    return [...incomingIds.filter((id) => !currentSet.has(id)), ...currentIds.filter((id) => !incomingSet.has(id))];
}

function computeEffectivePermissions(directPermissions: Permission[], departmentPermissions: Permission[], deniedPermissions: Permission[]): Permission[] {
    const deniedIds = new Set(deniedPermissions.map((permission) => permission.id));
    const effectiveById = new Map<string, Permission>();

    for (const permission of directPermissions) {
        if (!deniedIds.has(permission.id)) {
            effectiveById.set(permission.id, permission);
        }
    }

    for (const permission of departmentPermissions) {
        if (!deniedIds.has(permission.id) && !effectiveById.has(permission.id)) {
            effectiveById.set(permission.id, permission);
        }
    }

    return [...effectiveById.values()];
}

export class UserAccessService {
    constructor(
        private readonly usersRepository: IUsersRepository,
        private readonly userPermissionsRepository: IUserPermissionsRepository,
        private readonly userDeniedPermissionsRepository: IUserDeniedPermissionsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly userDepartmentsRepository?: IUserDepartmentsRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private async assertCanManageTarget(targetUser: User, actorId: string): Promise<void> {
        assertActorId(actorId);

        const isActorSuperAdmin = await this.usersRepository.isUserSuperAdmin(actorId);

        if (actorId === targetUser.id && !isActorSuperAdmin) {
            throw new AppError('Você não pode alterar suas próprias permissões ou departamentos.', 403);
        }

        if (targetUser.isSuperUser && !isActorSuperAdmin) {
            throw new AppError('Acesso negado. Apenas Super Admins podem gerenciar acessos de um Super Admin.', 403);
        }

        if (isActorSuperAdmin || actorId === targetUser.id) {
            return;
        }

        await assertActorCoversTargetUserPermissions(actorId, targetUser.id, this.userPermissionsProvider, this.usersRepository);
    }

    private assertTargetAcceptsPermissionOverrides(targetUser: User): void {
        if (targetUser.isSuperUser) {
            throw new AppError('Não é permitido gerenciar permissões individuais ou bloqueios para um Super Administrador, pois ele já possui acesso irrestrito.', 400);
        }
    }

    private requireUserDepartmentsRepository(): IUserDepartmentsRepository {
        if (!this.userDepartmentsRepository) {
            throw new AppError('Repositório de departamentos de usuário não configurado.', 500);
        }
        return this.userDepartmentsRepository;
    }

    private async loadManageableUser(
        id: string,
        actorId: string,
        options: { requirePermissionOverrides?: boolean; requireDepartmentsRepo?: boolean } = {},
    ): Promise<User> {
        assertActorId(actorId);

        if (options.requireDepartmentsRepo) {
            this.requireUserDepartmentsRepository();
        }

        const user = await this.usersRepository.findById(id);
        if (!user) {
            throw new AppError('Usuário não encontrado na base de dados', 404);
        }

        await this.assertCanManageTarget(user, actorId);
        if (options.requirePermissionOverrides) {
            this.assertTargetAcceptsPermissionOverrides(user);
        }

        return user;
    }

    private async assertActorHasPermissions(permissionIds: string[], actorId: string): Promise<void> {
        assertActorId(actorId);

        const uniqueIds = [...new Set(permissionIds)];
        if (uniqueIds.length === 0) {
            return;
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return;
        }

        const requestedCodes = await this.userPermissionsRepository.getPermissionCodesByIds(uniqueIds);
        const hasAllPermissions = requestedCodes.every((code) => actorPermissions.includes(code));
        if (!hasAllPermissions) {
            throw new AppError('Você não pode conceder ou gerenciar permissões que você não possui.', 403);
        }
    }

    private async assertActorHasDepartmentPermissions(departmentIds: string[], actorId: string): Promise<void> {
        assertActorId(actorId);

        const uniqueIds = [...new Set(departmentIds)];
        if (uniqueIds.length === 0) {
            return;
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return;
        }

        const deptPermissionCodes = await this.usersRepository.getDepartmentsPermissionCodes(uniqueIds);
        const hasAllPermissions = deptPermissionCodes.every((code) => actorPermissions.includes(code));
        if (!hasAllPermissions) {
            throw new AppError('Você não pode vincular ou gerenciar departamentos que concedam permissões que você não possui.', 403);
        }
    }

    private async executeSinglePermissionMutation(params: {
        userId: string;
        permissionId: string;
        actorId: string;
        checkExists?: () => Promise<boolean>;
        auditAction: AuditAction;
        applyInTx: (tx: TransactionClient) => Promise<boolean>;
    }): Promise<SafeUserWith<'permissions'>> {
        const user = await this.loadManageableUser(params.userId, params.actorId, { requirePermissionOverrides: true });

        if (params.checkExists) {
            const exists = await params.checkExists();
            if (!exists) {
                throw new AppError('Permissão informada é inválida ou não existe.', 400);
            }
        }

        await this.assertActorHasPermissions([params.permissionId], params.actorId);

        const changed = await this.usersRepository.transaction(async (tx) => {
            const wasMutated = await params.applyInTx(tx);
            if (wasMutated) {
                await this.auditLogger.record(
                    {
                        actorId: params.actorId,
                        action: params.auditAction,
                        entityType: 'user',
                        entityId: params.userId,
                        subjectId: params.userId,
                        metadata: { permissionId: params.permissionId },
                    },
                    tx,
                );
            }
            return wasMutated;
        });

        if (changed) {
            await this.userPermissionsProvider.invalidatePermissions(params.userId);
        }

        const userPermissions = await this.userPermissionsRepository.getPermissionsByUserId(params.userId);
        return { ...toSafeUser(user), permissions: userPermissions };
    }

    private async executeSingleDepartmentMutation(params: {
        userId: string;
        departmentId: string;
        actorId: string;
        verifyExists: boolean;
        auditAction: AuditAction;
        applyInTx: (repo: IUserDepartmentsRepository, tx: TransactionClient) => Promise<boolean>;
    }): Promise<SafeUserWith<'departments' | 'permissions'>> {
        const user = await this.loadManageableUser(params.userId, params.actorId, { requireDepartmentsRepo: true });

        if (params.verifyExists) {
            const exists = await this.usersRepository.checkDepartmentsExist([params.departmentId]);
            if (!exists) {
                throw new AppError('Departamento informado é inválido ou não existe.', 400);
            }
        }

        await this.assertActorHasDepartmentPermissions([params.departmentId], params.actorId);

        const userDepartmentsRepo = this.requireUserDepartmentsRepository();
        const changed = await this.usersRepository.transaction(async (tx) => {
            const wasMutated = await params.applyInTx(userDepartmentsRepo, tx);
            if (wasMutated) {
                await this.auditLogger.record(
                    {
                        actorId: params.actorId,
                        action: params.auditAction,
                        entityType: 'user',
                        entityId: params.userId,
                        subjectId: params.userId,
                        metadata: { departmentId: params.departmentId },
                    },
                    tx,
                );
            }
            return wasMutated;
        });

        if (changed) {
            await this.userPermissionsProvider.invalidatePermissions(params.userId);
        }

        const [departments, permissions] = await Promise.all([
            userDepartmentsRepo.getDepartmentsByUserId(params.userId),
            this.userPermissionsRepository.getPermissionsByUserId(params.userId),
        ]);

        return { ...toSafeUser(user), departments, permissions };
    }

    async getUserAccess(id: string): Promise<UserAccessOverview> {
        const user = await this.usersRepository.findById(id);
        if (!user) {
            throw new AppError('Usuário não encontrado na base de dados', 404);
        }

        // Super Admin possui acesso irrestrito (*): dispensa consultas de exceções individuais/negadas
        if (user.isSuperUser) {
            const [departments, effectivePermissions] = await Promise.all([
                this.userDepartmentsRepository ? this.userDepartmentsRepository.getDepartmentsByUserId(id) : Promise.resolve([]),
                this.userPermissionsRepository.getPermissionsByUserId(id),
            ]);

            return {
                user: toSafeUser(user),
                isSuperUser: true,
                departments,
                directPermissions: [],
                departmentPermissions: [],
                deniedPermissions: [],
                effectivePermissions,
            };
        }

        // Para usuários comuns, calcula effectivePermissions em memória a partir das 3 listas já buscadas
        const [departments, directPermissions, departmentPermissions, deniedPermissions] = await Promise.all([
            this.userDepartmentsRepository ? this.userDepartmentsRepository.getDepartmentsByUserId(id) : Promise.resolve([]),
            this.userPermissionsRepository.getDirectPermissionsByUserId(id),
            this.userPermissionsRepository.getDepartmentPermissionsByUserId(id),
            this.userDeniedPermissionsRepository.getRawDeniedPermissions(id),
        ]);

        const effectivePermissions = computeEffectivePermissions(directPermissions, departmentPermissions, deniedPermissions);

        return {
            user: toSafeUser(user),
            isSuperUser: false,
            departments,
            directPermissions,
            departmentPermissions,
            deniedPermissions,
            effectivePermissions,
        };
    }

    async setUserPermissions(id: string, permissions: string[], grantedById: string): Promise<SafeUserWith<'permissions'>> {
        await this.loadManageableUser(id, grantedById, { requirePermissionOverrides: true });

        const uniqueIncoming = [...new Set(permissions)];
        if (uniqueIncoming.length > 0) {
            const permissionsExist = await this.userPermissionsRepository.checkPermissionsExist(uniqueIncoming);
            if (!permissionsExist) {
                throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
            }
        }

        const currentDirect = await this.userPermissionsRepository.getDirectPermissionsByUserId(id);
        const changedIds = computeSymmetricDiff(
            currentDirect.map((p) => p.id),
            uniqueIncoming,
        );
        await this.assertActorHasPermissions(changedIds, grantedById);

        const userWithPermissions = await this.usersRepository.transaction(async (tx) => {
            const saved = await this.userPermissionsRepository.setPermissions(id, uniqueIncoming, grantedById, tx);
            if (!saved) {
                throw new AppError('Usuário não encontrado na base de dados', 404);
            }

            if (changedIds.length > 0) {
                await this.auditLogger.record(
                    {
                        actorId: grantedById,
                        action: AUDIT_ACTIONS.USER_ACCESS_PERMISSIONS_SET,
                        entityType: 'user',
                        entityId: id,
                        subjectId: id,
                        metadata: {
                            permissionIds: uniqueIncoming,
                            changedPermissionIds: changedIds,
                        },
                    },
                    tx,
                );
            }

            return saved;
        });

        await this.userPermissionsProvider.invalidatePermissions(id);
        return toSafeUser(userWithPermissions);
    }

    addUserPermission(id: string, permissionId: string, grantedById: string): Promise<SafeUserWith<'permissions'>> {
        return this.executeSinglePermissionMutation({
            userId: id,
            permissionId,
            actorId: grantedById,
            checkExists: () => this.userPermissionsRepository.checkPermissionsExist([permissionId]),
            auditAction: AUDIT_ACTIONS.USER_ACCESS_PERMISSION_ADDED,
            applyInTx: (tx) => this.userPermissionsRepository.addPermission(id, permissionId, grantedById, tx),
        });
    }

    removeUserPermission(id: string, permissionId: string, actorId: string): Promise<SafeUserWith<'permissions'>> {
        return this.executeSinglePermissionMutation({
            userId: id,
            permissionId,
            actorId,
            auditAction: AUDIT_ACTIONS.USER_ACCESS_PERMISSION_REMOVED,
            applyInTx: (tx) => this.userPermissionsRepository.removePermission(id, permissionId, tx),
        });
    }

    async setUserDeniedPermissions(id: string, permissions: string[], deniedById: string): Promise<SafeUserWith<'permissions'>> {
        const user = await this.loadManageableUser(id, deniedById, { requirePermissionOverrides: true });

        const uniqueIncoming = [...new Set(permissions)];
        if (uniqueIncoming.length > 0) {
            const permissionsExist = await this.userDeniedPermissionsRepository.checkPermissionsExist(uniqueIncoming);
            if (!permissionsExist) {
                throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
            }
        }

        const currentDenied = await this.userDeniedPermissionsRepository.getRawDeniedPermissions(id);
        const changedIds = computeSymmetricDiff(
            currentDenied.map((p) => p.id),
            uniqueIncoming,
        );
        await this.assertActorHasPermissions(changedIds, deniedById);

        await this.usersRepository.transaction(async (tx) => {
            await this.userDeniedPermissionsRepository.setDeniedPermissions(id, uniqueIncoming, deniedById, tx);

            if (changedIds.length > 0) {
                await this.auditLogger.record(
                    {
                        actorId: deniedById,
                        action: AUDIT_ACTIONS.USER_ACCESS_DENIED_PERMISSIONS_SET,
                        entityType: 'user',
                        entityId: id,
                        subjectId: id,
                        metadata: {
                            permissionIds: uniqueIncoming,
                            changedPermissionIds: changedIds,
                        },
                    },
                    tx,
                );
            }
        });

        await this.userPermissionsProvider.invalidatePermissions(id);
        const userPermissions = await this.userPermissionsRepository.getPermissionsByUserId(id);
        return { ...toSafeUser(user), permissions: userPermissions };
    }

    addUserDeniedPermission(id: string, permissionId: string, deniedById: string): Promise<SafeUserWith<'permissions'>> {
        return this.executeSinglePermissionMutation({
            userId: id,
            permissionId,
            actorId: deniedById,
            checkExists: () => this.userDeniedPermissionsRepository.checkPermissionsExist([permissionId]),
            auditAction: AUDIT_ACTIONS.USER_ACCESS_DENIED_PERMISSION_ADDED,
            applyInTx: (tx) => this.userDeniedPermissionsRepository.addDeniedPermission(id, permissionId, deniedById, tx),
        });
    }

    removeUserDeniedPermission(id: string, permissionId: string, actorId: string): Promise<SafeUserWith<'permissions'>> {
        return this.executeSinglePermissionMutation({
            userId: id,
            permissionId,
            actorId,
            auditAction: AUDIT_ACTIONS.USER_ACCESS_DENIED_PERMISSION_REMOVED,
            applyInTx: (tx) => this.userDeniedPermissionsRepository.removeBlockedPermission(id, permissionId, tx),
        });
    }

    async setUserDepartments(id: string, departmentIds: string[], grantedById: string): Promise<SafeUserWith<'departments' | 'permissions'>> {
        const user = await this.loadManageableUser(id, grantedById, { requireDepartmentsRepo: true });

        const uniqueIncoming = [...new Set(departmentIds)];
        if (uniqueIncoming.length > 0) {
            const departmentsExist = await this.usersRepository.checkDepartmentsExist(uniqueIncoming);
            if (!departmentsExist) {
                throw new AppError('Um ou mais IDs de departamentos informados são inválidos ou não existem.', 400);
            }
        }

        const userDepartmentsRepo = this.requireUserDepartmentsRepository();
        const currentDepartmentIds = await userDepartmentsRepo.getDepartmentsIdsByUserId(id);
        const changedDepartmentIds = computeSymmetricDiff(currentDepartmentIds, uniqueIncoming);
        await this.assertActorHasDepartmentPermissions(changedDepartmentIds, grantedById);

        await this.usersRepository.transaction(async (tx) => {
            await userDepartmentsRepo.setDepartments(id, uniqueIncoming, grantedById, tx);

            if (changedDepartmentIds.length > 0) {
                await this.auditLogger.record(
                    {
                        actorId: grantedById,
                        action: AUDIT_ACTIONS.USER_ACCESS_DEPARTMENTS_SET,
                        entityType: 'user',
                        entityId: id,
                        subjectId: id,
                        metadata: {
                            departmentIds: uniqueIncoming,
                            changedDepartmentIds,
                        },
                    },
                    tx,
                );
            }
        });

        await this.userPermissionsProvider.invalidatePermissions(id);

        const [departments, permissions] = await Promise.all([userDepartmentsRepo.getDepartmentsByUserId(id), this.userPermissionsRepository.getPermissionsByUserId(id)]);

        return { ...toSafeUser(user), departments, permissions };
    }

    addUserDepartment(id: string, departmentId: string, grantedById: string): Promise<SafeUserWith<'departments' | 'permissions'>> {
        return this.executeSingleDepartmentMutation({
            userId: id,
            departmentId,
            actorId: grantedById,
            verifyExists: true,
            auditAction: AUDIT_ACTIONS.USER_ACCESS_DEPARTMENT_ADDED,
            applyInTx: (repo, tx) => repo.setDepartment(id, departmentId, grantedById, tx),
        });
    }

    removeUserDepartment(id: string, departmentId: string, actorId: string): Promise<SafeUserWith<'departments' | 'permissions'>> {
        return this.executeSingleDepartmentMutation({
            userId: id,
            departmentId,
            actorId,
            verifyExists: false,
            auditAction: AUDIT_ACTIONS.USER_ACCESS_DEPARTMENT_REMOVED,
            applyInTx: (repo, tx) => repo.removeDepartment(id, departmentId, tx),
        });
    }
}
