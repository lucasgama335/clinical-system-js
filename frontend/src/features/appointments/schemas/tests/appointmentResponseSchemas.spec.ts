import { describe, expect, it } from 'vitest';
import {
    apiAppointmentSchema,
    appointmentProfessionalOptionSchema,
    linkedPatientSummarySchema,
} from '../appointmentResponseSchemas';

const baseAppointment = {
    id: 'a1',
    patientId: 'p1',
    patientName: 'Maria Oliveira',
    professionalId: 'u2',
    professionalName: 'Dr. João',
    departmentId: null,
    departmentName: null,
    date: '2025-02-01',
    startTime: '09:00',
    endTime: '09:30',
    startsAt: '2025-02-01T09:00:00.000Z',
    endsAt: '2025-02-01T09:30:00.000Z',
    type: 'consultation',
    status: 'scheduled',
    waitingRoomAt: null,
    inProgressAt: null,
    completedAt: null,
    attendanceDurationSeconds: null,
    notes: null,
    createdById: 'u1',
    updatedById: null,
    createdAt: '2025-01-30T10:00:00.000Z',
    updatedAt: '2025-01-30T10:00:00.000Z',
};

describe('[UNIT TEST]: schemas de resposta de agendamentos', () => {
    it('valida avatares de paciente e profissional no agendamento', () => {
        const parsed = apiAppointmentSchema.parse({
            ...baseAppointment,
            patientAvatarUrl: '/api/uploads/p1/content',
            professionalAvatarUrl: '/api/uploads/u2/content',
        });

        expect(parsed.patientAvatarUrl).toBe('/api/uploads/p1/content');
        expect(parsed.professionalAvatarUrl).toBe('/api/uploads/u2/content');
    });

    it('normaliza previsão de entrega do exame ausente para null e mantém data válida', () => {
        expect(apiAppointmentSchema.parse(baseAppointment).examDeliveryForecastDate).toBeNull();
        expect(
            apiAppointmentSchema.parse({
                ...baseAppointment,
                type: 'exam',
                examDeliveryForecastDate: '2026-12-30',
            }).examDeliveryForecastDate,
        ).toBe('2026-12-30');
    });

    it('normaliza avatares ausentes ou nulos para null', () => {
        const legacy = apiAppointmentSchema.parse(baseAppointment);
        expect(legacy.patientAvatarUrl).toBeNull();
        expect(legacy.professionalAvatarUrl).toBeNull();

        const explicitNull = apiAppointmentSchema.parse({
            ...baseAppointment,
            patientAvatarUrl: null,
            professionalAvatarUrl: null,
        });
        expect(explicitNull.patientAvatarUrl).toBeNull();
        expect(explicitNull.professionalAvatarUrl).toBeNull();
    });

    it('valida e normaliza avatar no resumo de paciente vinculado', () => {
        const baseSummary = {
            id: 'p1',
            displayName: 'Maria Oliveira',
            phone: '11999990000',
            cpf: '12345678901',
            coverageType: 'particular',
            insuranceName: null,
            insurancePlan: null,
            administrativeNotes: null,
        };

        expect(linkedPatientSummarySchema.parse(baseSummary).avatarUrl).toBeNull();
        expect(
            linkedPatientSummarySchema.parse({
                ...baseSummary,
                avatarUrl: '/api/uploads/p1/content',
            }).avatarUrl,
        ).toBe('/api/uploads/p1/content');
    });

    it('valida e normaliza avatar na opção de profissional', () => {
        const baseOption = {
            id: 'u2',
            name: 'Dr. João',
            subtitle: 'Cardiologia',
            accessLevel: 'manage',
            canCreate: true,
            canUpdate: true,
            canDelete: false,
        };

        expect(appointmentProfessionalOptionSchema.parse(baseOption).avatarUrl).toBeNull();
        expect(
            appointmentProfessionalOptionSchema.parse({
                ...baseOption,
                avatarUrl: '/api/uploads/u2/content',
            }).avatarUrl,
        ).toBe('/api/uploads/u2/content');
    });
});
