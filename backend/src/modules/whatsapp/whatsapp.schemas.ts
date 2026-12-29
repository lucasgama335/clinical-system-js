import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { MAX_DAILY_MESSAGE_LIMIT } from './domain/quota';
import { WHATSAPP_TEMPLATE_VARIABLES } from './domain/template-renderer';
import z from 'zod';

const HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const timeWindowSchema = z
    .object({
        start: z.string().regex(HH_MM_REGEX, 'Horário inicial inválido (use HH:mm).'),
        end: z.string().regex(HH_MM_REGEX, 'Horário final inválido (use HH:mm).'),
    })
    .refine((window) => window.start < window.end, { message: 'O horário final deve ser posterior ao inicial.' });

const weeklyBusinessHoursSchema = z
    .object({
        '0': z.array(timeWindowSchema).max(4),
        '1': z.array(timeWindowSchema).max(4),
        '2': z.array(timeWindowSchema).max(4),
        '3': z.array(timeWindowSchema).max(4),
        '4': z.array(timeWindowSchema).max(4),
        '5': z.array(timeWindowSchema).max(4),
        '6': z.array(timeWindowSchema).max(4),
    })
    .partial();

export const whatsappBusinessHoursSchema = z
    .object({
        timezone: z.string().trim().min(1).max(60),
        weekly: weeklyBusinessHoursSchema,
        holidays: z.array(z.string().regex(ISO_DATE_REGEX, 'Feriado deve estar no formato YYYY-MM-DD.')).max(60),
    })
    .superRefine((data, ctx) => {
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: data.timezone });
        } catch {
            ctx.addIssue({ code: 'custom', path: ['timezone'], message: 'Fuso horário IANA inválido (ex.: America/Sao_Paulo).' });
        }
        for (const [day, windows] of Object.entries(data.weekly)) {
            if (!windows) continue;
            for (let i = 0; i < windows.length; i += 1) {
                if (windows[i].start >= windows[i].end) {
                    ctx.addIssue({ code: 'custom', path: ['weekly', day, i], message: 'O horário final deve ser posterior ao inicial.' });
                }
            }
        }
    });

const nullableTrimmed = (max: number, label: string) =>
    z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
        z.union([z.string().trim().max(max, `${label} deve ter no máximo ${max} caracteres.`), z.null()]).optional(),
    );

const nullableDailyLimit = (max: number) =>
    z
        .preprocess(
            (value) => (value === '' || value === null ? null : value),
            z.union([z.null(), z.coerce.number().int().min(0).max(max)]),
        )
        .optional();

export const updateWhatsappSessionSettingsSchema = z
    .object({
        dailyLimit: nullableDailyLimit(MAX_DAILY_MESSAGE_LIMIT),
        hourlyLimit: z.coerce.number().int().min(0).max(30).optional(),
        dailyRecommendationLimit: nullableDailyLimit(100),
        dailyRecallLimit: nullableDailyLimit(100),
        minDelaySeconds: z.coerce.number().int().min(5).max(3600).optional(),
        maxDelaySeconds: z.coerce.number().int().min(6).max(7200).optional(),
        batchPauseEveryMin: z.coerce.number().int().min(1).max(100).optional(),
        batchPauseEveryMax: z.coerce.number().int().min(1).max(100).optional(),
        batchPauseMinutesMin: z.coerce.number().int().min(1).max(120).optional(),
        batchPauseMinutesMax: z.coerce.number().int().min(1).max(120).optional(),
        businessHours: whatsappBusinessHoursSchema.optional(),
        footerText: nullableTrimmed(300, 'O rodapé'),
        clinicDisplayName: nullableTrimmed(120, 'O nome da clínica'),
        clinicContactPhone: nullableTrimmed(30, 'O telefone da clínica'),
        googleReviewUrl: z.preprocess(
            (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
            z
                .union([
                    z
                        .string()
                        .trim()
                        .max(500, 'O link de avaliação do Google deve ter no máximo 500 caracteres.')
                        .refine((value) => {
                            try {
                                const parsed = new URL(value);
                                return parsed.protocol === 'http:' || parsed.protocol === 'https:';
                            } catch {
                                return false;
                            }
                        }, 'Informe uma URL válida começando com http:// ou https:// (ex.: https://g.page/r/.../review).'),
                    z.null(),
                ])
                .optional(),
        ),
        passiveOptOutEnabled: z.boolean().optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const whatsappPauseSchema = z
    .object({
        reason: z.string().trim().max(300, 'O motivo deve ter no máximo 300 caracteres.').optional(),
    })
    .default({});

export const whatsappTemplateSlugSchema = z
    .string()
    .trim()
    .min(3, 'O slug deve ter no mínimo 3 caracteres.')
    .max(80, 'O slug deve ter no máximo 80 caracteres.')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens.');

const templateVariantSchema = z.string().trim().min(1, 'A variante não pode estar vazia.').max(700, 'A variante deve ter no máximo 700 caracteres.');

export const templateValidationBodySchema = z.object({
    variants: z.array(templateVariantSchema).max(10),
    guardianVariants: z.array(templateVariantSchema).max(10).optional(),
    emailSubject: nullableTrimmed(200, 'O assunto do e-mail'),
    emailHtmlBody: nullableTrimmed(20000, 'O corpo do e-mail'),
});

export const createWhatsappTemplateSchema = z.object({
    slug: whatsappTemplateSlugSchema,
    name: z.string().trim().min(3, 'O nome deve ter no mínimo 3 caracteres.').max(120, 'O nome deve ter no máximo 120 caracteres.'),
    category: z.enum(['alert', 'recommendation', 'recall']),
    variants: z.array(templateVariantSchema).min(2, 'Informe ao menos 2 variantes.').max(5, 'Informe no máximo 5 variantes.'),
    guardianVariants: z.array(templateVariantSchema).max(5).optional(),
    emailSubject: nullableTrimmed(200, 'O assunto do e-mail'),
    emailHtmlBody: nullableTrimmed(20000, 'O corpo do e-mail'),
    isActive: z.boolean().optional(),
});

export const updateWhatsappTemplateSchema = z
    .object({
        name: z.string().trim().min(3).max(120).optional(),
        category: z.enum(['alert', 'recommendation', 'recall']).optional(),
        variants: z.array(templateVariantSchema).min(2).max(5).optional(),
        guardianVariants: z.array(templateVariantSchema).max(5).optional(),
        emailSubject: nullableTrimmed(200, 'O assunto do e-mail'),
        emailHtmlBody: nullableTrimmed(20000, 'O corpo do e-mail'),
        isActive: z.boolean().optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const whatsappTemplatesListQuerySchema = z.object({
    category: z.enum(['alert', 'recommendation', 'recall']).optional(),
});

export const whatsappTemplatePreviewBodySchema = z.object({
    variables: z.record(z.string(), z.string().max(200)).optional(),
});

export const WHATSAPP_APPOINTMENT_TYPES = ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up'] as const;

const whatsappAutomationTriggerSchema = z.enum([
    'appointment_reminder_before',
    'appointment_completed_after',
    'appointment_created',
    'appointment_confirmation_before',
    'patient_birthday',
]);

export type WhatsappAutomationTriggerValue = z.infer<typeof whatsappAutomationTriggerSchema>;

const whatsappAutomationRuleFields = {
    name: z.string().trim().min(3, 'O nome deve ter no mínimo 3 caracteres.').max(120, 'O nome deve ter no máximo 120 caracteres.'),
    category: z.enum(['alert', 'recommendation']),
    trigger: whatsappAutomationTriggerSchema,
    offsetMinutes: z.coerce
        .number()
        .int('A antecedência deve ser um número inteiro de minutos.')
        .min(0, 'A antecedência não pode ser negativa.')
        .max(43_200, 'A antecedência máxima é de 30 dias (43200 minutos).'),
    templateId: z.uuid('Selecione um template válido.'),
    departmentIds: z.array(z.uuid('Departamento inválido.')).max(50).nullable().optional(),
    professionalIds: z.array(z.uuid('Profissional inválido.')).max(50).nullable().optional(),
    appointmentTypes: z.array(z.enum(WHATSAPP_APPOINTMENT_TYPES)).max(10).nullable().optional(),
    isActive: z.boolean().optional(),
};

export function getExpectedCategoryForTrigger(trigger: WhatsappAutomationTriggerValue): 'alert' | 'recommendation' {
    return trigger === 'appointment_completed_after' || trigger === 'patient_birthday' ? 'recommendation' : 'alert';
}

/** Regras de antecedência por gatilho (minutos). Retorna a mensagem de erro ou null quando válido. */
export function getRuleTriggerOffsetError(trigger: WhatsappAutomationTriggerValue, offsetMinutes: number): string | null {
    if (trigger === 'appointment_created') {
        return offsetMinutes === 0 ? null : 'O aviso de agendamento é enviado imediatamente após a criação da consulta; a antecedência deve ser 0.';
    }
    if (trigger === 'patient_birthday') {
        return offsetMinutes % 1440 === 0 ? null : 'Para aniversário, informe a antecedência em dias inteiros (0 a 30 dias).';
    }
    return offsetMinutes >= 1 ? null : 'A antecedência mínima é de 1 minuto.';
}

export const createWhatsappAutomationRuleSchema = z.object(whatsappAutomationRuleFields).superRefine((data, ctx) => {
    const expectedCategory = getExpectedCategoryForTrigger(data.trigger);
    if (data.category !== expectedCategory) {
        ctx.addIssue({
            code: 'custom',
            path: ['category'],
            message: `Regras com gatilho "${data.trigger}" devem usar a categoria "${expectedCategory}".`,
        });
    }
    const offsetError = getRuleTriggerOffsetError(data.trigger, data.offsetMinutes);
    if (offsetError) {
        ctx.addIssue({ code: 'custom', path: ['offsetMinutes'], message: offsetError });
    }
});

export const updateWhatsappAutomationRuleSchema = z
    .object({
        name: whatsappAutomationRuleFields.name.optional(),
        category: whatsappAutomationRuleFields.category.optional(),
        trigger: whatsappAutomationRuleFields.trigger.optional(),
        offsetMinutes: whatsappAutomationRuleFields.offsetMinutes.optional(),
        templateId: whatsappAutomationRuleFields.templateId.optional(),
        departmentIds: whatsappAutomationRuleFields.departmentIds,
        professionalIds: whatsappAutomationRuleFields.professionalIds,
        appointmentTypes: whatsappAutomationRuleFields.appointmentTypes,
        isActive: z.boolean().optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const whatsappTestMessageSchema = z.object({
    phone: z.string().trim().min(8, 'Informe um telefone com DDD.').max(30, 'Telefone inválido.'),
    message: z.string().trim().max(700, 'A mensagem de teste deve ter no máximo 700 caracteres.').optional(),
});

const whatsappCampaignFiltersSchema = z
    .object({
        inactiveDaysMin: z.coerce.number().int().min(0).max(3650).nullable().optional(),
        inactiveDaysMax: z.coerce.number().int().min(0).max(3650).nullable().optional(),
        departmentIds: z.array(z.uuid('Departamento inválido.')).max(50).nullable().optional(),
        professionalIds: z.array(z.uuid('Profissional inválido.')).max(50).nullable().optional(),
        coverageTypes: z
            .array(z.enum(['particular', 'convenio']))
            .max(2)
            .nullable()
            .optional(),
        excludeWithFutureAppointment: z.boolean().optional(),
    })
    .superRefine((data, ctx) => {
        const min = data.inactiveDaysMin ?? null;
        const max = data.inactiveDaysMax ?? null;
        if (min !== null && max !== null && min > max) {
            ctx.addIssue({
                code: 'custom',
                path: ['inactiveDaysMin'],
                message: 'A quantidade mínima de dias sem consulta não pode ser maior que a máxima.',
            });
        }
    });

export const whatsappCampaignEstimateSchema = z.object({
    category: z.enum(['recommendation', 'recall']),
    filters: whatsappCampaignFiltersSchema.default({}),
});

export const createWhatsappCampaignSchema = z.object({
    name: z.string().trim().min(3, 'O nome deve ter no mínimo 3 caracteres.').max(120, 'O nome deve ter no máximo 120 caracteres.'),
    category: z.enum(['recommendation', 'recall']),
    templateId: z.uuid('Selecione um template válido.'),
    filters: whatsappCampaignFiltersSchema.default({}),
    maxRecipients: z.coerce
        .number()
        .int('O limite de destinatários deve ser um número inteiro.')
        .min(1, 'O limite mínimo é 1 destinatário.')
        .max(300, 'O limite máximo é 300 destinatários.'),
});

export const updateWhatsappCampaignSchema = z
    .object({
        name: z.string().trim().min(3).max(120).optional(),
        templateId: z.uuid().optional(),
        filters: whatsappCampaignFiltersSchema.optional(),
        maxRecipients: z.coerce.number().int().min(1).max(300).optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

const WHATSAPP_OUTBOX_STATUS_VALUES = ['pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped'] as const;

const MAX_WHATSAPP_QUERY_SPAN_MS = 366 * 86_400_000;

function assertValidDateRange(data: { from?: Date; to?: Date }, ctx: z.RefinementCtx): void {
    if (data.from && data.to) {
        if (data.from.getTime() > data.to.getTime()) {
            ctx.addIssue({
                code: 'custom',
                path: ['from'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
            return;
        }
        if (data.to.getTime() - data.from.getTime() > MAX_WHATSAPP_QUERY_SPAN_MS) {
            ctx.addIssue({
                code: 'custom',
                path: ['to'],
                message: 'O período consultado não pode ultrapassar 366 dias.',
            });
        }
    }
}

export const whatsappMessagesListQuerySchema = createPaginationSchema(20, 50)
    .extend({
        status: z.enum(WHATSAPP_OUTBOX_STATUS_VALUES).optional(),
        category: z.enum(['alert', 'recommendation', 'recall']).optional(),
        patientId: z.uuid('Paciente inválido.').optional(),
        campaignId: z.uuid('Campanha inválida.').optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
    })
    .superRefine(assertValidDateRange);

export const whatsappMetricsSummaryQuerySchema = z
    .object({
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
    })
    .superRefine(assertValidDateRange);

export const WHATSAPP_AVAILABLE_TEMPLATE_VARIABLES = WHATSAPP_TEMPLATE_VARIABLES;

export type UpdateWhatsappSessionSettingsDTO = z.output<typeof updateWhatsappSessionSettingsSchema>;
export type WhatsappPauseDTO = z.output<typeof whatsappPauseSchema>;
export type CreateWhatsappTemplateDTO = z.output<typeof createWhatsappTemplateSchema>;
export type UpdateWhatsappTemplateDTO = z.output<typeof updateWhatsappTemplateSchema>;
export type WhatsappTemplatePreviewBodyDTO = z.output<typeof whatsappTemplatePreviewBodySchema>;
export type TemplateValidationBodyDTO = z.output<typeof templateValidationBodySchema>;
export type CreateWhatsappAutomationRuleDTO = z.output<typeof createWhatsappAutomationRuleSchema>;
export type UpdateWhatsappAutomationRuleDTO = z.output<typeof updateWhatsappAutomationRuleSchema>;
export type WhatsappTestMessageDTO = z.output<typeof whatsappTestMessageSchema>;
export type WhatsappCampaignEstimateDTO = z.output<typeof whatsappCampaignEstimateSchema>;
export type CreateWhatsappCampaignDTO = z.output<typeof createWhatsappCampaignSchema>;
export type UpdateWhatsappCampaignDTO = z.output<typeof updateWhatsappCampaignSchema>;
export type WhatsappMessagesListQuery = z.output<typeof whatsappMessagesListQuerySchema>;
export type WhatsappMetricsSummaryQuery = z.output<typeof whatsappMetricsSummaryQuerySchema>;
export type WhatsappTemplatesListQuery = z.output<typeof whatsappTemplatesListQuerySchema>;
