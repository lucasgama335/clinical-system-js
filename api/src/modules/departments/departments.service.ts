import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IDepartmentsRepository } from './repositories/departments.repository';
import { CreateDepartmentDTO, DepartmentsFilters, DepartmentWithPermissions, UpdateDepartmentDTO } from './types/departments.types';

export class DepartmentsService {
    constructor(
        private readonly departmentsRepository: IDepartmentsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private assertActorId(actorId: string): void {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }
    }

    async list<T extends boolean>(page: number, limit: number, withPermissions?: T, filters?: DepartmentsFilters) {
        const { departments, total } = await this.departmentsRepository.findMany(page, limit, withPermissions, filters);

        const totalPages = Math.ceil(total / limit) || 1;

        return {
            departments,
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    }

    async show(id: string): Promise<DepartmentWithPermissions> {
        const department = await this.departmentsRepository.findById(id, true);
        if (!department) {
            throw new AppError('Departamento não encontrado em nossa base de dados.', 404);
        }

        return department;
    }

    private async assertActorHasPermissions(permissionIds: string[], actorId: string): Promise<void> {
        this.assertActorId(actorId);

        if (permissionIds.length === 0) {
            return;
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes('*')) {
            return;
        }

        const requestedCodes = await this.departmentsRepository.getPermissionCodesByIds(permissionIds);
        const hasAllPermissions = requestedCodes.every((code) => actorPermissions.includes(code));
        if (!hasAllPermissions) {
            throw new AppError('Você não pode conceder ou gerenciar permissões que você não possui.', 403);
        }
    }

    async create(data: CreateDepartmentDTO, actorId: string): Promise<DepartmentWithPermissions> {
        this.assertActorId(actorId);

        const department = await this.departmentsRepository.findByName(data.name);
        if (department) {
            throw new AppError('Já existe um departamento vinculado a esse nome.', 409);
        }

        const uniquePermissions = data.permissions ? [...new Set(data.permissions)] : [];

        if (uniquePermissions.length > 0) {
            const permissionsExist = await this.departmentsRepository.checkPermissionsExist(uniquePermissions);
            if (!permissionsExist) {
                throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
            }

            await this.assertActorHasPermissions(uniquePermissions, actorId);
        }

        const createPayload: CreateDepartmentDTO = {
            ...data,
            createdById: actorId,
            ...(data.permissions !== undefined ? { permissions: uniquePermissions } : {}),
        };

        const createdDepartment = await this.departmentsRepository.transaction(async (tx) => {
            const created = await this.departmentsRepository.create(createPayload, tx);
            if (!created) {
                throw new AppError('Ocorreu algum problema durante a criação do departamento.', 500);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.DEPARTMENT_CREATED,
                    entityType: 'department',
                    entityId: created.id,
                    metadata: {
                        permissionIds: uniquePermissions,
                    },
                },
                tx,
            );

            return created;
        });

        return createdDepartment;
    }

    async update(id: string, data: UpdateDepartmentDTO, actorId: string): Promise<DepartmentWithPermissions> {
        this.assertActorId(actorId);

        const hasUpdatableFields = Object.keys(data).some((key) => key !== 'updatedById' && key !== 'createdById');
        if (!hasUpdatableFields) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }

        const department = await this.departmentsRepository.findById(id, true);
        if (!department) {
            throw new AppError('Departamento não encontrado em nossa base de dados.', 404);
        }

        const changedBasicFields = Object.entries(data)
            .filter(([key, value]) => {
                if (key === 'permissions' || key === 'updatedById' || key === 'createdById') return false;
                return department[key as keyof typeof department] !== value;
            })
            .map(([key]) => key);
        const hasBasicDataChanges = changedBasicFields.length > 0;

        let hasPermissionChanges = false;
        let changedPermissionIds: string[] = [];
        let uniqueIncomingIds: string[] | undefined;

        if (data.permissions !== undefined) {
            uniqueIncomingIds = [...new Set(data.permissions)];

            if (uniqueIncomingIds.length > 0) {
                const permissionsExist = await this.departmentsRepository.checkPermissionsExist(uniqueIncomingIds);
                if (!permissionsExist) {
                    throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
                }
            }

            const currentPermissionIds = department.permissions?.map((p) => p.id) || [];
            const currentSet = new Set(currentPermissionIds);
            const incomingSet = new Set(uniqueIncomingIds);

            changedPermissionIds = [...uniqueIncomingIds.filter((permId) => !currentSet.has(permId)), ...currentPermissionIds.filter((permId) => !incomingSet.has(permId))];

            hasPermissionChanges = changedPermissionIds.length > 0;

            if (hasPermissionChanges) {
                await this.assertActorHasPermissions(changedPermissionIds, actorId);
            }
        }

        if (!hasBasicDataChanges && !hasPermissionChanges) {
            return department;
        }

        if (data.name && data.name !== department.name) {
            const nameExists = await this.departmentsRepository.findByName(data.name);
            if (nameExists && nameExists.id !== id) {
                throw new AppError('Já existe outro departamento vinculado a esse nome.', 409);
            }
        }

        const updatePayload: UpdateDepartmentDTO = {
            ...data,
            ...(uniqueIncomingIds !== undefined ? { permissions: uniqueIncomingIds } : {}),
            updatedById: actorId,
        };

        const updatedDepartment = await this.departmentsRepository.transaction(async (tx) => {
            const updated = await this.departmentsRepository.update(id, updatePayload, tx);
            if (!updated) {
                throw new AppError('Ocorreu algum problema durante a atualização do departamento.', 500);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.DEPARTMENT_UPDATED,
                    entityType: 'department',
                    entityId: id,
                    metadata: {
                        changedFields: changedBasicFields,
                        hasBasicDataChanges,
                        hasPermissionChanges,
                        ...(hasPermissionChanges ? { changedPermissionIds } : {}),
                    },
                },
                tx,
            );

            return updated;
        });

        if (hasPermissionChanges) {
            await this.userPermissionsProvider.invalidatePermissionsByDepartment(id);
        }

        return updatedDepartment;
    }

    async delete(id: string, actorId: string): Promise<void> {
        this.assertActorId(actorId);

        const department = await this.departmentsRepository.findById(id, true);
        if (!department) {
            throw new AppError('Departamento não encontrado em nossa base de dados.', 404);
        }

        const permissionIds = department.permissions?.map((p) => p.id) ?? [];
        if (permissionIds.length > 0) {
            await this.assertActorHasPermissions(permissionIds, actorId);
        }

        const affectedUserIds = await this.userPermissionsProvider.getAffectedUserIdsByDepartment(id);

        await this.departmentsRepository.transaction(async (tx) => {
            await this.departmentsRepository.delete(id, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.DEPARTMENT_DELETED,
                    entityType: 'department',
                    entityId: id,
                    metadata: {
                        affectedUsersCount: affectedUserIds.length,
                    },
                },
                tx,
            );
        });

        await this.userPermissionsProvider.invalidatePermissionsForUsers(affectedUserIds);
    }
}