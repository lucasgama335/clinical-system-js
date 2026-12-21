import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IQueuePanelRepository } from './queue-panel.repository';
import type {
    ServiceLocationCreateDTO,
    ServiceLocationUpdateDTO,
    ServiceLocationUserLinkDTO,
} from './queue-panel.schemas';
import type { ServiceLocationUserOptionView, ServiceLocationView } from './queue-panel.types';
import type { TvPanelBroker } from './tv-panel.broker';

export class ServiceLocationsService {
    constructor(
        private readonly repository: IQueuePanelRepository,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly broker: TvPanelBroker,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(onlyActive = false): Promise<ServiceLocationView[]> {
        return this.repository.listServiceLocations(onlyActive);
    }

    async create(data: ServiceLocationCreateDTO, actorId: string): Promise<ServiceLocationView> {
        await this.assertUniqueName(data.name);
        if (data.code) {
            await this.assertUniqueCode(data.code);
        }
        if (data.departmentId) {
            const department = await this.departmentsRepository.findById(data.departmentId);
            if (!department) {
                throw new AppError('Departamento informado não encontrado.', 400);
            }
        }
        const created = await this.repository.createServiceLocation(
            {
                name: data.name,
                code: data.code ?? null,
                kind: data.kind,
                departmentId: data.departmentId ?? null,
                isActive: data.isActive,
                displayOrder: data.displayOrder,
            },
            actorId,
        );
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.SERVICE_LOCATION_CREATED,
            entityType: 'service_location',
            entityId: created.id,
            metadata: {
                name: created.name,
                kind: created.kind,
                departmentId: created.departmentId,
                isActive: created.isActive,
            },
        });
        this.broker.publishSoon({ type: 'panel.config_changed' });
        return created;
    }

    async update(id: string, data: ServiceLocationUpdateDTO, actorId: string): Promise<ServiceLocationView> {
        const existing = await this.repository.findServiceLocationById(id);
        if (!existing) {
            throw new AppError('Local de atendimento não encontrado.', 404);
        }
        if (data.name !== undefined && data.name.toLowerCase() !== existing.name.toLowerCase()) {
            await this.assertUniqueName(data.name, id);
        }
        if (data.code && data.code.toLowerCase() !== (existing.code ?? '').toLowerCase()) {
            await this.assertUniqueCode(data.code, id);
        }
        if (data.departmentId) {
            const department = await this.departmentsRepository.findById(data.departmentId);
            if (!department) {
                throw new AppError('Departamento informado não encontrado.', 400);
            }
        }
        const updated = await this.repository.updateServiceLocation(
            id,
            {
                ...(data.name !== undefined ? { name: data.name } : {}),
                ...(data.code !== undefined ? { code: data.code ?? null } : {}),
                ...(data.kind !== undefined ? { kind: data.kind } : {}),
                ...(data.departmentId !== undefined ? { departmentId: data.departmentId ?? null } : {}),
                ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
                ...(data.displayOrder !== undefined ? { displayOrder: data.displayOrder } : {}),
            },
            actorId,
        );
        if (!updated) {
            throw new AppError('Local de atendimento não encontrado.', 404);
        }
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.SERVICE_LOCATION_UPDATED,
            entityType: 'service_location',
            entityId: updated.id,
            metadata: {
                name: updated.name,
                kind: updated.kind,
                departmentId: updated.departmentId,
                isActive: updated.isActive,
                displayOrder: updated.displayOrder,
            },
        });
        this.broker.publishSoon({ type: 'panel.config_changed' });
        return updated;
    }

    async getMyLinkedLocationId(userId: string): Promise<string | null> {
        const link = await this.repository.findUserServiceLocationLink(userId);
        return link?.locationId ?? null;
    }

    async listUserOptions(search?: string): Promise<ServiceLocationUserOptionView[]> {
        return this.repository.listServiceLocationUserOptions(search);
    }

    async setUserLink(
        userId: string,
        data: ServiceLocationUserLinkDTO,
        actorId: string,
    ): Promise<void> {
        const user = await this.usersRepository.findById(userId);
        if (!user || !user.isActive) {
            throw new AppError('Usuário não encontrado ou inativo.', 400);
        }
        const userName = `${user.firstName} ${user.lastName}`.trim();
        const previousLink = await this.repository.findUserServiceLocationLink(userId);

        if (data.locationId === null) {
            await this.repository.deleteUserServiceLocationLink(userId);
            if (previousLink) {
                await this.auditLogger.record({
                    actorId,
                    action: AUDIT_ACTIONS.SERVICE_LOCATION_USER_UNLINKED,
                    entityType: 'service_location',
                    entityId: previousLink.locationId,
                    subjectId: userId,
                    metadata: {
                        userId,
                        userName,
                        locationId: previousLink.locationId,
                        locationName: previousLink.locationName,
                    },
                });
            }
            return;
        }

        const location = await this.repository.findServiceLocationById(data.locationId);
        if (!location || !location.isActive) {
            throw new AppError('Local de atendimento não encontrado ou inativo.', 400);
        }
        if (previousLink?.locationId === location.id) {
            return;
        }
        await this.repository.upsertUserServiceLocationLink(userId, location.id, actorId);
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.SERVICE_LOCATION_USER_LINKED,
            entityType: 'service_location',
            entityId: location.id,
            subjectId: userId,
            metadata: {
                userId,
                userName,
                locationId: location.id,
                locationName: location.name,
                previousLocationId: previousLink?.locationId ?? null,
            },
        });
    }

    async delete(id: string, actorId: string): Promise<void> {
        const existing = await this.repository.findServiceLocationById(id);
        if (!existing) {
            throw new AppError('Local de atendimento não encontrado.', 404);
        }
        await this.repository.deleteServiceLocation(id);
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.SERVICE_LOCATION_DELETED,
            entityType: 'service_location',
            entityId: id,
            metadata: { name: existing.name, kind: existing.kind },
        });
        this.broker.publishSoon({ type: 'panel.config_changed' });
    }

    private async assertUniqueName(name: string, currentId?: string): Promise<void> {
        const conflict = await this.repository.findServiceLocationByName(name);
        if (conflict && conflict.id !== currentId) {
            throw new AppError('Já existe um local de atendimento com este nome.', 409, 'SERVICE_LOCATION_NAME_CONFLICT');
        }
    }

    private async assertUniqueCode(code: string, currentId?: string): Promise<void> {
        const conflict = await this.repository.findServiceLocationByCode(code);
        if (conflict && conflict.id !== currentId) {
            throw new AppError('Já existe um local de atendimento com este código.', 409, 'SERVICE_LOCATION_CODE_CONFLICT');
        }
    }
}
