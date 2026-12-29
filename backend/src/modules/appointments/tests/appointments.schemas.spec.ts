import { afterEach, describe, expect, it, vi } from 'vitest';
import { appointmentGrantIdParamSchema, createAppointmentGrantSchema, listAppointmentGrantsQuerySchema } from '../schemas/appointment-grants.schemas';
import {
    appointmentsConflictsQuerySchema,
    appointmentsListQuerySchema,
    appointmentsSummaryQuerySchema,
    clinicDateBoundaryToDate,
    createAppointmentSchema,
    toClinicIsoDate,
    toClinicTimeHHmm,
    updateAppointmentSchema,
    updateAppointmentStatusSchema,
} from '../schemas/appointments.schemas';

const VALID_UUID_A = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_B = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_C = '33333333-3333-4333-8333-333333333333';

describe('[UNIT TEST]: Módulo de Agendamentos (Schemas)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve converter datas e limites de dia corretamente no fuso horário da clínica (America/Sao_Paulo)', () => {
        const start = clinicDateBoundaryToDate('2026-12-16', 'start');
        const end = clinicDateBoundaryToDate('2026-12-16', 'end');

        expect(toClinicIsoDate(start)).toBe('2026-12-16');
        expect(toClinicTimeHHmm(start)).toBe('00:00');
        expect(toClinicIsoDate(end)).toBe('2026-12-16');
        expect(toClinicTimeHHmm(end)).toBe('23:59');
    });

    describe('createAppointmentSchema', () => {
        it('deve validar agendamento com paciente avulso capitalizado e aplicar defaults', () => {
            const parsed = createAppointmentSchema.parse({
                patientId: '',
                patientName: '  maria da silva  ',
                professionalId: VALID_UUID_A,
                departmentId: '',
                startsAt: '2026-12-16T09:00:00.000-03:00',
                endsAt: '2026-12-16T09:30:00.000-03:00',
                notes: '   ',
            });

            expect(parsed.patientId).toBeNull();
            expect(parsed.patientName).toBe('Maria Da Silva');
            expect(parsed.departmentId).toBeNull();
            expect(parsed.type).toBe('consultation');
            expect(parsed.status).toBe('scheduled');
            expect(parsed.notes).toBeNull();
            expect(parsed.allowOverbooking).toBe(false);
        });

        it('deve validar agendamento com paciente cadastrado vinculado sem patientName', () => {
            const parsed = createAppointmentSchema.parse({
                patientId: VALID_UUID_B,
                professionalId: VALID_UUID_A,
                startsAt: '2026-12-16T14:00:00.000-03:00',
                endsAt: '2026-12-16T14:45:00.000-03:00',
                type: 'follow_up',
                status: 'confirmed',
            });

            expect(parsed.patientId).toBe(VALID_UUID_B);
            expect(parsed.patientName).toBeNull();
        });

        it('deve aceitar previsão de entrega do exame e rejeitar data inválida', () => {
            const base = {
                patientId: VALID_UUID_B,
                professionalId: VALID_UUID_A,
                startsAt: '2026-12-16T14:00:00.000-03:00',
                endsAt: '2026-12-16T14:45:00.000-03:00',
                type: 'exam' as const,
            };

            const parsed = createAppointmentSchema.parse({
                ...base,
                examDeliveryForecastDate: '2026-12-20',
            });
            expect(parsed.examDeliveryForecastDate).toBe('2026-12-20');

            expect(
                createAppointmentSchema.parse({
                    ...base,
                    examDeliveryForecastDate: '',
                }).examDeliveryForecastDate,
            ).toBeNull();

            for (const invalid of ['20/12/2026', '2026-02-30', '2026-13-01', 'data']) {
                expect(
                    createAppointmentSchema.safeParse({
                        ...base,
                        examDeliveryForecastDate: invalid,
                    }).success,
                ).toBe(false);
            }
        });

        it('deve rejeitar quando nem patientId nem patientName válido são informados', () => {
            const res = createAppointmentSchema.safeParse({
                patientId: null,
                patientName: 'A',
                professionalId: VALID_UUID_A,
                startsAt: '2026-12-16T09:00:00.000-03:00',
                endsAt: '2026-12-16T09:30:00.000-03:00',
            });

            expect(res.success).toBe(false);
        });

        it('deve rejeitar intervalo inválido (término <= início, duração < 5 min, > 12h ou mudança de dia)', () => {
            const base = {
                patientId: VALID_UUID_B,
                professionalId: VALID_UUID_A,
            };

            expect(
                createAppointmentSchema.safeParse({
                    ...base,
                    startsAt: '2026-12-16T10:00:00.000-03:00',
                    endsAt: '2026-12-16T10:00:00.000-03:00',
                }).success,
            ).toBe(false);

            expect(
                createAppointmentSchema.safeParse({
                    ...base,
                    startsAt: '2026-12-16T10:00:00.000-03:00',
                    endsAt: '2026-12-16T10:04:00.000-03:00',
                }).success,
            ).toBe(false);

            expect(
                createAppointmentSchema.safeParse({
                    ...base,
                    startsAt: '2026-12-16T08:00:00.000-03:00',
                    endsAt: '2026-12-16T21:00:00.000-03:00',
                }).success,
            ).toBe(false);

            expect(
                createAppointmentSchema.safeParse({
                    ...base,
                    startsAt: '2026-12-16T23:30:00.000-03:00',
                    endsAt: '2026-12-17T00:30:00.000-03:00',
                }).success,
            ).toBe(false);
        });
    });

    describe('updateAppointmentSchema & updateAppointmentStatusSchema', () => {
        it('deve exigir expectedUpdatedAt e ao menos um campo atualizável em updateAppointmentSchema', () => {
            expect(
                updateAppointmentSchema.safeParse({
                    expectedUpdatedAt: '2026-12-16T10:00:00.000Z',
                }).success,
            ).toBe(false);

            expect(
                updateAppointmentSchema.safeParse({
                    expectedUpdatedAt: '2026-12-16T10:00:00.000Z',
                    notes: 'Paciente confirmou por telefone',
                }).success,
            ).toBe(true);

            expect(
                updateAppointmentSchema.safeParse({
                    expectedUpdatedAt: '2026-12-16T10:00:00.000Z',
                    type: 'exam',
                    examDeliveryForecastDate: '2026-12-22',
                }).success,
            ).toBe(true);
            expect(
                updateAppointmentSchema.safeParse({
                    expectedUpdatedAt: '2026-12-16T10:00:00.000Z',
                    examDeliveryForecastDate: '2026-02-30',
                }).success,
            ).toBe(false);
        });

        it('deve validar status permitidos em updateAppointmentStatusSchema', () => {
            expect(updateAppointmentStatusSchema.safeParse({ status: 'in_progress' }).success).toBe(true);
            expect(updateAppointmentStatusSchema.safeParse({ status: 'invalid_status' }).success).toBe(false);
        });
    });

    describe('Queries de listagem, resumo e conflitos', () => {
        it('deve rejeitar intervalo maior que 45 dias ou startDate > endDate em appointmentsListQuerySchema', () => {
            expect(
                appointmentsListQuerySchema.safeParse({
                    startDate: '2026-12-01',
                    endDate: '2026-12-31',
                }).success,
            ).toBe(true);

            expect(
                appointmentsListQuerySchema.safeParse({
                    startDate: '2026-12-20',
                    endDate: '2026-12-10',
                }).success,
            ).toBe(false);

            expect(
                appointmentsListQuerySchema.safeParse({
                    startDate: '2026-01-01',
                    endDate: '2026-03-15',
                }).success,
            ).toBe(false);
        });

        it('deve validar appointmentsSummaryQuerySchema com selectedDate no formato YYYY-MM-DD', () => {
            const parsed = appointmentsSummaryQuerySchema.safeParse({
                startDate: '2026-12-14',
                endDate: '2026-12-20',
                calendarStartDate: '2026-11-29',
                calendarEndDate: '2027-01-02',
                selectedDate: '2026-12-16',
                professionalId: VALID_UUID_A,
            });
            expect(parsed.success).toBe(true);

            expect(
                appointmentsSummaryQuerySchema.safeParse({
                    startDate: '2026-12-14',
                    endDate: '2026-12-20',
                    calendarStartDate: '2026-11-29',
                    calendarEndDate: '2027-01-02',
                    selectedDate: '2026-02-30',
                }).success,
            ).toBe(false);
        });

        it('deve validar appointmentsConflictsQuerySchema', () => {
            expect(
                appointmentsConflictsQuerySchema.safeParse({
                    professionalId: VALID_UUID_A,
                    startsAt: '2026-12-16T09:00:00.000-03:00',
                    endsAt: '2026-12-16T09:30:00.000-03:00',
                    excludeId: VALID_UUID_C,
                }).success,
            ).toBe(true);
        });
    });

    describe('appointment-grants.schemas', () => {
        it('deve validar concessão de acesso à agenda e barrar auto-concessão ou expiração passada', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

            expect(
                createAppointmentGrantSchema.safeParse({
                    granteeUserId: VALID_UUID_A,
                    targetProfessionalId: VALID_UUID_A,
                }).success,
            ).toBe(false);

            expect(
                createAppointmentGrantSchema.safeParse({
                    granteeUserId: VALID_UUID_A,
                    targetProfessionalId: VALID_UUID_B,
                    expiresAt: '2026-12-16T11:59:00.000Z',
                }).success,
            ).toBe(false);

            const parsed = createAppointmentGrantSchema.parse({
                granteeUserId: VALID_UUID_A,
                targetProfessionalId: VALID_UUID_B,
                accessLevel: 'manage',
                expiresAt: '2026-12-17T12:00:00.000Z',
                reason: '  Cobertura de férias  ',
            });
            expect(parsed.accessLevel).toBe('manage');
            expect(parsed.reason).toBe('Cobertura de férias');

            expect(appointmentGrantIdParamSchema.safeParse({ grantId: VALID_UUID_A }).success).toBe(true);
            expect(appointmentGrantIdParamSchema.safeParse({ grantId: 'invalido' }).success).toBe(false);

            const queryParsed = listAppointmentGrantsQuerySchema.parse({ includeExpired: 'true', limit: '50' });
            expect(queryParsed.includeExpired).toBe(true);
            expect(queryParsed.limit).toBe(50);
        });
    });
});
