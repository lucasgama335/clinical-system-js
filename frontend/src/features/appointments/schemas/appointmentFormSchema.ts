import { z } from 'zod';
import type {
    ApiAppointment,
    AppointmentType,
    CreateAppointmentPayload,
    UpdateAppointmentPayload,
} from '../types';
import {
    addMinutesToTime,
    buildClinicIsoTimestamp,
    getDurationMinutes,
} from '../utils/scheduleUtils';
import { appointmentStatusSchema, appointmentTypeSchema } from './appointmentResponseSchemas';

const TIME_HHMM_REGEX = /^\d{2}:\d{2}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_APPOINTMENT_DURATION_MINUTES = 60;

export const appointmentFormSchema = z
    .object({
        patientId: z.string().trim(),
        patientName: z
            .string()
            .trim()
            .min(2, 'Selecione um paciente ou informe o nome.')
            .max(180, 'Use no máximo 180 caracteres.'),
        professionalId: z.string().trim().min(1, 'Selecione o profissional responsável.'),
        date: z
            .string()
            .trim()
            .regex(ISO_DATE_REGEX, 'Informe uma data válida para o agendamento.'),
        startTime: z.string().trim().regex(TIME_HHMM_REGEX, 'Informe o horário de início.'),
        endTime: z.string().trim().regex(TIME_HHMM_REGEX, 'Informe o horário de término.'),
        type: appointmentTypeSchema,
        status: appointmentStatusSchema,
        notes: z.string().trim().max(500, 'Use no máximo 500 caracteres.'),
    })
    .superRefine((data, ctx) => {
        const duration = getDurationMinutes(data.startTime, data.endTime);
        if (duration <= 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['endTime'],
                message: 'O horário de término deve ser posterior ao início.',
            });
            return;
        }
        if (duration < 5) {
            ctx.addIssue({
                code: 'custom',
                path: ['endTime'],
                message: 'A duração mínima é de 5 minutos.',
            });
            return;
        }
        if (duration > 12 * 60) {
            ctx.addIssue({
                code: 'custom',
                path: ['endTime'],
                message: 'A duração máxima é de 12 horas.',
            });
        }
    });

export type AppointmentFormValues = z.infer<typeof appointmentFormSchema>;

export function buildAppointmentFormValues(
    editing: ApiAppointment | null,
    defaults: {
        date: string;
        startTime: string;
        professionalId: string;
        patient?: { id: string; name: string } | null;
        type?: AppointmentType;
    },
): AppointmentFormValues {
    if (editing) {
        return {
            patientId: editing.patientId ?? '',
            patientName: editing.patientName,
            professionalId: editing.professionalId ?? defaults.professionalId,
            date: editing.date,
            startTime: editing.startTime,
            endTime: editing.endTime,
            type: editing.type,
            status: editing.status,
            notes: editing.notes ?? '',
        };
    }
    const start = defaults.startTime || '09:00';
    return {
        patientId: defaults.patient?.id ?? '',
        patientName: defaults.patient?.name ?? '',
        professionalId: defaults.professionalId,
        date: defaults.date,
        startTime: start,
        endTime: addMinutesToTime(start, DEFAULT_APPOINTMENT_DURATION_MINUTES),
        type: defaults.type ?? 'consultation',
        status: 'scheduled',
        notes: '',
    };
}

export function toCreateAppointmentPayload(
    values: AppointmentFormValues,
    allowOverbooking: boolean,
): CreateAppointmentPayload {
    const trimmedNotes = values.notes.trim();
    return {
        patientId: values.patientId.trim() ? values.patientId.trim() : null,
        patientName: values.patientId.trim() ? null : values.patientName.trim(),
        professionalId: values.professionalId,
        departmentId: null,
        startsAt: buildClinicIsoTimestamp(values.date, values.startTime),
        endsAt: buildClinicIsoTimestamp(values.date, values.endTime),
        type: values.type,
        status: values.status,
        notes: trimmedNotes.length > 0 ? trimmedNotes : null,
        allowOverbooking,
    };
}

export function toUpdateAppointmentPayload(
    values: AppointmentFormValues,
    existing: ApiAppointment,
    allowOverbooking: boolean,
): UpdateAppointmentPayload {
    const trimmedNotes = values.notes.trim();
    return {
        expectedUpdatedAt: existing.updatedAt,
        patientId: values.patientId.trim() ? values.patientId.trim() : null,
        patientName: values.patientId.trim() ? null : values.patientName.trim(),
        professionalId: values.professionalId,
        startsAt: buildClinicIsoTimestamp(values.date, values.startTime),
        endsAt: buildClinicIsoTimestamp(values.date, values.endTime),
        type: values.type,
        status: values.status,
        notes: trimmedNotes.length > 0 ? trimmedNotes : null,
        allowOverbooking,
    };
}
