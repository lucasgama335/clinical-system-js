import { AppError } from '@/common/exceptions/AppError';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type {
    CreateWhatsappAutomationRuleInput,
    IWhatsappAutomationRulesRepository,
    UpdateWhatsappAutomationRuleInput,
    WhatsappAutomationRule,
} from '../repositories/whatsapp-automation-rules.repository';
import type { IWhatsappTemplatesRepository } from '../repositories/whatsapp-templates.repository';
import {
    getExpectedCategoryForTrigger,
    getRuleTriggerOffsetError,
    type CreateWhatsappAutomationRuleDTO,
    type UpdateWhatsappAutomationRuleDTO,
    type WhatsappAutomationTriggerValue,
} from '../whatsapp.schemas';

type RuleTrigger = WhatsappAutomationTriggerValue;
type RuleCategory = 'alert' | 'recommendation';

export class WhatsappAutomationRulesService {
    constructor(
        private readonly rulesRepository: IWhatsappAutomationRulesRepository,
        private readonly templatesRepository: IWhatsappTemplatesRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async list(): Promise<WhatsappAutomationRule[]> {
        return this.rulesRepository.findAll();
    }

    private assertCategoryMatchesTrigger(trigger: RuleTrigger, category: RuleCategory): void {
        const expected = getExpectedCategoryForTrigger(trigger);
        if (category !== expected) {
            throw new AppError(`Regras com gatilho "${trigger}" devem usar a categoria "${expected}".`, 400);
        }
    }

    private async assertTemplateMatchesCategory(templateId: string, category: RuleCategory): Promise<void> {
        const template = await this.templatesRepository.findById(templateId);
        if (!template) {
            throw new AppError('Template não encontrado.', 400);
        }
        if (!template.isActive) {
            throw new AppError('O template selecionado está inativo. Ative-o antes de vinculá-lo a uma regra.', 400);
        }
        if (template.category !== category) {
            throw new AppError(`O template selecionado é da categoria "${template.category}" e não pode ser usado em uma regra de "${category}".`, 400);
        }
    }

    private normalizeIdList(list: string[] | null | undefined): string[] | null | undefined {
        if (list === undefined) return undefined;
        if (list === null) return null;
        const unique = [...new Set(list)];
        return unique.length > 0 ? unique : null;
    }

    private assertOffsetMatchesTrigger(trigger: RuleTrigger, offsetMinutes: number): void {
        const error = getRuleTriggerOffsetError(trigger, offsetMinutes);
        if (error) {
            throw new AppError(error, 400);
        }
    }

    async create(data: CreateWhatsappAutomationRuleDTO, actorId: string): Promise<WhatsappAutomationRule> {
        this.assertCategoryMatchesTrigger(data.trigger, data.category);
        this.assertOffsetMatchesTrigger(data.trigger, data.offsetMinutes);
        await this.assertTemplateMatchesCategory(data.templateId, data.category);

        const input: CreateWhatsappAutomationRuleInput = {
            name: data.name,
            category: data.category,
            trigger: data.trigger,
            offsetMinutes: data.offsetMinutes,
            templateId: data.templateId,
            departmentIds: this.normalizeIdList(data.departmentIds) ?? null,
            professionalIds: this.normalizeIdList(data.professionalIds) ?? null,
            appointmentTypes: this.normalizeIdList(data.appointmentTypes) ?? null,
            isActive: data.isActive ?? false,
            isSystem: false,
            createdById: actorId,
            updatedById: null,
        };
        const created = await this.rulesRepository.create(input);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_RULE_CREATED,
            entityType: 'whatsapp_automation_rule',
            entityId: created.id,
            metadata: { trigger: created.trigger, category: created.category, offsetMinutes: created.offsetMinutes, isActive: created.isActive },
        });
        return created;
    }

    async update(id: string, data: UpdateWhatsappAutomationRuleDTO, actorId: string): Promise<WhatsappAutomationRule> {
        const existing = await this.rulesRepository.findById(id);
        if (!existing) {
            throw new AppError('Regra de automação não encontrada.', 404);
        }
        const nextTrigger = data.trigger ?? existing.trigger;
        const nextCategory = data.category ?? existing.category;
        if (nextCategory === 'recall') {
            throw new AppError('Regras de automação não aceitam a categoria "recall".', 400);
        }
        const nextTemplateId = data.templateId ?? existing.templateId;
        const nextIsActive = data.isActive ?? existing.isActive;

        if (data.trigger !== undefined || data.category !== undefined) {
            this.assertCategoryMatchesTrigger(nextTrigger, nextCategory);
        }
        this.assertOffsetMatchesTrigger(nextTrigger, data.offsetMinutes ?? existing.offsetMinutes);
        const templateAffected = data.templateId !== undefined || data.category !== undefined || data.trigger !== undefined || (data.isActive === true && !existing.isActive);
        if (templateAffected) {
            await this.assertTemplateMatchesCategory(nextTemplateId, nextCategory);
        }

        const update: UpdateWhatsappAutomationRuleInput = {
            updatedById: actorId,
        };
        if (data.name !== undefined) update.name = data.name;
        if (data.category !== undefined) update.category = nextCategory;
        if (data.trigger !== undefined) update.trigger = nextTrigger;
        if (data.offsetMinutes !== undefined) update.offsetMinutes = data.offsetMinutes;
        if (data.templateId !== undefined) update.templateId = nextTemplateId;
        if (data.departmentIds !== undefined) update.departmentIds = this.normalizeIdList(data.departmentIds) ?? null;
        if (data.professionalIds !== undefined) update.professionalIds = this.normalizeIdList(data.professionalIds) ?? null;
        if (data.appointmentTypes !== undefined) update.appointmentTypes = this.normalizeIdList(data.appointmentTypes) ?? null;
        if (data.isActive !== undefined) update.isActive = nextIsActive;

        const updated = await this.rulesRepository.update(id, update);
        if (!updated) {
            throw new AppError('Regra de automação não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_RULE_UPDATED,
            entityType: 'whatsapp_automation_rule',
            entityId: updated.id,
            metadata: {
                changedFields: Object.keys(data).filter((key) => data[key as keyof UpdateWhatsappAutomationRuleDTO] !== undefined),
                isActive: updated.isActive,
            },
        });
        return updated;
    }

    async delete(id: string, actorId: string): Promise<void> {
        const existing = await this.rulesRepository.findById(id);
        if (!existing) {
            throw new AppError('Regra de automação não encontrada.', 404);
        }
        if (existing.isSystem) {
            throw new AppError('Automações padrão do sistema não podem ser excluídas. Desative a regra se não quiser usá-la.', 400);
        }
        const deleted = await this.rulesRepository.delete(id);
        if (!deleted) {
            throw new AppError('Não foi possível excluir a regra de automação.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_RULE_DELETED,
            entityType: 'whatsapp_automation_rule',
            entityId: id,
            metadata: { trigger: existing.trigger, category: existing.category },
        });
    }
}
