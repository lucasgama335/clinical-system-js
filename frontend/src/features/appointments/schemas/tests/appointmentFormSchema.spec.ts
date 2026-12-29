import { describe, expect, it } from 'vitest';
import type { ApiAppointment } from '../../types';
import {
    appointmentFormSchema,
    buildAppointmentFormValues,
    toCreateAppointmentPayload,
    toUpdateAppointmentPayload,
} from '../appointmentFormSchema';

const BASE_VALUES = {
    patientId: '',
    patientName: 'Maria Oliveira',
    professionalId: 'prof-1',
    date: '2026-12-16',
    startTime: '09:00',
    endTime: '10:00',
    type: 'consultation' as const,
    status: 'scheduled' as const,
    examDeliveryForecastDate: '',
    notes: '',
};

const EXISTING_APPOINTMENT: ApiAppointment = {
    id: 'apt-1',
    patientId: null,
    patientName: 'Maria Oliveira',
    patientAvatarUrl: null,
    professionalId: 'prof-1',
    professionalName: 'Dra. Ana',
    professionalAvatarUrl: null,
    departmentId: null,
    departmentName: null,
    date: '2026-12-16',
    startTime: '09:00',
    endTime: '10:00',
    startsAt: '2026-12-16T12:00:00.000Z',
    endsAt: '2026-12-16T13:00:00.000Z',
    type: 'consultation',
    status: 'scheduled',
    waitingRoomAt: null,
    inProgressAt: null,
    completedAt: null,
    attendanceDurationSeconds: null,
    examDeliveryForecastDate: null,
    notes: null,
    createdById: 'u1',
    updatedById: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
};

describe('[UNIT TEST]: schema do formulário de agendamento', () => {
    it('aceita previsão de entrega vazia ou data ISO válida e rejeita data inválida', () => {
        expect(appointmentFormSchema.safeParse(BASE_VALUES).success).toBe(true);
        expect(
            appointmentFormSchema.safeParse({
                ...BASE_VALUES,
                type: 'exam',
                examDeliveryForecastDate: '2026-12-20',
            }).success,
        ).toBe(true);

        const invalid = appointmentFormSchema.safeParse({
            ...BASE_VALUES,
            type: 'exam',
            examDeliveryForecastDate: '2026-02-30',
        });
        expect(invalid.success).toBe(false);
        if (!invalid.success) {
            expect(invalid.error.issues.some((issue) => issue.path.includes('examDeliveryForecastDate'))).toBe(
                true,
            );
        }
    });

    it('preenche e limpa a previsão conforme o tipo do atendimento', () => {
        expect(
            buildAppointmentFormValues(
                {
                    ...EXISTING_APPOINTMENT,
                    type: 'exam',
                    examDeliveryForecastDate: '2026-12-20',
                },
                { date: '2026-12-16', startTime: '09:00', professionalId: 'prof-1' },
            ),
        ).toMatchObject({ examDeliveryForecastDate: '2026-12-20' });

        expect(
            buildAppointmentFormValues(null, {
                date: '2026-12-16',
                startTime: '09:00',
                professionalId: 'prof-1',
            }).examDeliveryForecastDate,
        ).toBe('');

        const examCreate = toCreateAppointmentPayload(
            {
                ...BASE_VALUES,
                type: 'exam',
                examDeliveryForecastDate: '2026-12-20',
            },
            false,
        );
        expect(examCreate.examDeliveryForecastDate).toBe('2026-12-20');

        const consultationCreate = toCreateAppointmentPayload(
            {
                ...BASE_VALUES,
                type: 'consultation',
                examDeliveryForecastDate: '2026-12-20',
            },
            false,
        );
        expect(consultationCreate.examDeliveryForecastDate).toBeNull();

        expect(
            toUpdateAppointmentPayload(
                {
                    ...BASE_VALUES,
                    type: 'exam',
                    examDeliveryForecastDate: '2026-12-20',
                },
                EXISTING_APPOINTMENT,
                false,
            ).examDeliveryForecastDate,
        ).toBe('2026-12-20');
        expect(
            toUpdateAppointmentPayload(
                {
                    ...BASE_VALUES,
                    type: 'follow_up',
                    examDeliveryForecastDate: '2026-12-20',
                },
                EXISTING_APPOINTMENT,
                false,
            ).examDeliveryForecastDate,
        ).toBeNull();
    });
});
