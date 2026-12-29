import { describe, expect, it, vi } from 'vitest';
import { noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { buildReminderIdempotencyKey } from '../domain/appointment-reminder';
import type { AppointmentContext } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappOutboxRepository, WhatsappOutboxRecord } from '../repositories/whatsapp-outbox.repository';
import type { WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import type { WhatsappTemplate } from '../repositories/whatsapp-templates.repository';
import { WhatsappEmailFallbackService } from '../services/whatsapp-email-fallback.service';

const NOW = new Date('2026-12-28T15:00:00.000Z');
const STARTS_AT = new Date('2026-12-30T15:00:00.000Z');
const STARTS_AT_EPOCH = Math.floor(STARTS_AT.getTime() / 1000);
const APPOINTMENT_ID = 'appointment-1';
const RULE_ID = 'rule-1';

const session = {
    clinicDisplayName: 'Clínica Teste',
    clinicContactPhone: '11999999999',
    googleReviewUrl: null,
    businessHours: {
        timezone: 'America/Sao_Paulo',
        weekly: Object.fromEntries(Array.from({ length: 7 }, (_, day) => [String(day), [{ start: '00:00', end: '23:59' }]])),
        holidays: [],
    },
} as unknown as WhatsappSession;

const patient = {
    id: 'patient-1',
    fullName: 'Maria Silva',
    socialName: null,
    email: 'maria@example.com',
    whatsappOptIn: true,
    whatsappOptOutAt: null,
};

const template = {
    id: 'template-1',
    slug: 'appointment-reminder',
    isActive: true,
    emailSubject: 'Lembrete de consulta',
    emailHtmlBody: '<p>Lembrete de consulta</p>',
} as unknown as WhatsappTemplate;

function makeJob(idempotencyKey: string): WhatsappOutboxRecord {
    return {
        id: 'outbox-1',
        patientId: 'patient-1',
        appointmentId: APPOINTMENT_ID,
        category: 'alert',
        recipientType: 'patient',
        idempotencyKey,
        templateId: 'template-1',
    } as unknown as WhatsappOutboxRecord;
}

function appointmentContext(appointmentStatus: string): AppointmentContext {
    return {
        appointmentId: APPOINTMENT_ID,
        startsAt: STARTS_AT,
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

function makeService(appointmentStatus: string) {
    const sendMail = vi.fn(async () => undefined);
    const markFallbackEnqueued = vi.fn(async () => true);
    const service = new WhatsappEmailFallbackService({
        templatesRepository: { findById: vi.fn(async () => template) },
        patientsRepository: { findById: vi.fn(async () => patient) } as never,
        automationRepository: {
            findAppointmentContextById: vi.fn(async () => appointmentContext(appointmentStatus)),
            markReviewRequestSent: vi.fn(async () => undefined),
        },
        outboxRepository: { markFallbackEnqueued } as unknown as Pick<IWhatsappOutboxRepository, 'markFallbackEnqueued'>,
        mailProvider: { sendMail } as never,
        auditLogger: noopAuditLogger,
        now: () => NOW,
    });
    return { service, sendMail, markFallbackEnqueued };
}

describe('[UNIT TEST]: Fallback por e-mail das automações do WhatsApp', () => {
    it('não envia lembrete por e-mail quando a consulta deixou de estar Confirmada', async () => {
        const { service, sendMail, markFallbackEnqueued } = makeService('scheduled');
        const job = makeJob(buildReminderIdempotencyKey(RULE_ID, APPOINTMENT_ID, STARTS_AT));

        const result = await service.tryEnqueueFallback({ job, session, reason: 'session_unavailable' });

        expect(result).toBe(false);
        expect(markFallbackEnqueued).not.toHaveBeenCalled();
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('não envia pedido de confirmação por e-mail quando a consulta já está Confirmada', async () => {
        const { service, sendMail } = makeService('confirmed');
        const job = makeJob(`alert:confirm-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`);

        const result = await service.tryEnqueueFallback({ job, session, reason: 'session_unavailable' });

        expect(result).toBe(false);
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('envia lembrete por e-mail quando a consulta continua Confirmada', async () => {
        const { service, sendMail, markFallbackEnqueued } = makeService('confirmed');
        const job = makeJob(buildReminderIdempotencyKey(RULE_ID, APPOINTMENT_ID, STARTS_AT));

        const result = await service.tryEnqueueFallback({ job, session, reason: 'session_unavailable' });

        expect(result).toBe(true);
        expect(markFallbackEnqueued).toHaveBeenCalledWith('outbox-1', 'session_unavailable');
        expect(sendMail).toHaveBeenCalledWith('maria@example.com', 'Lembrete de consulta', '<p>Lembrete de consulta</p>', {
            layout: {
                preheader: 'Lembrete de consulta',
                clinicName: 'Clínica Teste',
                footerText: undefined,
            },
        });
    });
});
