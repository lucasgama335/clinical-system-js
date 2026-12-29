import { capitalizeWords } from '@/common/utils/capitalize-words';
import { CLINIC_TIMEZONE, createQueryDateSchema, parseIsoCalendarDate, parseStrictIsoTimestamp } from '@/modules/patients/registration/patients.schemas';
import z from 'zod';

export const APPOINTMENT_STATUS_VALUES = ['scheduled', 'rescheduled', 'confirmed', 'waiting_room', 'in_progress', 'completed', 'cancelled', 'no_show', 'waitlist'] as const;

export const APPOINTMENT_TYPE_VALUES = ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up'] as const;

const MIN_APPOINTMENT_DURATION_MINUTES = 5;
const MAX_APPOINTMENT_DURATION_MINUTES = 12 * 60;
const MAX_QUERY_RANGE_DAYS = 45;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const clinicTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: CLINIC_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

export function toClinicIsoDate(date: Date): string {
    return clinicDateFormatter.format(date);
}

export function toClinicTimeHHmm(date: Date): string {
    return clinicTimeFormatter.format(date);
}

export function clinicDateBoundaryToDate(isoDate: string, boundary: 'start' | 'end'): Date {
    const suffix = boundary === 'start' ? 'T00:00:00.000-03:00' : 'T23:59:59.999-03:00';
    return new Date(`${isoDate}${suffix}`);
}

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const strictTimestampField = (label: string) =>
    z.union(
        [
            z.date(),
            z
                .string()
                .trim()
                .min(1, `${label} é obrigatório.`)
                .refine((val) => parseStrictIsoTimestamp(val) !== null, `${label} deve ser uma data/hora ISO 8601 válida.`)
                .transform((val) => parseStrictIsoTimestamp(val)!),
        ],
        { error: `${label} deve ser uma data/hora ISO 8601 válida.` },
    );

const optionalNullableUuidField = (message: string) => z.preprocess(emptyStringToNull, z.union([z.uuid(message), z.null()]).optional());

const optionalNullablePatientNameField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .transform((val) => capitalizeWords(val))
                .pipe(z.string().min(2, 'O nome do paciente deve ter no mínimo 2 caracteres.').max(180, 'O nome do paciente deve ter no máximo 180 caracteres.')),
            z.null(),
        ])
        .optional(),
);

const optionalNullableNotesField = z.preprocess(
    emptyStringToNull,
    z.union([z.string().trim().max(500, 'As observações devem ter no máximo 500 caracteres.'), z.null()]).optional(),
);

const optionalNullableExamDeliveryForecastDateField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .regex(ISO_DATE_REGEX, 'A previsão de entrega do exame deve estar no formato YYYY-MM-DD.')
                .refine((val) => parseIsoCalendarDate(val) !== null, 'Informe uma previsão de entrega do exame válida.'),
            z.null(),
        ])
        .optional(),
);

function validateTimeRange(startsAt: Date, endsAt: Date, ctx: z.RefinementCtx): void {
    const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / (60 * 1000);
    if (durationMinutes <= 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['endsAt'],
            message: 'O horário de término deve ser posterior ao horário de início.',
        });
        return;
    }
    if (durationMinutes < MIN_APPOINTMENT_DURATION_MINUTES) {
        ctx.addIssue({
            code: 'custom',
            path: ['endsAt'],
            message: `A duração mínima de um agendamento é de ${MIN_APPOINTMENT_DURATION_MINUTES} minutos.`,
        });
        return;
    }
    if (durationMinutes > MAX_APPOINTMENT_DURATION_MINUTES) {
        ctx.addIssue({
            code: 'custom',
            path: ['endsAt'],
            message: 'A duração máxima de um agendamento é de 12 horas.',
        });
        return;
    }
    if (toClinicIsoDate(startsAt) !== toClinicIsoDate(endsAt)) {
        ctx.addIssue({
            code: 'custom',
            path: ['endsAt'],
            message: 'O agendamento deve iniciar e terminar no mesmo dia.',
        });
    }
}

function validateQueryRangeDays(start: Date, end: Date, path: string, ctx: z.RefinementCtx): void {
    if (start.getTime() > end.getTime()) {
        ctx.addIssue({
            code: 'custom',
            path: [path],
            message: 'A data inicial não pode ser posterior à data final.',
        });
        return;
    }
    const diffDays = (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000);
    if (diffDays > MAX_QUERY_RANGE_DAYS) {
        ctx.addIssue({
            code: 'custom',
            path: [path],
            message: `O intervalo máximo permitido para consulta é de ${MAX_QUERY_RANGE_DAYS} dias.`,
        });
    }
}

export const createAppointmentSchema = z
    .object({
        patientId: optionalNullableUuidField('O ID do paciente não é um UUID válido.').default(null),
        patientName: optionalNullablePatientNameField.default(null),
        professionalId: z.uuid('Selecione um profissional responsável válido.'),
        departmentId: optionalNullableUuidField('O ID do departamento não é um UUID válido.').default(null),
        startsAt: strictTimestampField('O horário de início'),
        endsAt: strictTimestampField('O horário de término'),
        type: z
            .enum(APPOINTMENT_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido.',
            })
            .default('consultation'),
        status: z
            .enum(APPOINTMENT_STATUS_VALUES, {
                message: 'Situação de agendamento inválida.',
            })
            .default('scheduled'),
        examDeliveryForecastDate: optionalNullableExamDeliveryForecastDateField.default(null),
        notes: optionalNullableNotesField.default(null),
        allowOverbooking: z.boolean().default(false),
    })
    .superRefine((data, ctx) => {
        if (!data.patientId && (!data.patientName || data.patientName.trim().length < 2)) {
            ctx.addIssue({
                code: 'custom',
                path: ['patientName'],
                message: 'Selecione um paciente cadastrado ou informe o nome do paciente avulso.',
            });
        }
        validateTimeRange(data.startsAt, data.endsAt, ctx);
    });

export const updateAppointmentSchema = z
    .object({
        expectedUpdatedAt: strictTimestampField('expectedUpdatedAt'),
        patientId: optionalNullableUuidField('O ID do paciente não é um UUID válido.'),
        patientName: optionalNullablePatientNameField,
        professionalId: z.uuid('Selecione um profissional responsável válido.').optional(),
        departmentId: optionalNullableUuidField('O ID do departamento não é um UUID válido.'),
        startsAt: strictTimestampField('O horário de início').optional(),
        endsAt: strictTimestampField('O horário de término').optional(),
        type: z
            .enum(APPOINTMENT_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido.',
            })
            .optional(),
        status: z
            .enum(APPOINTMENT_STATUS_VALUES, {
                message: 'Situação de agendamento inválida.',
            })
            .optional(),
        examDeliveryForecastDate: optionalNullableExamDeliveryForecastDateField,
        notes: optionalNullableNotesField,
        allowOverbooking: z.boolean().optional(),
    })
    .superRefine((data, ctx) => {
        const hasUpdatableField = Object.entries(data).some(([key, value]) => key !== 'expectedUpdatedAt' && key !== 'allowOverbooking' && value !== undefined);
        if (!hasUpdatableField) {
            ctx.addIssue({
                code: 'custom',
                message: 'Nenhum campo foi enviado para atualização.',
            });
        }
        if (data.startsAt && data.endsAt) {
            validateTimeRange(data.startsAt, data.endsAt, ctx);
        }
    });

export const updateAppointmentStatusSchema = z.object({
    status: z.enum(APPOINTMENT_STATUS_VALUES, {
        message: 'Situação de agendamento inválida.',
    }),
    expectedUpdatedAt: strictTimestampField('expectedUpdatedAt').optional(),
    allowOverbooking: z.boolean().default(false),
    queuePriority: z.enum(['normal', 'priority', 'urgent'], { message: 'Prioridade de fila inválida.' }).optional(),
});

const requiredQueryDate = (boundary: 'start' | 'end', label: string) =>
    createQueryDateSchema(boundary, label).pipe(z.date({ error: `${label} é obrigatório e deve ser uma data ISO 8601 válida.` }));

export const appointmentsListQuerySchema = z
    .object({
        startDate: requiredQueryDate('start', 'startDate'),
        endDate: requiredQueryDate('end', 'endDate'),
        professionalId: z.uuid('professionalId inválido.').optional(),
        departmentId: z.uuid('departmentId inválido.').optional(),
        patientId: z.uuid('patientId inválido.').optional(),
        status: z
            .enum(APPOINTMENT_STATUS_VALUES, {
                message: 'Situação de agendamento inválida.',
            })
            .optional(),
        type: z
            .enum(APPOINTMENT_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido.',
            })
            .optional(),
        search: z.string().trim().max(100, 'A busca deve ter no máximo 100 caracteres.').optional(),
    })
    .superRefine((data, ctx) => {
        validateQueryRangeDays(data.startDate, data.endDate, 'startDate', ctx);
    });

export const appointmentsSummaryQuerySchema = z
    .object({
        startDate: requiredQueryDate('start', 'startDate'),
        endDate: requiredQueryDate('end', 'endDate'),
        calendarStartDate: requiredQueryDate('start', 'calendarStartDate'),
        calendarEndDate: requiredQueryDate('end', 'calendarEndDate'),
        selectedDate: z
            .string({ error: 'selectedDate é obrigatório.' })
            .trim()
            .regex(ISO_DATE_REGEX, 'selectedDate deve estar no formato YYYY-MM-DD.')
            .refine((val) => parseIsoCalendarDate(val) !== null, 'selectedDate deve ser uma data válida no calendário.'),
        professionalId: z.uuid('professionalId inválido.').optional(),
    })
    .superRefine((data, ctx) => {
        validateQueryRangeDays(data.startDate, data.endDate, 'startDate', ctx);
        validateQueryRangeDays(data.calendarStartDate, data.calendarEndDate, 'calendarStartDate', ctx);
    });

export const appointmentsConflictsQuerySchema = z
    .object({
        professionalId: z.uuid('professionalId inválido.'),
        startsAt: strictTimestampField('startsAt'),
        endsAt: strictTimestampField('endsAt'),
        excludeId: z.uuid('excludeId inválido.').optional(),
    })
    .superRefine((data, ctx) => {
        validateTimeRange(data.startsAt, data.endsAt, ctx);
    });

export type CreateAppointmentDTO = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentDTO = z.infer<typeof updateAppointmentSchema>;
export type UpdateAppointmentStatusDTO = z.infer<typeof updateAppointmentStatusSchema>;
export type AppointmentsListQuery = z.infer<typeof appointmentsListQuerySchema>;
export type AppointmentsSummaryQuery = z.infer<typeof appointmentsSummaryQuerySchema>;
export type AppointmentsConflictsQuery = z.infer<typeof appointmentsConflictsQuerySchema>;
