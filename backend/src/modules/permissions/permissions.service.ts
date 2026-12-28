import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IPermissionsRepository } from './repositories/permissions.repository';
import {
    CreatePermissionDTO,
    PaginatedPermissionsCatalogResponse,
    PaginatedPermissionsResponse,
    Permission,
    PermissionsCatalogFilters,
    PermissionsFilters,
    UpdatePermissionDTO,
} from './types/permissions.types';

export class PermissionsService {
    constructor(
        private readonly permissionsRepository: IPermissionsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(page: number, limit: number, filters?: PermissionsFilters): Promise<PaginatedPermissionsResponse> {
        const { permissions, total } = await this.permissionsRepository.findMany(page, limit, filters);

        const totalPages = Math.ceil(total / limit) || 1;

        return {
            permissions,
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    }

    async listCatalog(page: number, limit: number, filters?: PermissionsCatalogFilters): Promise<PaginatedPermissionsCatalogResponse> {
        const { permissions: items, total, resources } = await this.permissionsRepository.findCatalog(page, limit, filters);
        const totalPages = Math.ceil(total / limit) || 1;

        return {
            permissions: items,
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
            resources,
        };
    }

    async show(id: string): Promise<Permission> {
        const permission = await this.permissionsRepository.findById(id);
        if (!permission) {
            throw new AppError('Permissão não encontrada em nossa base de dados.', 404);
        }

        return permission;
    }

    private async assertActorIsSuperAdmin(actorId: string): Promise<void> {
        if (!actorId || actorId.trim().length === 0) {
            throw new AppError('Usuário não autenticado.', 401);
        }

        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (!actorPermissions.includes(PERMISSIONS.ALL)) {
            throw new AppError('Acesso negado. Apenas Super Admins podem gerenciar o catálogo de permissões.', 403);
        }
    }

    async create(data: CreatePermissionDTO, actorId: string): Promise<Permission> {
        await this.assertActorIsSuperAdmin(actorId);

        const existing = await this.permissionsRepository.findByCode(data.code);
        if (existing) {
            throw new AppError('Já existe uma permissão vinculada a esse code.', 409);
        }

        const createdPermission = await this.permissionsRepository.transaction(async (tx) => {
            const created = await this.permissionsRepository.create(data, tx);
            if (!created) {
                throw new AppError('Ocorreu algum problema durante a criação da permissão.', 500);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_CREATED,
                    entityType: 'permission',
                    entityId: created.id,
                    metadata: {
                        permissionCode: created.code,
                    },
                },
                tx,
            );

            return created;
        });

        return createdPermission;
    }

    async update(id: string, data: UpdatePermissionDTO, actorId: string): Promise<Permission> {
        await this.assertActorIsSuperAdmin(actorId);

        if (Object.keys(data).length === 0) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }

        const permission = await this.permissionsRepository.findById(id);
        if (!permission) {
            throw new AppError('Permissão não encontrada em nossa base de dados.', 404);
        }

        const changedFields = Object.entries(data)
            .filter(([key, value]) => permission[key as keyof Permission] !== value)
            .map(([key]) => key);

        if (changedFields.length === 0) {
            return permission;
        }

        const codeChanged = !!data.code && data.code !== permission.code;

        if (codeChanged) {
            const codeExists = await this.permissionsRepository.findByCode(data.code!);
            if (codeExists) {
                throw new AppError('Já existe outra permissão vinculada a esse code.', 409);
            }
        }

        const updatedPermission = await this.permissionsRepository.transaction(async (tx) => {
            const updated = await this.permissionsRepository.update(id, data, tx);
            if (!updated) {
                throw new AppError('Ocorreu algum problema durante a atualização da permissão.', 500);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_UPDATED,
                    entityType: 'permission',
                    entityId: id,
                    metadata: {
                        changedFields,
                        codeChanged,
                    },
                },
                tx,
            );

            return updated;
        });

        if (codeChanged) {
            await this.userPermissionsProvider.invalidatePermissionsByPermission(id);
        }

        return updatedPermission;
    }

    async delete(id: string, actorId: string): Promise<void> {
        await this.assertActorIsSuperAdmin(actorId);

        const permission = await this.permissionsRepository.findById(id);
        if (!permission) {
            throw new AppError('Permissão não encontrada em nossa base de dados.', 404);
        }

        const affectedUserIds = await this.userPermissionsProvider.getAffectedUserIdsByPermission(id);

        await this.permissionsRepository.transaction(async (tx) => {
            await this.permissionsRepository.delete(id, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_DELETED,
                    entityType: 'permission',
                    entityId: id,
                    metadata: {
                        permissionCode: permission.code,
                        affectedUsersCount: affectedUserIds.length,
                    },
                },
                tx,
            );
        });

        await this.userPermissionsProvider.invalidatePermissionsForUsers(affectedUserIds);
    }
}
