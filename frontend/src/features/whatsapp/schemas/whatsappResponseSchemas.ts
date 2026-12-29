import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const whatsappSessionStatusSchema = z.enum([
    'disconnected',
    'initializing',
    'qr_ready',
    'authenticated',
    'ready',
    'paused',
    'error',
]);

export const whatsappDesiredStateSchema = z.enum(['running', 'paused', 'logged_out']);

export const whatsappCategoryTotalsSchema = z.object({
    alert: z.number(),
    recommendation: z.number(),
    recall: z.number(),
});

export const whatsappBusinessHoursSchema = z.object({
    timezone: z.string(),
    weekly: z.record(
        z.string(),
        z.array(
            z.object({
                start: z.string(),
                end: z.string(),
            }),
        ),
    ),
    holidays: z.array(z.string()),
});

export const whatsappSessionViewSchema = z.object({
    status: whatsappSessionStatusSchema,
    desiredState: whatsappDesiredStateSchema,
    qrCode: z.string().nullable(),
    qrExpiresAt: z.string().nullable(),
    connectedPhoneLast4: z.string().nullable(),
    workerOnline: z.boolean(),
    lastHeartbeatAt: z.string().nullable(),
    pausedReason: z.string().nullable(),
    pausedAt: z.string().nullable(),
    consecutiveFailures: z.number(),
    limits: z.object({
        daily: z.number().nullable(),
        hourly: z.number(),
        recommendation: z.number().nullable(),
        recall: z.number().nullable(),
        maxDaily: z.number(),
    }),
    usage: z.object({
        today: z.number(),
        thisHour: z.number(),
        todayByCategory: whatsappCategoryTotalsSchema,
    }),
    pacing: z.object({
        minDelaySeconds: z.number(),
        maxDelaySeconds: z.number(),
        batchPauseEveryMin: z.number(),
        batchPauseEveryMax: z.number(),
        batchPauseMinutesMin: z.number(),
        batchPauseMinutesMax: z.number(),
    }),
    settings: z.object({
        businessHours: whatsappBusinessHoursSchema,
        footerText: z.string().nullable(),
        clinicDisplayName: z.string().nullable(),
        clinicContactPhone: z.string().nullable(),
        googleReviewUrl: z.string().nullable(),
        passiveOptOutEnabled: z.boolean(),
    }),
    withinBusinessHours: z.boolean(),
    nextWindowStartsAt: z.string().nullable(),
    updatedAt: z.string(),
});

export const whatsappConnectionStatusResponseSchema = z.object({
    connected: z.boolean(),
    status: whatsappSessionStatusSchema,
    desiredState: whatsappDesiredStateSchema,
    phoneLast4: z.string().nullable(),
    workerOnline: z.boolean(),
    pausedAt: z.string().nullable(),
    pausedReason: z.string().nullable(),
    updatedAt: z.string(),
});

export const whatsappMessageCategorySchema = z.enum(['alert', 'recommendation', 'recall']);

export const whatsappTemplateSchema = z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    category: whatsappMessageCategorySchema,
    variants: z.array(z.string()),
    guardianVariants: z.array(z.string()),
    emailSubject: z.string().nullable(),
    emailHtmlBody: z.string().nullable(),
    isActive: z.boolean(),
    isSystem: z.boolean(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const whatsappTemplatesResponseSchema = z.object({
    templates: z.array(whatsappTemplateSchema),
});

export const whatsappAppointmentTypeSchema = z.enum([
    'consultation',
    'follow_up',
    'evaluation',
    'procedure',
    'exam',
    'overbooking',
    'authorized_follow_up',
]);

export const whatsappAutomationTriggerSchema = z.enum([
    'appointment_reminder_before',
    'appointment_completed_after',
    'appointment_created',
    'appointment_confirmation_before',
    'patient_birthday',
]);

export const whatsappAutomationRuleSchema = z.object({
    id: z.string(),
    name: z.string(),
    category: z.enum(['alert', 'recommendation']),
    trigger: whatsappAutomationTriggerSchema,
    offsetMinutes: z.number().int(),
    templateId: z.string(),
    departmentIds: z.array(z.string()).nullable(),
    professionalIds: z.array(z.string()).nullable().optional(),
    appointmentTypes: z.array(whatsappAppointmentTypeSchema).nullable(),
    isActive: z.boolean(),
    isSystem: z.boolean(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const whatsappAutomationRulesResponseSchema = z.object({
    rules: z.array(whatsappAutomationRuleSchema),
});

export const whatsappFilterOptionsResponseSchema = z.object({
    departments: z.array(z.object({ id: z.string(), name: z.string() })),
    professionals: z.array(z.object({ id: z.string(), name: z.string() })),
});

export const whatsappAutomationRuleResponseSchema = z.object({
    rule: whatsappAutomationRuleSchema,
});

export const whatsappTestMessageResponseSchema = z.object({
    message: z.object({
        id: z.string(),
        status: z.string(),
        scheduledFor: z.string(),
    }),
});

export const whatsappTemplateValidationResponseSchema = z.object({
    errors: z.array(z.string()),
    warnings: z.array(z.string()),
});

export const whatsappTemplatePreviewResponseSchema = z.object({
    template: whatsappTemplateSchema,
    preview: z.object({
        whatsappVariants: z.array(z.string()),
        guardianVariants: z.array(z.string()),
        emailSubject: z.string().nullable(),
        emailHtmlBody: z.string().nullable(),
        emailHtml: z.string().nullable(),
    }),
});

export const whatsappCampaignFiltersSchema = z.object({
    inactiveDaysMin: z.number().nullable().optional(),
    inactiveDaysMax: z.number().nullable().optional(),
    departmentIds: z.array(z.string()).nullable().optional(),
    professionalIds: z.array(z.string()).nullable().optional(),
    coverageTypes: z
        .array(z.enum(['particular', 'convenio']))
        .nullable()
        .optional(),
    excludeWithFutureAppointment: z.boolean().optional(),
});

export const whatsappCampaignStatsSchema = z.object({
    pending: z.number(),
    processing: z.number(),
    sent: z.number(),
    delivered: z.number(),
    read: z.number(),
    failed: z.number(),
    dead: z.number(),
    cancelled: z.number(),
    skipped: z.number(),
    total: z.number(),
    unfinished: z.number(),
});

export const whatsappCampaignStatusSchema = z.enum([
    'draft',
    'running',
    'paused',
    'completed',
    'cancelled',
]);

export const whatsappCampaignSchema = z.object({
    id: z.string(),
    name: z.string(),
    category: z.enum(['recommendation', 'recall']),
    templateId: z.string(),
    filters: whatsappCampaignFiltersSchema,
    status: whatsappCampaignStatusSchema,
    maxRecipients: z.number(),
    totalTargeted: z.number(),
    enqueuedCount: z.number(),
    sentCount: z.number(),
    deliveredCount: z.number(),
    readCount: z.number(),
    failedCount: z.number(),
    skippedCount: z.number(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    startedAt: z.string().nullable(),
    completedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    stats: whatsappCampaignStatsSchema,
});

export const whatsappCampaignsResponseSchema = z.object({
    campaigns: z.array(whatsappCampaignSchema),
});

export const whatsappCampaignResponseSchema = z.object({
    campaign: whatsappCampaignSchema,
});

export const whatsappCampaignExcludedSchema = z.object({
    noOptIn: z.number(),
    optedOut: z.number(),
    noWhatsappAccount: z.number(),
    invalidPhone: z.number(),
    fatigueCooldown: z.number(),
    ignoredRecallsLimit: z.number(),
    hasFutureAppointment: z.number(),
});

export const whatsappCampaignEstimateResponseSchema = z.object({
    eligible: z.number(),
    excluded: whatsappCampaignExcludedSchema,
    estimatedDays: z.number(),
    dailyLimit: z.number().nullable(),
});

export const whatsappOutboxStatusSchema = z.enum([
    'pending',
    'processing',
    'sent',
    'delivered',
    'read',
    'failed',
    'dead',
    'cancelled',
    'skipped',
]);

export const whatsappMessageItemSchema = z.object({
    id: z.string(),
    patientId: z.string().nullable(),
    patientName: z.string().nullable(),
    campaignId: z.string().nullable(),
    appointmentId: z.string().nullable(),
    category: whatsappMessageCategorySchema,
    status: whatsappOutboxStatusSchema,
    recipientType: z.string(),
    recipientPhoneLast4: z.string().nullable(),
    templateSlug: z.string().nullable(),
    templateName: z.string().nullable(),
    scheduledFor: z.string(),
    sentAt: z.string().nullable(),
    deliveredAt: z.string().nullable(),
    readAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    skipReason: z.string().nullable(),
    lastError: z.string().nullable(),
    fallbackEmailEnqueuedAt: z.string().nullable(),
    fallbackEmailReason: z.string().nullable(),
    attempts: z.number(),
});

export const whatsappMessagesResponseSchema = z.object({
    messages: z.array(whatsappMessageItemSchema),
    meta: paginationMetaSchema,
});

export const whatsappMetricsSummarySchema = z.object({
    from: z.string(),
    to: z.string(),
    total: z.number(),
    byStatus: z.record(z.string(), z.number()),
    byCategory: z.object({ alert: z.number(), recommendation: z.number(), recall: z.number() }),
    sentTotal: z.number(),
    deliveredTotal: z.number(),
    readTotal: z.number(),
    failedTotal: z.number(),
    skippedTotal: z.number(),
    pendingTotal: z.number(),
    deliveryRate: z.number(),
    readRate: z.number(),
    fallbackEmails: z.number(),
    skipReasons: z.array(z.object({ reason: z.string(), total: z.number() })),
});

export const patientCommunicationConsentPolicySchema = z.object({
    version: z.string(),
    title: z.string(),
    summary: z.string(),
    content: z.string(),
    effectiveAt: z.string(),
});

export const patientCommunicationConsentPolicyResponseSchema = z.object({
    policy: patientCommunicationConsentPolicySchema,
});

export type WhatsappSessionView = z.infer<typeof whatsappSessionViewSchema>;
export type WhatsappConnectionStatus = z.infer<typeof whatsappConnectionStatusResponseSchema>;
export type WhatsappSessionStatus = z.infer<typeof whatsappSessionStatusSchema>;
export type WhatsappBusinessHours = z.infer<typeof whatsappBusinessHoursSchema>;
export type WhatsappTemplate = z.infer<typeof whatsappTemplateSchema>;
export type WhatsappAutomationRule = z.infer<typeof whatsappAutomationRuleSchema>;
export type WhatsappAutomationTrigger = z.infer<typeof whatsappAutomationTriggerSchema>;
export type WhatsappAppointmentType = z.infer<typeof whatsappAppointmentTypeSchema>;
export type WhatsappTemplateValidation = z.infer<typeof whatsappTemplateValidationResponseSchema>;
export type WhatsappTemplatePreview = z.infer<typeof whatsappTemplatePreviewResponseSchema>;
export type WhatsappCampaign = z.infer<typeof whatsappCampaignSchema>;
export type WhatsappCampaignFilters = z.infer<typeof whatsappCampaignFiltersSchema>;
export type WhatsappCampaignStatus = z.infer<typeof whatsappCampaignStatusSchema>;
export type WhatsappCampaignEstimate = z.infer<typeof whatsappCampaignEstimateResponseSchema>;
export type WhatsappMessageItem = z.infer<typeof whatsappMessageItemSchema>;
export type WhatsappOutboxStatus = z.infer<typeof whatsappOutboxStatusSchema>;
export type WhatsappMetricsSummary = z.infer<typeof whatsappMetricsSummarySchema>;
export type WhatsappFilterOptions = z.infer<typeof whatsappFilterOptionsResponseSchema>;
export type WhatsappFilterOption = WhatsappFilterOptions['departments'][number];
export type PatientCommunicationConsentPolicy = z.infer<
    typeof patientCommunicationConsentPolicySchema
>;
