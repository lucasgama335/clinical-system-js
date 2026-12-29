import { z } from 'zod';

export const dentalFollowupStageSchema = z.enum(['pre_lab', 'sent', 'lab', 'scheduled', 'done']);

export const dentalLabelSchema = z.object({
    id: z.string(),
    name: z.string(),
    color: z.string(),
    usageCount: z.number().optional(),
});

export const dentalLaboratorySchema = z.object({
    id: z.string(),
    name: z.string(),
    whatsappPhone: z.string(),
    usageCount: z.number().optional(),
});

export const dentalFollowupServiceOptionSchema = z.object({
    id: z.string(),
    name: z.string(),
    category: z.string(),
    cashPriceCents: z.number(),
    installmentPriceCents: z.number(),
    defaultMaterialCostCents: z.number(),
});

export const dentalFollowupProfessionalOptionSchema = z.object({
    id: z.string(),
    name: z.string(),
});

export const dentalFollowupOptionsSchema = z.object({
    professionals: z.array(dentalFollowupProfessionalOptionSchema),
    services: z.array(dentalFollowupServiceOptionSchema),
    laboratories: z.array(dentalLaboratorySchema),
    labels: z.array(dentalLabelSchema),
});

export const dentalFollowupStageCountsSchema = z.object({
    pre_lab: z.number(),
    sent: z.number(),
    lab: z.number(),
    scheduled: z.number(),
    done: z.number(),
});

export const dentalFollowupProfessionalSummarySchema = z.object({
    total: z.number(),
    inProgress: z.number(),
    completed: z.number(),
    countsByStage: dentalFollowupStageCountsSchema,
});

export const dentalFollowupProfessionalSummaryResponseSchema = z.object({
    summary: dentalFollowupProfessionalSummarySchema,
});

export const dentalFollowupSummarySchema = z.object({
    id: z.string(),
    patientId: z.string().nullable(),
    patientName: z.string(),
    professionalId: z.string().nullable(),
    professionalName: z.string(),
    serviceId: z.string().nullable(),
    serviceName: z.string(),
    description: z.string(),
    stage: dentalFollowupStageSchema,
    label: dentalLabelSchema.nullable(),
    toothCodes: z.array(z.string()),
    regions: z.array(z.string()),
    color: z.string().nullable(),
    laboratory: dentalLaboratorySchema.nullable(),
    sentDate: z.string().nullable(),
    deliveryDueDate: z.string().nullable(),
    isOverdue: z.boolean(),
    hasAppointment: z.boolean(),
    hasFinancialOrder: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const dentalFollowupNoteSchema = z.object({
    id: z.string(),
    authorId: z.string().nullable(),
    authorName: z.string(),
    content: z.string(),
    createdAt: z.string(),
});

export const dentalFollowupHistoryChangeSchema = z.object({
    field: z.string(),
    label: z.string(),
    from: z.string().nullable(),
    to: z.string().nullable(),
});

export const dentalFollowupHistorySchema = z.object({
    id: z.string(),
    actorId: z.string().nullable(),
    actorName: z.string(),
    action: z.enum([
        'created',
        'stage_changed',
        'details_updated',
        'appointment_linked',
        'financial_order_linked',
    ]),
    fromStage: dentalFollowupStageSchema.nullable(),
    toStage: dentalFollowupStageSchema.nullable(),
    metadata: z.object({
        changes: z.array(dentalFollowupHistoryChangeSchema).optional(),
        appointment: z
            .object({
                id: z.string(),
                startsAt: z.string().nullable().optional(),
                endsAt: z.string().nullable().optional(),
                status: z.string().nullable().optional(),
                professionalName: z.string().nullable().optional(),
            })
            .optional(),
        financialOrder: z
            .object({
                id: z.string(),
                status: z.string().nullable().optional(),
                totalCents: z.number().nullable().optional(),
                totalPaidCents: z.number().nullable().optional(),
            })
            .optional(),
    }),
    createdAt: z.string(),
});

export const dentalFollowupAppointmentSchema = z.object({
    id: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    status: z.string(),
    type: z.string(),
    professionalName: z.string(),
});

export const dentalFollowupFinancialOrderSchema = z.object({
    id: z.string(),
    status: z.string(),
    totalCents: z.number(),
    totalPaidCents: z.number(),
});

export const dentalFollowupDetailSchema = dentalFollowupSummarySchema.extend({
    labInstructions: z.string().nullable(),
    appointment: dentalFollowupAppointmentSchema.nullable(),
    financialOrder: dentalFollowupFinancialOrderSchema.nullable(),
    notes: z.array(dentalFollowupNoteSchema),
    history: z.array(dentalFollowupHistorySchema),
});

export const dentalFollowupBoardResponseSchema = z.object({
    cases: z.array(dentalFollowupSummarySchema),
});

export const unapprovedDentalBudgetItemSchema = z.object({
    id: z.string(),
    serviceId: z.string().nullable(),
    serviceName: z.string(),
    professionalName: z.string(),
    toothCodes: z.array(z.string()),
    regions: z.array(z.string()),
});

export const unapprovedDentalBudgetSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    patientName: z.string(),
    number: z.number(),
    description: z.string(),
    issueDate: z.string(),
    dueDate: z.string().nullable(),
    responsibleProfessionalName: z.string(),
    totalCents: z.number(),
    discountCents: z.number(),
    itemsCount: z.number(),
    dentalItemsCount: z.number(),
    dentalItems: z.array(unapprovedDentalBudgetItemSchema),
    capabilities: z.object({
        canView: z.boolean(),
        canManage: z.boolean(),
    }),
    canApprove: z.boolean(),
});

export const unapprovedDentalBudgetsResponseSchema = z.object({
    budgets: z.array(unapprovedDentalBudgetSchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const dentalFollowupDetailResponseSchema = z.object({
    case: dentalFollowupDetailSchema,
});

export const dentalFollowupSummaryResponseSchema = z.object({
    case: dentalFollowupSummarySchema,
});

export const dentalFollowupNoteResponseSchema = z.object({
    note: dentalFollowupNoteSchema,
});

export const dentalLabelResponseSchema = z.object({
    label: dentalLabelSchema,
});

export const dentalLaboratoryResponseSchema = z.object({
    laboratory: dentalLaboratorySchema,
});
