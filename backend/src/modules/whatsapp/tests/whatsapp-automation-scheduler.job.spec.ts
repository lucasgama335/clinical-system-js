import { describe, expect, it, vi } from 'vitest';
import type { AppointmentContext, PendingAppointmentOutboxRow } from '../repositories/whatsapp-automation.repository';
import type { WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import {
    startWhatsappAutomationScheduler,
    type WhatsappAutomationSchedulerDeps,
} from '../jobs/whatsapp-automation-scheduler.job';

const NOW = new Date('2026-12-28T15:00:00.000Z');
const STARTS_AT = new Date('2026-12-30T15:00:00.000Z');
const STARTS_AT_EPOCH = Math.floor(STARTS_AT.getTime() / 1000);
const RULE_ID = 'rule-1';
const APPOINTMENT_ID = 'appointment-1';

const session = {
    businessHours: {
        timezone: 'America/Sao_Paulo',
        weekly: Object.fromEntries(Array.from({ length: 7 }, (_, day) => [String(day), [{ start: '00:00', end: '23:59' }]])),
        holidays: [],
    },
} as unknown as WhatsappSession;

function appointmentContext(appointmentStatus: string, startsAt: Date = STARTS_AT): AppointmentContext {
    return {
        appointmentId: APPOINTMENT_ID,
        startsAt,
        appointmentStatus,
        appointmentType: 'consultation',
        completedAt: null,
        departmentId: null,
        departmentName: null,
        departmentHideInExternalMessages: false,
        professionalId: null,
        professionalName: 'Dra. Ana',
        patientId: 'patient-1',
    };
}

async function runCycle(pending: PendingAppointmentOutboxRow[], context: AppointmentContext) {
    const cancelPending = vi.fn(async () => true);
    const handle = startWhatsappAutomationScheduler({
        rulesRepository: { findActiveByTrigger: vi.fn(async () => []) } as unknown as WhatsappAutomationSchedulerDeps['rulesRepository'],
        templatesRepository: { findAll: vi.fn(async () => []) } as unknown as WhatsappAutomationSchedulerDeps['templatesRepository'],
        outboxRepository: {
            cancelPending,
            enqueue: vi.fn(async () => null),
        } as unknown as WhatsappAutomationSchedulerDeps['outboxRepository'],
        automationRepository: {
            resetIgnoredRecallsForScheduledPatients: vi.fn(async () => 0),
            findPendingAppointmentMessages: vi.fn(async () => pending),
            findAppointmentContextById: vi.fn(async () => context),
        } as unknown as WhatsappAutomationSchedulerDeps['automationRepository'],
        sessionsRepository: { getOrCreateDefault: vi.fn(async () => session) } as unknown as WhatsappAutomationSchedulerDeps['sessionsRepository'],
        now: () => NOW,
        initialDelayMs: 60_000_000,
        intervalMs: 60_000_000,
    });
    try {
        const result = await handle.runOnce();
        return { result, cancelPending };
    } finally {
        await handle.stop();
    }
}

function pendingRow(idempotencyKey: string): PendingAppointmentOutboxRow {
    return { id: 'outbox-1', appointmentId: APPOINTMENT_ID, category: 'alert', idempotencyKey };
}

describe('[UNIT TEST]: Agendador de automações do WhatsApp', () => {
    it('cancela lembrete pendente quando a consulta deixa de estar Confirmada', async () => {
        const { result, cancelPending } = await runCycle(
            [pendingRow(`alert:${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('scheduled'),
        );

        expect(cancelPending).toHaveBeenCalledWith('outbox-1');
        expect(result.cancelled).toBe(1);
    });

    it('mantém lembrete pendente quando a consulta continua Confirmada', async () => {
        const { result, cancelPending } = await runCycle(
            [pendingRow(`alert:${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('confirmed'),
        );

        expect(cancelPending).not.toHaveBeenCalled();
        expect(result.cancelled).toBe(0);
    });

    it('cancela pedido de confirmação pendente quando a consulta já está Confirmada', async () => {
        const { result, cancelPending } = await runCycle(
            [pendingRow(`alert:confirm-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('confirmed'),
        );

        expect(cancelPending).toHaveBeenCalledWith('outbox-1');
        expect(result.cancelled).toBe(1);
    });

    it('mantém aviso de agendamento pendente em situação ativa', async () => {
        const { result, cancelPending } = await runCycle(
            [pendingRow(`alert:notice-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('confirmed'),
        );

        expect(cancelPending).not.toHaveBeenCalled();
        expect(result.cancelled).toBe(0);
    });

    it('enfileira aviso de agendamento para consulta futura recém-criada', async () => {
        const enqueue = vi.fn(async () => ({ id: 'outbox-1' }));
        const findActiveByTrigger = vi.fn(async (trigger: string) =>
            trigger === 'appointment_created'
                ? [{ id: RULE_ID, trigger, templateId: 'template-1', isActive: true }]
                : [],
        );
        const handle = startWhatsappAutomationScheduler({
            rulesRepository: { findActiveByTrigger } as unknown as WhatsappAutomationSchedulerDeps['rulesRepository'],
            templatesRepository: {
                findAll: vi.fn(async () => [
                    { id: 'template-1', isActive: true, category: 'alert' },
                ]),
            } as unknown as WhatsappAutomationSchedulerDeps['templatesRepository'],
            outboxRepository: { enqueue } as unknown as WhatsappAutomationSchedulerDeps['outboxRepository'],
            automationRepository: {
                resetIgnoredRecallsForScheduledPatients: vi.fn(async () => 0),
                findPendingAppointmentMessages: vi.fn(async () => []),
                findCreatedCandidates: vi.fn(async () => [
                    {
                        appointmentId: APPOINTMENT_ID,
                        startsAt: STARTS_AT,
                        appointmentStatus: 'scheduled',
                        appointmentType: 'consultation',
                        completedAt: null,
                        departmentId: null,
                        departmentName: null,
                        departmentHideInExternalMessages: false,
                        professionalId: null,
                        professionalName: 'Dra. Ana',
                        patientId: 'patient-1',
                        patientFullName: 'Maria Souza',
                        patientSocialName: null,
                        patientPhone: '11999998888',
                        patientEmail: null,
                        patientIsIncapable: false,
                        patientBirthDate: '1990-01-01',
                        patientLegalGuardianPhone: null,
                        whatsappOptIn: true,
                        whatsappOptOutAt: null,
                        whatsappInvalidNumberAt: null,
                        whatsappWid: null,
                        whatsappLastRecallAt: null,
                        whatsappLastRecommendationAt: null,
                        whatsappLastReviewRequestAt: null,
                        whatsappConsecutiveIgnoredRecalls: 0,
                    },
                ]),
            } as unknown as WhatsappAutomationSchedulerDeps['automationRepository'],
            sessionsRepository: {
                getOrCreateDefault: vi.fn(async () => session),
            } as unknown as WhatsappAutomationSchedulerDeps['sessionsRepository'],
            now: () => NOW,
            initialDelayMs: 60_000_000,
            intervalMs: 60_000_000,
        });
        try {
            const result = await handle.runOnce();
            expect(result.remindersCreated).toBe(1);
            expect(enqueue).toHaveBeenCalledWith(
                expect.objectContaining({
                    patientId: 'patient-1',
                    appointmentId: APPOINTMENT_ID,
                    automationRuleId: RULE_ID,
                    templateId: 'template-1',
                    category: 'alert',
                    idempotencyKey: `alert:notice-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`,
                    scheduledFor: NOW,
                    expiresAt: STARTS_AT,
                }),
            );
        } finally {
            await handle.stop();
        }
    });

    it('cancela lembrete e confirmação quando o horário de início mudou', async () => {
        const later = new Date(STARTS_AT.getTime() + 60_000);
        const first = await runCycle(
            [pendingRow(`alert:${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('confirmed', later),
        );
        const second = await runCycle(
            [pendingRow(`alert:confirm-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`)],
            appointmentContext('scheduled', later),
        );

        expect(first.result.cancelled).toBe(1);
        expect(second.result.cancelled).toBe(1);
    });
});
