import { AppError } from '@/common/exceptions/AppError';
import { hashToken } from '@/common/utils/hash-token';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import crypto from 'node:crypto';
import type { IQueuePanelRepository } from './queue-panel.repository';
import type { TvDisplayCreateDTO, TvDisplayPairDTO, TvDisplayUpdateDTO } from './queue-panel.schemas';
import type { TvDisplayDeviceView, TvDisplayView } from './queue-panel.types';
import type { TvPanelBroker } from './tv-panel.broker';
import type { TvPairingStore } from './tv-panel.pairing-store';

export class TvDisplaysService {
    constructor(
        private readonly repository: IQueuePanelRepository,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>,
        private readonly pairingStore: TvPairingStore,
        private readonly broker: TvPanelBroker,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(): Promise<TvDisplayView[]> {
        return this.repository.listTvDisplays();
    }

    async create(data: TvDisplayCreateDTO, actorId: string): Promise<TvDisplayView> {
        await this.assertUniqueName(data.name);
        await this.validateFilterIds(data.departmentIds, data.locationIds);
        const created = await this.repository.createTvDisplay(
            {
                name: data.name,
                description: data.description ?? null,
                patientDisplayMode: data.patientDisplayMode,
                showProfessionalName: data.showProfessionalName,
                showUpcomingQueue: data.showUpcomingQueue,
                soundEnabled: data.soundEnabled,
                ttsEnabled: data.ttsEnabled,
                theme: data.theme,
                footerMessage: data.footerMessage ?? null,
                isActive: data.isActive,
                departmentIds: [...new Set(data.departmentIds)],
                locationIds: [...new Set(data.locationIds)],
            },
            actorId,
        );
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.TV_DISPLAY_CREATED,
            entityType: 'tv_display',
            entityId: created.id,
            metadata: { name: created.name, patientDisplayMode: created.patientDisplayMode },
        });
        this.broker.publishSoon({ type: 'panel.config_changed', displayId: created.id });
        return created;
    }

    async update(id: string, data: TvDisplayUpdateDTO, actorId: string): Promise<TvDisplayView> {
        const existing = await this.repository.findTvDisplayById(id);
        if (!existing) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        if (data.name !== undefined && data.name.toLowerCase() !== existing.name.toLowerCase()) {
            await this.assertUniqueName(data.name, id);
        }
        if (data.departmentIds !== undefined || data.locationIds !== undefined) {
            await this.validateFilterIds(data.departmentIds ?? existing.departmentIds, data.locationIds ?? existing.locationIds);
        }
        const updated = await this.repository.updateTvDisplay(
            id,
            {
                ...(data.name !== undefined ? { name: data.name } : {}),
                ...(data.description !== undefined ? { description: data.description ?? null } : {}),
                ...(data.patientDisplayMode !== undefined ? { patientDisplayMode: data.patientDisplayMode } : {}),
                ...(data.showProfessionalName !== undefined ? { showProfessionalName: data.showProfessionalName } : {}),
                ...(data.showUpcomingQueue !== undefined ? { showUpcomingQueue: data.showUpcomingQueue } : {}),
                ...(data.soundEnabled !== undefined ? { soundEnabled: data.soundEnabled } : {}),
                ...(data.ttsEnabled !== undefined ? { ttsEnabled: data.ttsEnabled } : {}),
                ...(data.theme !== undefined ? { theme: data.theme } : {}),
                ...(data.footerMessage !== undefined ? { footerMessage: data.footerMessage ?? null } : {}),
                ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
                ...(data.departmentIds !== undefined ? { departmentIds: [...new Set(data.departmentIds)] } : {}),
                ...(data.locationIds !== undefined ? { locationIds: [...new Set(data.locationIds)] } : {}),
            },
            actorId,
        );
        if (!updated) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.TV_DISPLAY_UPDATED,
            entityType: 'tv_display',
            entityId: updated.id,
            metadata: {
                name: updated.name,
                patientDisplayMode: updated.patientDisplayMode,
                isActive: updated.isActive,
            },
        });
        this.broker.publishSoon({ type: 'panel.config_changed', displayId: updated.id });
        return updated;
    }

    async delete(id: string, actorId: string): Promise<void> {
        const existing = await this.repository.findTvDisplayById(id);
        if (!existing) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        await this.repository.deleteTvDisplay(id);
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.TV_DISPLAY_DELETED,
            entityType: 'tv_display',
            entityId: id,
            metadata: { name: existing.name },
        });
        this.broker.publishSoon({ type: 'panel.revoked', displayId: id });
    }

    async pair(
        displayId: string,
        data: TvDisplayPairDTO,
        actorId: string,
        context: { ipAddress: string | null; userAgent: string | null },
    ): Promise<{ device: TvDisplayDeviceView }> {
        const display = await this.repository.findTvDisplayById(displayId);
        if (!display) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        const pairing =
            typeof this.pairingStore.claimByCode === 'function'
                ? await this.pairingStore.claimByCode(data.code)
                : await this.pairingStore.findByCode(data.code);
        if (!pairing || pairing.status !== 'pending') {
            throw new AppError('Código de pareamento inválido ou expirado.', 400, 'TV_PAIRING_INVALID');
        }
        const deviceToken = crypto.randomBytes(32).toString('hex');
        const device = await this.repository.createTvDisplayDevice({
            tvDisplayId: displayId,
            tokenHash: hashToken(deviceToken),
            label: data.label ?? null,
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            pairedById: actorId,
        });
        await this.pairingStore.markApproved(pairing, deviceToken);
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.TV_DISPLAY_DEVICE_PAIRED,
            entityType: 'tv_display_device',
            entityId: device.id,
            metadata: { tvDisplayId: displayId, label: device.label ?? null },
        });
        return {
            device: {
                id: device.id,
                tvDisplayId: device.tvDisplayId,
                label: device.label,
                ipAddress: device.ipAddress ?? null,
                userAgent: device.userAgent,
                lastSeenAt: device.lastSeenAt,
                revokedAt: device.revokedAt,
                pairedById: device.pairedById,
                pairedByName: null,
                createdAt: device.createdAt,
            },
        };
    }

    async listDevices(displayId: string): Promise<TvDisplayDeviceView[]> {
        const display = await this.repository.findTvDisplayById(displayId);
        if (!display) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        return this.repository.listTvDisplayDevices(displayId);
    }

    async revokeDevice(displayId: string, deviceId: string, actorId: string): Promise<void> {
        const display = await this.repository.findTvDisplayById(displayId);
        if (!display) {
            throw new AppError('Painel de TV não encontrado.', 404);
        }
        const revoked = await this.repository.revokeTvDisplayDevice(displayId, deviceId, new Date());
        if (!revoked) {
            throw new AppError('Dispositivo não encontrado ou já revogado.', 404);
        }
        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.TV_DISPLAY_DEVICE_REVOKED,
            entityType: 'tv_display_device',
            entityId: revoked.id,
            metadata: { tvDisplayId: displayId },
        });
        this.broker.publishSoon({ type: 'panel.revoked', displayId, deviceId });
    }

    private async assertUniqueName(name: string, currentId?: string): Promise<void> {
        const conflict = await this.repository.findTvDisplayByName(name);
        if (conflict && conflict.id !== currentId) {
            throw new AppError('Já existe um painel de TV com este nome.', 409, 'TV_DISPLAY_NAME_CONFLICT');
        }
    }

    private async validateFilterIds(departmentIds: string[], locationIds: string[]): Promise<void> {
        const uniqueDepartments = [...new Set(departmentIds)];
        const uniqueLocations = [...new Set(locationIds)];
        for (const departmentId of uniqueDepartments) {
            const department = await this.departmentsRepository.findById(departmentId);
            if (!department) {
                throw new AppError('Um dos departamentos selecionados não foi encontrado.', 400);
            }
        }
        if (uniqueLocations.length > 0) {
            for (const locationId of uniqueLocations) {
                const location = await this.repository.findServiceLocationById(locationId);
                if (!location) {
                    throw new AppError('Um dos locais selecionados não foi encontrado.', 400);
                }
            }
        }
    }
}
