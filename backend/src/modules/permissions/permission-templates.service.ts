import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IPermissionTemplatesRepository, UpdatePermissionTemplateInput } from './repositories/permission-templates.repository';
import type {
    CreatePermissionTemplateDTO,
    UpdatePermissionTemplateDTO,
} from './schemas/permissions.schemas';
import type {
    PermissionTemplateFilters,
    PermissionTemplateSummary,
    PermissionTemplateWithPermissions,
} from './types/permission-templates.types';

export interface PaginatedPermissionTemplatesResponse {
    templates: PermissionTemplateSummary[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

function uniqueIds(ids: string[]): string[] {
    return [...new Set(ids)];
}

function sameIdSet(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    const set = new Set(a);
    return b.every((id) => set.has(id));
}

export class PermissionTemplatesService {
    constructor(
        private readonly repository: IPermissionTemplatesRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(page: number, limit: number, filters?: PermissionTemplateFilters): Promise<PaginatedPermissionTemplatesResponse> {
        const { templates, total } = await this.repository.findMany(page, limit, filters);
        return {
            templates,
            meta: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        };
    }

    async show(id: string): Promise<PermissionTemplateWithPermissions> {
        const template = await this.repository.findByIdWithPermissions(id);
        if (!template) {
            throw new AppError('Modelo de permissões não encontrado.', 404);
        }
        return template;
    }

    private async assertActorCanGrantPermissions(permissionIds: string[], actorId: string): Promise<void> {
        assertActorId(actorId);
        if (permissionIds.length === 0) {
            return;
        }
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (actorPermissions.includes(PERMISSIONS.ALL)) {
            return;
        }
        const requestedCodes = await this.repository.getPermissionCodesByIds(permissionIds);
        const hasAll = requestedCodes.every((code) => actorPermissions.includes(code));
        if (!hasAll) {
            throw new AppError('Você não pode incluir no modelo permissões que você não possui.', 403);
        }
    }

    private async assertPermissionsExist(permissionIds: string[]): Promise<void> {
        if (permissionIds.length === 0) {
            return;
        }
        const exists = await this.repository.checkPermissionsExist(permissionIds);
        if (!exists) {
            throw new AppError('Um ou mais IDs de permissão informados são inválidos ou não existem.', 400);
        }
    }

    private async assertNameAvailable(name: string, ignoreId?: string): Promise<void> {
        const existing = await this.repository.findByName(name);
        if (existing && existing.id !== ignoreId) {
            throw new AppError('Já existe um modelo de permissões com esse nome.', 409);
        }
    }

    async create(data: CreatePermissionTemplateDTO, actorId: string): Promise<PermissionTemplateWithPermissions> {
        assertActorId(actorId);
        const name = data.name.trim();
        const description = data.description?.trim() || null;
        const permissionIds = uniqueIds(data.permissionIds);

        await this.assertNameAvailable(name);
        await this.assertPermissionsExist(permissionIds);
        await this.assertActorCanGrantPermissions(permissionIds, actorId);

        return this.repository.transaction(async (tx) => {
            const created = await this.repository.create(
                {
                    name,
                    description,
                    createdById: actorId,
                    permissionIds,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_TEMPLATE_CREATED,
                    entityType: 'permission_template',
                    entityId: created.id,
                    metadata: {
                        name: created.name,
                        permissionIds,
                    },
                },
                tx,
            );
            return created;
        });
    }

    async update(id: string, data: UpdatePermissionTemplateDTO, actorId: string): Promise<PermissionTemplateWithPermissions> {
        assertActorId(actorId);
        const existing = await this.repository.findByIdWithPermissions(id);
        if (!existing) {
            throw new AppError('Modelo de permissões não encontrado.', 404);
        }

        if (Object.keys(data).every((key) => data[key as keyof UpdatePermissionTemplateDTO] === undefined)) {
            throw new AppError('Nenhum campo foi enviado para atualização.', 400);
        }

        const nextName = data.name !== undefined ? data.name.trim() : existing.name;
        const nextDescription = data.description !== undefined ? data.description?.trim() || null : existing.description;
        const nameChanged = nextName !== existing.name;
        const descriptionChanged = nextDescription !== existing.description;

        if (nameChanged) {
            await this.assertNameAvailable(nextName, id);
        }

        let permissionIdsChanged = false;
        let nextPermissionIds = existing.permissions.map((permission) => permission.id);
        if (data.permissionIds !== undefined) {
            const incoming = uniqueIds(data.permissionIds);
            permissionIdsChanged = !sameIdSet(
                existing.permissions.map((permission) => permission.id),
                incoming,
            );
            if (permissionIdsChanged) {
                await this.assertPermissionsExist(incoming);
                const currentSet = new Set(existing.permissions.map((permission) => permission.id));
                const addedIds = incoming.filter((permissionId) => !currentSet.has(permissionId));
                await this.assertActorCanGrantPermissions(addedIds, actorId);
                nextPermissionIds = incoming;
            }
        }

        if (!nameChanged && !descriptionChanged && !permissionIdsChanged) {
            return existing;
        }

        const updateInput: UpdatePermissionTemplateInput = {
            updatedById: actorId,
            ...(nameChanged ? { name: nextName } : {}),
            ...(descriptionChanged ? { description: nextDescription } : {}),
            ...(permissionIdsChanged ? { permissionIds: nextPermissionIds } : {}),
        };

        const changedFields: string[] = [];
        if (nameChanged) changedFields.push('name');
        if (descriptionChanged) changedFields.push('description');
        if (permissionIdsChanged) changedFields.push('permissionIds');

        return this.repository.transaction(async (tx) => {
            const updated = await this.repository.update(id, updateInput, tx);
            if (!updated) {
                throw new AppError('Modelo de permissões não encontrado.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_TEMPLATE_UPDATED,
                    entityType: 'permission_template',
                    entityId: id,
                    metadata: {
                        changedFields,
                        ...(permissionIdsChanged ? { permissionIds: nextPermissionIds } : {}),
                    },
                },
                tx,
            );
            return updated;
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const existing = await this.repository.findById(id);
        if (!existing) {
            throw new AppError('Modelo de permissões não encontrado.', 404);
        }

        await this.repository.transaction(async (tx) => {
            await this.repository.delete(id, tx);
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.PERMISSION_TEMPLATE_DELETED,
                    entityType: 'permission_template',
                    entityId: id,
                    metadata: { name: existing.name },
                },
                tx,
            );
        });
    }
}
