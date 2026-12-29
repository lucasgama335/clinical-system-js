import { z } from 'zod';

export const appointmentStatusSchema = z.enum([
    'scheduled',
    'rescheduled',
    'confirmed',
    'waiting_room',
    'in_progress',
    'completed',
    'cancelled',
    'no_show',
    'waitlist',
]);

export const appointmentTypeSchema = z.enum([
    'consultation',
    'follow_up',
    'evaluation',
    'procedure',
    'exam',
    'overbooking',
    'authorized_follow_up',
]);

export const appointmentGrantAccessLevelSchema = z.enum(['read', 'manage']);
export const appointmentVisibilityScopeSchema = z.enum(['none', 'own', 'all']);

export const appointmentQueuePrioritySchema = z.enum(['normal', 'priority', 'urgent']);
export const appointmentQueueTicketStatusSchema = z.enum([
    'waiting',
    'called',
    'in_service',
    'completed',
    'no_show',
    'cancelled',
]);

export const appointmentQueueTicketSummarySchema = z.object({
    id: z.string(),
    ticketCode: z.string(),
    priority: appointmentQueuePrioritySchema,
    status: appointmentQueueTicketStatusSchema,
    callCount: z.number(),
    locationName: z.string().nullable(),
});

export const apiAppointmentSchema = z.object({
    id: z.string(),
    patientId: z.string().nullable(),
    patientName: z.string(),
    patientAvatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    professionalId: z.string().nullable(),
    professionalName: z.string(),
    professionalAvatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    departmentId: z.string().nullable(),
    departmentName: z.string().nullable(),
    date: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    type: appointmentTypeSchema,
    status: appointmentStatusSchema,
    waitingRoomAt: z.string().nullable(),
    inProgressAt: z.string().nullable(),
    completedAt: z.string().nullable(),
    attendanceDurationSeconds: z.number().int().nonnegative().nullable(),
    examDeliveryForecastDate: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    notes: z.string().nullable(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    queueTicket: appointmentQueueTicketSummarySchema
        .nullable()
        .optional()
        .transform((value) => value ?? null),
});

export const linkedPatientSummarySchema = z.object({
    id: z.string(),
    avatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    displayName: z.string(),
    phone: z.string(),
    cpf: z.string(),
    coverageType: z.enum(['particular', 'convenio']),
    insuranceName: z.string().nullable(),
    insurancePlan: z.string().nullable(),
    administrativeNotes: z.string().nullable(),
});

export const apiAppointmentDetailSchema = apiAppointmentSchema.extend({
    linkedPatient: linkedPatientSummarySchema.nullable(),
});

export const apiAppointmentConflictSchema = z.object({
    id: z.string(),
    patientName: z.string(),
    date: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    type: appointmentTypeSchema,
    status: appointmentStatusSchema,
});

export const appointmentProfessionalOptionSchema = z.object({
    id: z.string(),
    avatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    name: z.string(),
    subtitle: z.string().nullable(),
    accessLevel: appointmentGrantAccessLevelSchema,
    canCreate: z.boolean(),
    canUpdate: z.boolean(),
    canDelete: z.boolean(),
});

export const appointmentAccessResponseSchema = z.object({
    canAccess: z.boolean(),
    visibilityScope: appointmentVisibilityScopeSchema,
    hasActiveGrants: z.boolean(),
});

export const apiAppointmentGrantSchema = z.object({
    id: z.string(),
    grantee: z.object({ id: z.string(), name: z.string() }),
    targetProfessional: z.object({ id: z.string(), name: z.string() }),
    accessLevel: appointmentGrantAccessLevelSchema,
    expiresAt: z.string().nullable(),
    reason: z.string().nullable(),
    grantedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    createdAt: z.string(),
});

export const appointmentGrantsListResponseSchema = z.object({
    grants: z.array(apiAppointmentGrantSchema),
});

export const appointmentGrantResponseSchema = z.object({
    grant: apiAppointmentGrantSchema,
});

export const appointmentsListResponseSchema = z.object({
    appointments: z.array(apiAppointmentSchema),
    meta: z.object({
        total: z.number(),
        truncated: z.boolean().optional().default(false),
        visibilityScope: appointmentVisibilityScopeSchema,
        hasActiveGrants: z.boolean().optional().default(false),
    }),
});

export const appointmentsSummaryResponseSchema = z.object({
    countByDate: z.record(z.string(), z.number()),
    countByProfessional: z.record(z.string(), z.number()),
    countByStatus: z.object({
        all: z.number(),
        scheduled: z.number(),
        rescheduled: z.number(),
        confirmed: z.number(),
        waiting_room: z.number(),
        in_progress: z.number(),
        completed: z.number(),
        cancelled: z.number(),
        no_show: z.number(),
        waitlist: z.number(),
    }),
    dailySummary: z.object({
        totalActive: z.number(),
        scheduledCount: z.number(),
        rescheduledCount: z.number(),
        confirmedCount: z.number(),
        waitingRoomCount: z.number(),
        inProgressCount: z.number(),
        completedCount: z.number(),
        noShowCount: z.number(),
        waitlistCount: z.number(),
        nextPending: apiAppointmentSchema.nullable(),
    }),
    meta: z.object({
        visibilityScope: appointmentVisibilityScopeSchema,
        hasActiveGrants: z.boolean().optional().default(false),
    }),
});

export const appointmentProfessionalsResponseSchema = z.object({
    professionals: z.array(appointmentProfessionalOptionSchema),
});

export const appointmentConflictsResponseSchema = z.object({
    conflicts: z.array(apiAppointmentConflictSchema),
});

export const appointmentDetailResponseSchema = z.object({
    appointment: apiAppointmentDetailSchema,
});

export const appointmentMutationResponseSchema = z.object({
    appointment: apiAppointmentSchema,
});

export const activeAttendanceResponseSchema = z.object({
    appointment: apiAppointmentSchema.nullable(),
    canComplete: z.boolean(),
});

export const waitingQueueResponseSchema = z.object({
    items: z.array(apiAppointmentSchema),
    isMultiSchedule: z.boolean(),
});

export const appointmentWhatsappConfirmationPreviewResponseSchema = z.object({
    preview: z.object({
        appointmentId: z.string(),
        patientName: z.string(),
        recipientName: z.string(),
        recipientType: z.enum(['patient', 'guardian']),
        phoneLast4: z.string().nullable(),
        message: z.string(),
        link: z.string(),
        waMeUrl: z.string(),
        withinBusinessHours: z.boolean(),
        nextWindowStartsAt: z.string().nullable(),
        expiresAt: z.string(),
        templateSlug: z.string().nullable(),
    }),
});

export const appointmentWhatsappConfirmationSendResponseSchema = z.object({
    message: z.object({
        id: z.string(),
        status: z.string(),
        scheduledFor: z.string(),
        link: z.string(),
        expiresAt: z.string(),
    }),
});

export type AppointmentWhatsappConfirmationPreview = z.infer<
    typeof appointmentWhatsappConfirmationPreviewResponseSchema
>['preview'];
