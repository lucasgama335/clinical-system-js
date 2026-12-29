import { AppError } from '@/common/exceptions/AppError';
import { sanitizeEmailHtmlFragment } from '@/common/mail/mail-html';
import { renderMailLayout } from '@/common/mail/mail-layout';
import { escapeHtml } from '@/common/utils/escape-html';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { composeMessage, renderTemplate, type WhatsappTemplateVariables } from '../domain/template-renderer';
import { validateTemplate, type TemplateValidationResult } from '../domain/template-validator';
import type { IWhatsappAutomationRulesRepository } from '../repositories/whatsapp-automation-rules.repository';
import { DEFAULT_WHATSAPP_SESSION_KEY, type IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type {
    CreateWhatsappTemplateInput,
    IWhatsappTemplatesRepository,
    UpdateWhatsappTemplateInput,
    WhatsappTemplate,
    WhatsappTemplateCategory,
} from '../repositories/whatsapp-templates.repository';
import type { CreateWhatsappTemplateDTO, TemplateValidationBodyDTO, UpdateWhatsappTemplateDTO } from '../whatsapp.schemas';

const SAMPLE_VARIABLES: Required<WhatsappTemplateVariables> = {
    primeiro_nome: 'Maria',
    data: '25/12/2026',
    hora: '14:00',
    dia_semana: 'sexta-feira',
    profissional: 'Dra. Ana Souza',
    departamento: 'Clínica Médica',
    clinica_nome: 'Clínica Exemplo',
    clinica_telefone: '(11) 3333-4444',
    link_confirmacao: 'https://app.clinica.exemplo/confirmar-consulta/exemplo-de-link',
    link_avaliacao: 'https://g.page/r/exemplo-de-avaliacao/review',
};

export interface WhatsappTemplatePreview {
    whatsappVariants: string[];
    guardianVariants: string[];
    emailSubject: string | null;
    emailHtmlBody: string | null;
    /** E-mail completo já renderizado no layout compartilhado (para preview em iframe sandbox). */
    emailHtml: string | null;
}

export class WhatsappTemplatesService {
    constructor(
        private readonly templatesRepository: IWhatsappTemplatesRepository,
        private readonly rulesRepository: IWhatsappAutomationRulesRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly sessionsRepository?: IWhatsappSessionsRepository,
    ) {}

    async list(category?: WhatsappTemplateCategory): Promise<WhatsappTemplate[]> {
        return this.templatesRepository.findAll(category);
    }

    validate(input: TemplateValidationBodyDTO): TemplateValidationResult {
        return validateTemplate({
            variants: input.variants,
            guardianVariants: input.guardianVariants ?? [],
            emailSubject: input.emailSubject ?? null,
            emailHtmlBody: this.normalizeEmailHtmlBody(input.emailHtmlBody) ?? null,
        });
    }

    private assertValidOrThrow(input: Parameters<typeof validateTemplate>[0]): void {
        const result = validateTemplate(input);
        if (result.errors.length > 0) {
            throw new AppError(`Template inválido: ${result.errors.join(' ')}`, 400);
        }
    }

    private normalizeNullable(value: string | null | undefined): string | null | undefined {
        if (value === undefined) return undefined;
        if (value === null) return null;
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    private normalizeEmailHtmlBody(value: string | null | undefined): string | null | undefined {
        if (value === undefined) return undefined;
        if (value === null) return null;
        const sanitized = sanitizeEmailHtmlFragment(value);
        return sanitized.length > 0 ? sanitized : null;
    }

    async create(data: CreateWhatsappTemplateDTO, actorId: string): Promise<WhatsappTemplate> {
        const existing = await this.templatesRepository.findBySlug(data.slug);
        if (existing) {
            throw new AppError('Já existe um template com este slug.', 409);
        }
        const payload = {
            variants: data.variants,
            guardianVariants: data.guardianVariants ?? [],
            emailSubject: this.normalizeNullable(data.emailSubject) ?? null,
            emailHtmlBody: this.normalizeEmailHtmlBody(data.emailHtmlBody) ?? null,
        };
        this.assertValidOrThrow(payload);

        const persisted: CreateWhatsappTemplateInput = {
            slug: data.slug,
            name: data.name,
            category: data.category,
            variants: payload.variants,
            guardianVariants: payload.guardianVariants,
            emailSubject: payload.emailSubject,
            emailHtmlBody: payload.emailHtmlBody,
            isActive: data.isActive ?? true,
            isSystem: false,
            createdById: actorId,
            updatedById: null,
        };
        const created = await this.templatesRepository.create(persisted);
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_TEMPLATE_CREATED,
            entityType: 'whatsapp_template',
            entityId: created.id,
            metadata: { slug: created.slug, category: created.category, hasEmailFallback: Boolean(created.emailHtmlBody) },
        });
        return created;
    }

    async update(id: string, data: UpdateWhatsappTemplateDTO, actorId: string): Promise<WhatsappTemplate> {
        const existing = await this.templatesRepository.findById(id);
        if (!existing) {
            throw new AppError('Template não encontrado.', 404);
        }
        const nextVariants = data.variants ?? existing.variants;
        const nextGuardianVariants = data.guardianVariants ?? existing.guardianVariants;
        const nextEmailSubject = data.emailSubject !== undefined ? this.normalizeNullable(data.emailSubject) : existing.emailSubject;
        const nextEmailHtmlBody = data.emailHtmlBody !== undefined ? this.normalizeEmailHtmlBody(data.emailHtmlBody) : existing.emailHtmlBody;
        const nextIsActive = data.isActive ?? existing.isActive;

        if (nextIsActive || data.variants !== undefined || data.guardianVariants !== undefined || data.emailSubject !== undefined || data.emailHtmlBody !== undefined) {
            this.assertValidOrThrow({
                variants: nextVariants,
                guardianVariants: nextGuardianVariants,
                emailSubject: nextEmailSubject ?? null,
                emailHtmlBody: nextEmailHtmlBody ?? null,
            });
        }

        const update: UpdateWhatsappTemplateInput = {
            updatedById: actorId,
        };
        if (data.name !== undefined) update.name = data.name;
        if (data.category !== undefined) update.category = data.category;
        if (data.variants !== undefined) update.variants = nextVariants;
        if (data.guardianVariants !== undefined) update.guardianVariants = nextGuardianVariants;
        if (data.emailSubject !== undefined) update.emailSubject = nextEmailSubject ?? null;
        if (data.emailHtmlBody !== undefined) update.emailHtmlBody = nextEmailHtmlBody ?? null;
        if (data.isActive !== undefined) update.isActive = nextIsActive;

        const updated = await this.templatesRepository.update(id, update);
        if (!updated) {
            throw new AppError('Template não encontrado.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_TEMPLATE_UPDATED,
            entityType: 'whatsapp_template',
            entityId: updated.id,
            metadata: { changedFields: Object.keys(data).filter((key) => data[key as keyof UpdateWhatsappTemplateDTO] !== undefined) },
        });
        return updated;
    }

    async delete(id: string, actorId: string): Promise<void> {
        const existing = await this.templatesRepository.findById(id);
        if (!existing) {
            throw new AppError('Template não encontrado.', 404);
        }
        if (existing.isSystem) {
            throw new AppError('Templates de sistema não podem ser excluídos; desative-o se necessário.', 400);
        }
        const rules = await this.rulesRepository.findAll();
        if (rules.some((rule) => rule.templateId === id)) {
            throw new AppError('Template em uso por uma regra de automação. Desative a regra antes de excluí-lo.', 409);
        }
        let deleted: boolean;
        try {
            deleted = await this.templatesRepository.delete(id);
        } catch (error) {
            const pgCode = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
            if (pgCode === '23503') {
                throw new AppError('Template em uso por campanhas ou mensagens e não pode ser excluído; desative-o se necessário.', 409);
            }
            throw error;
        }
        if (!deleted) {
            throw new AppError('Não foi possível excluir o template.', 409);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_TEMPLATE_DELETED,
            entityType: 'whatsapp_template',
            entityId: id,
            metadata: { slug: existing.slug },
        });
    }

    async preview(id: string, variables?: Record<string, string>): Promise<{ template: WhatsappTemplate; preview: WhatsappTemplatePreview }> {
        const template = await this.templatesRepository.findById(id);
        if (!template) {
            throw new AppError('Template não encontrado.', 404);
        }
        const merged: WhatsappTemplateVariables = { ...SAMPLE_VARIABLES, ...(variables ?? {}) };
        let footerText: string | null = null;
        let clinicName: string | null = null;
        if (this.sessionsRepository) {
            const session = await this.sessionsRepository.findBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY);
            footerText = session?.footerText ?? null;
            clinicName = session?.clinicDisplayName ?? null;
        }
        const escapedMerged = Object.fromEntries(
            Object.entries(merged).map(([key, value]) => [key, typeof value === 'string' ? escapeHtml(value) : value]),
        ) as WhatsappTemplateVariables;
        const emailSubject = template.emailSubject ? renderTemplate(template.emailSubject, merged) : null;
        const rawEmailHtmlBody = template.emailHtmlBody ? renderTemplate(template.emailHtmlBody, escapedMerged) : null;
        const emailHtmlBody = rawEmailHtmlBody ? sanitizeEmailHtmlFragment(rawEmailHtmlBody) || null : null;
        const emailHtml =
            emailSubject && emailHtmlBody
                ? await renderMailLayout({
                      contentHtml: emailHtmlBody,
                      preheader: emailSubject,
                      clinicName: clinicName ?? undefined,
                      footerText: footerText ?? undefined,
                  })
                : null;
        return {
            template,
            preview: {
                whatsappVariants: template.variants.map((variant) => composeMessage({ body: renderTemplate(variant, merged), footerText })),
                guardianVariants: template.guardianVariants.map((variant) => composeMessage({ body: renderTemplate(variant, merged), footerText })),
                emailSubject,
                emailHtmlBody,
                emailHtml,
            },
        };
    }
}
