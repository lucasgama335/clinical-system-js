import { parseIsoCalendarDate } from '@/modules/patients/registration/patients.schemas';
import z from 'zod';

export const SERVICE_LOCATION_KINDS = [
    'office',
    'counter',
    'exam_room',
    'triage',
    'procedure_room',
] as const;

export const TV_PATIENT_DISPLAY_MODES = [
    'ticket_only',
    'initials',
    'first_name_initial',
    'full_name',
] as const;

export const TV_THEMES = ['light', 'dark'] as const;

export const QUEUE_TICKET_PRIORITIES = ['normal', 'priority', 'urgent'] as const;

export const QUEUE_TICKET_STATUSES = [
    'waiting',
    'called',
    'in_service',
    'completed',
    'no_show',
    'cancelled',
] as const;

export const QUEUE_TICKET_PATCHABLE_STATUSES = [
    'in_service',
    'completed',
    'no_show',
    'cancelled',
] as const;

const emptyStringToNull = (value: unknown): unknown => {
    if (typeof value === 'string' && value.trim() === '') {
        return null;
    }
    return value;
};

const optionalNullableTrimmedString = (maxLength: number, message: string) =>
    z.preprocess(
        emptyStringToNull,
        z.union([z.string().trim().max(maxLength, message), z.null()]).optional(),
    );

const optionalNullableUuid = (message: string) =>
    z.preprocess(emptyStringToNull, z.union([z.uuid(message), z.null()]).optional());

export const serviceLocationsListQuerySchema = z.object({
    onlyActive: z
        .preprocess((value) => {
            if (typeof value === 'string') {
                if (value === 'true') return true;
                if (value === 'false') return false;
            }
            return value;
        }, z.boolean().optional())
        .optional(),
});

export const serviceLocationCreateSchema = z.object({
    name: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres.').max(100, 'O nome deve ter no máximo 100 caracteres.'),
    code: z.preprocess(
        emptyStringToNull,
        z
            .union([
                z
                    .string()
                    .trim()
                    .max(30, 'O código deve ter no máximo 30 caracteres.')
                    .transform((value) => value.toUpperCase()),
                z.null(),
            ])
            .optional(),
    ),
    kind: z.enum(SERVICE_LOCATION_KINDS, { message: 'Tipo de local inválido.' }).default('office'),
    departmentId: optionalNullableUuid('Departamento inválido.'),
    isActive: z.boolean().default(true),
    displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const serviceLocationUpdateSchema = z
    .object({
        name: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres.').max(100, 'O nome deve ter no máximo 100 caracteres.').optional(),
        code: z.preprocess(
            emptyStringToNull,
            z
                .union([
                    z
                        .string()
                        .trim()
                        .max(30, 'O código deve ter no máximo 30 caracteres.')
                        .transform((value) => value.toUpperCase()),
                    z.null(),
                ])
                .optional(),
        ),
        kind: z.enum(SERVICE_LOCATION_KINDS, { message: 'Tipo de local inválido.' }).optional(),
        departmentId: optionalNullableUuid('Departamento inválido.'),
        isActive: z.boolean().optional(),
        displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const serviceLocationUserParamsSchema = z.object({
    userId: z.uuid('ID de usuário inválido.'),
});

export const serviceLocationUserLinkSchema = z.object({
    locationId: z.preprocess(emptyStringToNull, z.uuid('Local de atendimento inválido.').nullable()),
});

export const serviceLocationUserOptionsQuerySchema = z.object({
    search: z.string().trim().max(100, 'A busca deve ter no máximo 100 caracteres.').optional(),
});

export const tvDisplayCreateSchema = z.object({
    name: z.string().trim().min(2, 'O nome do painel deve ter no mínimo 2 caracteres.').max(100, 'O nome do painel deve ter no máximo 100 caracteres.'),
    description: optionalNullableTrimmedString(300, 'A descrição deve ter no máximo 300 caracteres.'),
    patientDisplayMode: z.enum(TV_PATIENT_DISPLAY_MODES, { message: 'Modo de exibição do paciente inválido.' }).default('ticket_only'),
    showProfessionalName: z.boolean().default(false),
    showUpcomingQueue: z.boolean().default(true),
    soundEnabled: z.boolean().default(true),
    ttsEnabled: z.boolean().default(false),
    theme: z.enum(TV_THEMES, { message: 'Tema inválido.' }).default('dark'),
    footerMessage: optionalNullableTrimmedString(240, 'A mensagem de rodapé deve ter no máximo 240 caracteres.'),
    isActive: z.boolean().default(true),
    departmentIds: z.array(z.uuid('Departamento inválido.')).max(100).default([]),
    locationIds: z.array(z.uuid('Local inválido.')).max(100).default([]),
});

export const tvDisplayUpdateSchema = z
    .object({
        name: z.string().trim().min(2, 'O nome do painel deve ter no mínimo 2 caracteres.').max(100, 'O nome do painel deve ter no máximo 100 caracteres.').optional(),
        description: optionalNullableTrimmedString(300, 'A descrição deve ter no máximo 300 caracteres.'),
        patientDisplayMode: z.enum(TV_PATIENT_DISPLAY_MODES, { message: 'Modo de exibição do paciente inválido.' }).optional(),
        showProfessionalName: z.boolean().optional(),
        showUpcomingQueue: z.boolean().optional(),
        soundEnabled: z.boolean().optional(),
        ttsEnabled: z.boolean().optional(),
        theme: z.enum(TV_THEMES, { message: 'Tema inválido.' }).optional(),
        footerMessage: optionalNullableTrimmedString(240, 'A mensagem de rodapé deve ter no máximo 240 caracteres.'),
        isActive: z.boolean().optional(),
        departmentIds: z.array(z.uuid('Departamento inválido.')).max(100).optional(),
        locationIds: z.array(z.uuid('Local inválido.')).max(100).optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const tvDisplayPairSchema = z.object({
    code: z
        .string()
        .trim()
        .transform((value) => value.replace(/\D/g, ''))
        .refine((digits) => digits.length === 6, 'Informe o código de 6 dígitos exibido na TV.')
        .transform((digits) => `${digits.slice(0, 3)}-${digits.slice(3)}`),
    label: z.preprocess(emptyStringToNull, z.union([z.string().trim().max(100, 'O apelido deve ter no máximo 100 caracteres.'), z.null()]).optional()),
});

export const tvDisplayDeviceParamsSchema = z.object({
    id: z.uuid('ID de painel inválido.'),
    deviceId: z.uuid('ID de dispositivo inválido.'),
});

export const tvPairingStatusParamsSchema = z.object({
    pairingId: z.uuid('ID de pareamento inválido.'),
});

export const queueTicketsListQuerySchema = z.object({
    clinicDate: z
        .string()
        .trim()
        .optional()
        .refine((value) => value === undefined || parseIsoCalendarDate(value) !== null, 'clinicDate deve estar no formato YYYY-MM-DD.'),
    status: z.enum(QUEUE_TICKET_STATUSES, { message: 'Situação de senha inválida.' }).optional(),
    departmentId: z.uuid('departmentId inválido.').optional(),
    professionalId: z.uuid('professionalId inválido.').optional(),
});

export const queueTicketCreateSchema = z
    .object({
        appointmentId: optionalNullableUuid('Agendamento inválido.'),
        patientId: optionalNullableUuid('Paciente inválido.'),
        patientName: optionalNullableTrimmedString(180, 'O nome do paciente deve ter no máximo 180 caracteres.'),
        priority: z.enum(QUEUE_TICKET_PRIORITIES, { message: 'Prioridade inválida.' }).default('normal'),
        departmentId: optionalNullableUuid('Departamento inválido.'),
        professionalId: optionalNullableUuid('Profissional inválido.'),
    })
    .default({ priority: 'normal' });

export const queueTicketCallSchema = z.object({
    locationId: z.uuid('Selecione uma sala ou guichê válido.'),
});

export const queueTicketStatusSchema = z
    .object({
        status: z.enum(QUEUE_TICKET_PATCHABLE_STATUSES, { message: 'Situação de senha inválida.' }).optional(),
        priority: z.enum(QUEUE_TICKET_PRIORITIES, { message: 'Prioridade inválida.' }).optional(),
    })
    .refine((data) => Boolean(data.status || data.priority), {
        message: 'Informe o novo status ou a prioridade.',
    });

export type ServiceLocationsListQuery = z.infer<typeof serviceLocationsListQuerySchema>;
export type ServiceLocationCreateDTO = z.infer<typeof serviceLocationCreateSchema>;
export type ServiceLocationUpdateDTO = z.infer<typeof serviceLocationUpdateSchema>;
export type ServiceLocationUserParamsDTO = z.infer<typeof serviceLocationUserParamsSchema>;
export type ServiceLocationUserLinkDTO = z.infer<typeof serviceLocationUserLinkSchema>;
export type ServiceLocationUserOptionsQuery = z.infer<typeof serviceLocationUserOptionsQuerySchema>;
export type TvDisplayCreateDTO = z.infer<typeof tvDisplayCreateSchema>;
export type TvDisplayUpdateDTO = z.infer<typeof tvDisplayUpdateSchema>;
export type TvDisplayPairDTO = z.infer<typeof tvDisplayPairSchema>;
export type QueueTicketsListQuery = z.infer<typeof queueTicketsListQuerySchema>;
export type QueueTicketCreateDTO = z.infer<typeof queueTicketCreateSchema>;
export type QueueTicketCallDTO = z.infer<typeof queueTicketCallSchema>;
export type QueueTicketStatusDTO = z.infer<typeof queueTicketStatusSchema>;
