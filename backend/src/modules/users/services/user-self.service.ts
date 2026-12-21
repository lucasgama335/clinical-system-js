import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '../repositories/users.repository';
import { SafeUser, toSafeUser, UpdateOwnProfileDTO } from '../types/users.types';

export interface UserSelfServiceDeps {
    userRepository: IUsersRepository;
    userPermissionsProvider: IUserPermissionsProvider;
    userDepartmentsRepository?: Pick<IUserDepartmentsRepository, 'getDepartmentsByUserId'>;
    auditLogger: IAuditLogger;
}

export class UserSelfService {
    constructor(private readonly deps: UserSelfServiceDeps) {}

    async getOwnPermissions(userId: string): Promise<{ isSuperUser: boolean; permissions: string[] }> {
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const permissions = await this.deps.userPermissionsProvider.getPermissions(userId);
        return {
            isSuperUser: user.isSuperUser,
            permissions: [...permissions].sort(),
        };
    }

    async getOwnDepartments(userId: string): Promise<{ departments: Department[] }> {
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (!this.deps.userDepartmentsRepository) {
            return { departments: [] };
        }
        const departments = await this.deps.userDepartmentsRepository.getDepartmentsByUserId(userId);
        departments.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        return { departments };
    }

    async getProfile(userId: string): Promise<SafeUser> {
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        const safeUser = toSafeUser(user);
        return { ...safeUser };
    }

    async updateOwnProfile(userId: string, data: UpdateOwnProfileDTO): Promise<SafeUser> {
        if (Object.keys(data).length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('Usuário não encontrado.', 404);
        }
        if (data.defaultDashboard === 'administrative' && !user.isSuperUser) {
            const permissions = await this.deps.userPermissionsProvider.getPermissions(userId);
            if (!permissions.includes(PERMISSIONS.DASHBOARD_ADMIN)) {
                throw new AppError('Você não tem permissão para usar a dashboard administrativa como dashboard inicial.', 403, 'DASHBOARD_ADMIN_REQUIRED');
            }
        }
        const changedFields = Object.entries(data)
            .filter(([key, value]) => value !== undefined && user[key as keyof typeof user] !== value)
            .map(([key]) => key);
        if (changedFields.length === 0) {
            return { ...toSafeUser(user) };
        }
        const updatedUser = await this.deps.userRepository.update(userId, data);
        if (!updatedUser) {
            throw new AppError('Ocorreu algum problema durante a atualização do usuário.', 500);
        }
        await this.deps.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.USER_PROFILE_UPDATED,
            entityType: 'user',
            entityId: userId,
            subjectId: userId,
            metadata: { changedFields },
        });
        return { ...toSafeUser(updatedUser) };
    }
}
