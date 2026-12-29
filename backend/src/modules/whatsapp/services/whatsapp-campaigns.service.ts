import { AppError } from '@/common/exceptions/AppError';
import type { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { WhatsappCampaignFilters } from '@/database/schemas/whatsapp.schema';
import { classifyCampaignPatients, type CampaignCategory, type CampaignExclusionCounts } from '../domain/campaign-eligibility';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappCampaignsRepository, WhatsappCampaign, WhatsappCampaignStatusCounts } from '../repositories/whatsapp-campaigns.repository';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository } from '../repositories/whatsapp-templates.repository';
import type { CreateWhatsappCampaignDTO, UpdateWhatsappCampaignDTO, WhatsappCampaignEstimateDTO } from '../whatsapp.schemas';

export interface WhatsappCampaignView extends WhatsappCampaign {
    stats: WhatsappCampaignStatusCounts;
}

export interface WhatsappCampaignEstimateResult {
    eligible: number;
    excluded: CampaignExclusionCounts;
    estimatedDays: number;
    dailyLimit: number | null;
}

export interface CampaignFiltersInput {
    inactiveDaysMin?: number | null;
    inactiveDaysMax?: number | null;
    departmentIds?: string[] | null;
    professionalIds?: string[] | null;
    coverageTypes?: Array<'particular' | 'convenio'> | null;
    excludeWithFutureAppointment?: boolean;
}

function normalizeFilters(filters: CampaignFiltersInput): WhatsappCampaignFilters {
    const normalized: WhatsappCampaignFilters = {
        excludeWithFutureAppointment: filters.excludeWithFutureAppointment !== false,
    };
    if (typeof filters.inactiveDaysMin === 'number') normalized.inactiveDaysMin = filters.inactiveDaysMin;
    if (typeof filters.inactiveDaysMax === 'number') normalized.inactiveDaysMax = filters.inactiveDaysMax;
    if (filters.departmentIds && filters.departmentIds.length > 0) normalized.departmentIds = filters.departmentIds;
    if (filters.professionalIds && filters.professionalIds.length > 0) normalized.professionalIds = filters.professionalIds;
    if (filters.coverageTypes && filters.coverageTypes.length > 0) normalized.coverageTypes = filters.coverageTypes;
    return normalized;
}

export class WhatsappCampaignsService {
    private readonly auditLogger: IAuditLogger;
    private readonly now: () => Date;

    constructor(
        private readonly campaignsRepository: IWhatsappCampaignsRepository,
        private readonly templatesRepository: IWhatsappTemplatesRepository,
        private readonly automationRepository: IWhatsappAutomationRepository,
        private readonly outboxRepository: IWhatsappOutboxRepository,
        private readonly sessionsRepository: IWhatsappSessionsRepository,
        auditLogger: IAuditLogger = noopAuditLogger,
        now: () => Date = () => new Date(),
    ) {
        this.auditLogger = auditLogger;
        this.now = now;
    }

    private async assertTemplateMatchesCategory(templateId: string, category: CampaignCategory): Promise<void> {
        const template = await this.templatesRepository.findById(templateId);
        if (!template) {
            throw new AppError('Template não encontrado.', 400);
        }
        if (!template.isActive) {
            throw new AppError('O template selecionado está inativo. Ative-o antes de vinculá-lo a uma campanha.', 400);
        }
        if (template.category !== category) {
            throw new AppError(`O template selecionado é da categoria "${template.category}" e não pode ser usado em uma campanha de "${category}".`, 400);
        }
    }

    async estimate(data: WhatsappCampaignEstimateDTO): Promise<WhatsappCampaignEstimateResult> {
        const now = this.now();
        const filters = normalizeFilters(data.filters);
        const patients = await this.automationRepository.findPatientsForCampaign(filters, now);
        const { eligible, excluded } = classifyCampaignPatients(patients, { category: data.category, filters, now });
        const session = await this.sessionsRepository.getOrCreateDefault();
        const sessionLimit = data.category === 'recall' ? session.dailyRecallLimit : session.dailyRecommendationLimit;
        const dailyLimit = sessionLimit === null ? null : Math.max(1, sessionLimit);
        return {
            eligible: eligible.length,
            excluded,
            estimatedDays: eligible.length === 0 ? 0 : dailyLimit === null ? 1 : Math.ceil(eligible.length / dailyLimit),
            dailyLimit,
        };
    }

    private async toView(campaign: WhatsappCampaign): Promise<WhatsappCampaignView> {
        return { ...campaign, stats: await this.campaignsRepository.getStatusCounts(campaign.id) };
    }

    async list(): Promise<WhatsappCampaignView[]> {
        const campaigns = await this.campaignsRepository.findAll();
        if (campaigns.length === 0) return [];
        if (this.campaignsRepository.getStatusCountsByCampaignIds) {
            const countsById = await this.campaignsRepository.getStatusCountsByCampaignIds(campaigns.map((c) => c.id));
            return campaigns.map((campaign) => ({
                ...campaign,
                stats: countsById.get(campaign.id) ?? {
                    pending: 0,
                    processing: 0,
                    sent: 0,
                    delivered: 0,
                    read: 0,
                    failed: 0,
                    dead: 0,
                    cancelled: 0,
                    skipped: 0,
                    total: 0,
                    unfinished: 0,
                },
            }));
        }
        return Promise.all(campaigns.map((campaign) => this.toView(campaign)));
    }

    async getById(id: string): Promise<WhatsappCampaignView> {
        const campaign = await this.campaignsRepository.findById(id);
        if (!campaign) {
            throw new AppError('Campanha não encontrada.', 404);
        }
        return this.toView(campaign);
    }

    async create(data: CreateWhatsappCampaignDTO, actorId: string): Promise<WhatsappCampaignView> {
        await this.assertTemplateMatchesCategory(data.templateId, data.category);
        const created = await this.campaignsRepository.create({
            name: data.name,
            category: data.category,
            templateId: data.templateId,
            filters: normalizeFilters(data.filters),
            status: 'draft',
            maxRecipients: data.maxRecipients,
            createdById: actorId,
            updatedById: null,
        });
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_CAMPAIGN_CREATED,
            entityType: 'whatsapp_campaign',
            entityId: created.id,
            metadata: { category: created.category, maxRecipients: created.maxRecipients, filters: created.filters },
        });
        return this.toView(created);
    }

    async update(id: string, data: UpdateWhatsappCampaignDTO, actorId: string): Promise<WhatsappCampaignView> {
        const existing = await this.campaignsRepository.findById(id);
        if (!existing) {
            throw new AppError('Campanha não encontrada.', 404);
        }
        if (existing.status !== 'draft') {
            throw new AppError('Somente campanhas em rascunho podem ser editadas.', 400);
        }
        if (data.templateId !== undefined) {
            await this.assertTemplateMatchesCategory(data.templateId, existing.category as CampaignCategory);
        }
        const updated = this.campaignsRepository.updateIfStatusIn
            ? await this.campaignsRepository.updateIfStatusIn(id, ['draft'], {
                  ...(data.name !== undefined ? { name: data.name } : {}),
                  ...(data.templateId !== undefined ? { templateId: data.templateId } : {}),
                  ...(data.filters !== undefined ? { filters: normalizeFilters(data.filters) } : {}),
                  ...(data.maxRecipients !== undefined ? { maxRecipients: data.maxRecipients } : {}),
                  updatedById: actorId,
              })
            : await this.campaignsRepository.update(id, {
                  ...(data.name !== undefined ? { name: data.name } : {}),
                  ...(data.templateId !== undefined ? { templateId: data.templateId } : {}),
                  ...(data.filters !== undefined ? { filters: normalizeFilters(data.filters) } : {}),
                  ...(data.maxRecipients !== undefined ? { maxRecipients: data.maxRecipients } : {}),
                  updatedById: actorId,
              });
        if (!updated) {
            throw new AppError('A campanha não está mais em rascunho. Recarregue antes de editar.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_CAMPAIGN_UPDATED,
            entityType: 'whatsapp_campaign',
            entityId: updated.id,
            metadata: { changedFields: Object.keys(data).filter((key) => data[key as keyof UpdateWhatsappCampaignDTO] !== undefined) },
        });
        return this.toView(updated);
    }

    async start(id: string, actorId: string): Promise<WhatsappCampaignView> {
        const existing = await this.campaignsRepository.findById(id);
        if (!existing) {
            throw new AppError('Campanha não encontrada.', 404);
        }
        if (existing.status !== 'draft' && existing.status !== 'paused') {
            throw new AppError('Somente campanhas em rascunho ou pausadas podem ser iniciadas.', 400);
        }
        await this.assertTemplateMatchesCategory(existing.templateId, existing.category as CampaignCategory);
        const now = this.now();
        const updated = this.campaignsRepository.updateIfStatusIn
            ? await this.campaignsRepository.updateIfStatusIn(id, ['draft', 'paused'], {
                  status: 'running',
                  startedAt: existing.startedAt ?? now,
                  completedAt: null,
                  updatedById: actorId,
              })
            : await this.campaignsRepository.update(id, {
                  status: 'running',
                  startedAt: existing.startedAt ?? now,
                  completedAt: null,
                  updatedById: actorId,
              });
        if (!updated) {
            throw new AppError('A campanha não pode ser iniciada no estado atual. Recarregue antes de tentar novamente.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_CAMPAIGN_STARTED,
            entityType: 'whatsapp_campaign',
            entityId: updated.id,
            metadata: { category: updated.category },
        });
        return this.toView(updated);
    }

    async pause(id: string, actorId: string): Promise<WhatsappCampaignView> {
        const existing = await this.campaignsRepository.findById(id);
        if (!existing) {
            throw new AppError('Campanha não encontrada.', 404);
        }
        if (existing.status !== 'running') {
            throw new AppError('Somente campanhas em andamento podem ser pausadas.', 400);
        }
        const updated = this.campaignsRepository.updateIfStatusIn
            ? await this.campaignsRepository.updateIfStatusIn(id, ['running'], { status: 'paused', updatedById: actorId })
            : await this.campaignsRepository.update(id, { status: 'paused', updatedById: actorId });
        if (!updated) {
            throw new AppError('A campanha não está mais em andamento. Recarregue antes de pausar.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_CAMPAIGN_PAUSED,
            entityType: 'whatsapp_campaign',
            entityId: updated.id,
            metadata: { category: updated.category },
        });
        return this.toView(updated);
    }

    async cancel(id: string, actorId: string): Promise<WhatsappCampaignView> {
        const existing = await this.campaignsRepository.findById(id);
        if (!existing) {
            throw new AppError('Campanha não encontrada.', 404);
        }
        if (existing.status === 'completed' || existing.status === 'cancelled') {
            throw new AppError('A campanha já foi encerrada.', 400);
        }
        const now = this.now();
        const runCancel = async (tx?: TransactionClient): Promise<{ updated: WhatsappCampaign; cancelledPending: number }> => {
            const updateData = { status: 'cancelled' as const, completedAt: now, updatedById: actorId };
            const updated = this.campaignsRepository.updateIfStatusIn
                ? tx !== undefined
                    ? await this.campaignsRepository.updateIfStatusIn(id, ['draft', 'running', 'paused'], updateData, tx)
                    : await this.campaignsRepository.updateIfStatusIn(id, ['draft', 'running', 'paused'], updateData)
                : tx !== undefined
                  ? await this.campaignsRepository.update(id, updateData, tx)
                  : await this.campaignsRepository.update(id, updateData);
            if (!updated) {
                throw new AppError('A campanha já foi encerrada.', 409);
            }
            const cancelledPending =
                tx !== undefined ? await this.outboxRepository.cancelPendingByCampaign(id, tx) : await this.outboxRepository.cancelPendingByCampaign(id);
            return { updated, cancelledPending };
        };
        const { updated, cancelledPending } = this.campaignsRepository.transaction
            ? await this.campaignsRepository.transaction((tx) => runCancel(tx))
            : await runCancel();
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_CAMPAIGN_CANCELLED,
            entityType: 'whatsapp_campaign',
            entityId: updated.id,
            metadata: { category: updated.category, cancelledPending },
        });
        return this.toView(updated);
    }
}
