import { z } from 'zod';

const serviceLocationKindSchema = z.enum([
    'office',
    'counter',
    'exam_room',
    'triage',
    'procedure_room',
]);
const tvPatientDisplayModeSchema = z.enum([
    'ticket_only',
    'initials',
    'first_name_initial',
    'full_name',
]);
const tvThemeSchema = z.enum(['light', 'dark']);
const queueTicketPrioritySchema = z.enum(['normal', 'priority', 'urgent']);
const queueTicketStatusSchema = z.enum([
    'waiting',
    'called',
    'in_service',
    'completed',
    'no_show',
    'cancelled',
]);

export const serviceLocationLinkedUserSchema = z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
});

export const serviceLocationResponseSchema = z.object({
    id: z.string(),
    name: z.string(),
    code: z.string().nullable(),
    kind: serviceLocationKindSchema,
    departmentId: z.string().nullable(),
    departmentName: z.string().nullable(),
    isActive: z.boolean(),
    displayOrder: z.number(),
    linkedUsers: z
        .array(serviceLocationLinkedUserSchema)
        .optional()
        .transform((value) => value ?? []),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const serviceLocationsListResponseSchema = z.object({
    locations: z.array(serviceLocationResponseSchema),
});

export const serviceLocationMutationResponseSchema = z.object({
    location: serviceLocationResponseSchema,
});

export const serviceLocationMyLinkResponseSchema = z.object({
    locationId: z.string().nullable(),
});

export const serviceLocationUserOptionSchema = z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    linkedLocationId: z.string().nullable(),
    linkedLocationName: z.string().nullable(),
});

export const serviceLocationUserOptionsResponseSchema = z.object({
    users: z.array(serviceLocationUserOptionSchema),
});

export const tvDisplayResponseSchema = z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    patientDisplayMode: tvPatientDisplayModeSchema,
    showProfessionalName: z.boolean(),
    showUpcomingQueue: z.boolean(),
    soundEnabled: z.boolean(),
    ttsEnabled: z.boolean(),
    theme: tvThemeSchema,
    footerMessage: z.string().nullable(),
    isActive: z.boolean(),
    departmentIds: z.array(z.string()),
    locationIds: z.array(z.string()),
    activeDevicesCount: z.number(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const tvDisplaysListResponseSchema = z.object({
    displays: z.array(tvDisplayResponseSchema),
});

export const tvDisplayMutationResponseSchema = z.object({
    display: tvDisplayResponseSchema,
});

export const tvDisplayDeviceSchema = z.object({
    id: z.string(),
    tvDisplayId: z.string(),
    label: z.string().nullable(),
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
    lastSeenAt: z.string().nullable(),
    revokedAt: z.string().nullable(),
    pairedById: z.string().nullable(),
    pairedByName: z.string().nullable(),
    createdAt: z.string(),
});

export const tvDisplayDevicesResponseSchema = z.object({
    devices: z.array(tvDisplayDeviceSchema),
});

export const queueTicketResponseSchema = z.object({
    id: z.string(),
    clinicDate: z.string(),
    prefix: z.string(),
    sequenceNumber: z.number(),
    ticketCode: z.string(),
    priority: queueTicketPrioritySchema,
    status: queueTicketStatusSchema,
    appointmentId: z.string().nullable(),
    patientId: z.string().nullable(),
    patientNameSnapshot: z.string().nullable(),
    professionalId: z.string().nullable(),
    professionalNameSnapshot: z.string().nullable(),
    departmentId: z.string().nullable(),
    departmentNameSnapshot: z.string().nullable(),
    locationId: z.string().nullable(),
    locationNameSnapshot: z.string().nullable(),
    callCount: z.number(),
    calledAt: z.string().nullable(),
    lastCalledAt: z.string().nullable(),
    inServiceAt: z.string().nullable(),
    finishedAt: z.string().nullable(),
    lastCalledById: z.string().nullable(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const queueTicketsResponseSchema = z.object({
    clinicDate: z.string(),
    tickets: z.array(queueTicketResponseSchema),
});

export const queueTicketMutationResponseSchema = z.object({
    ticket: queueTicketResponseSchema,
});

export const tvPairingRequestSchema = z.object({
    pairingId: z.string(),
    pairingCode: z.string(),
    expiresAt: z.string(),
});

export const tvPairingStatusSchema = z.object({
    status: z.enum(['pending', 'approved', 'expired']),
});

const tvPanelCallItemSchema = z.object({
    id: z.string(),
    ticketCode: z.string(),
    priority: queueTicketPrioritySchema,
    patientLabel: z.string().nullable(),
    locationName: z.string().nullable(),
    professionalName: z.string().nullable(),
    callCount: z.number(),
    calledAt: z.string(),
    isRecall: z.boolean(),
});

export const tvPanelSnapshotSchema = z.object({
    panel: z.object({
        id: z.string(),
        name: z.string(),
        patientDisplayMode: tvPatientDisplayModeSchema,
        showProfessionalName: z.boolean(),
        showUpcomingQueue: z.boolean(),
        soundEnabled: z.boolean(),
        ttsEnabled: z.boolean(),
        theme: tvThemeSchema,
        footerMessage: z.string().nullable(),
        isActive: z.boolean(),
    }),
    clinicDate: z.string(),
    serverTime: z.string(),
    currentCall: tvPanelCallItemSchema.nullable(),
    recentCalls: z.array(tvPanelCallItemSchema),
    upcomingQueue: z.array(
        z.object({
            id: z.string(),
            ticketCode: z.string(),
            priority: queueTicketPrioritySchema,
            patientLabel: z.string().nullable(),
        }),
    ),
});
