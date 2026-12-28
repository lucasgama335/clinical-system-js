import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/common/infra/redis-client.provider', () => ({
    redisClient: { set: vi.fn().mockResolvedValue('OK') },
}));

import { redisClient } from '@/common/infra/redis-client.provider';
import { noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { IWhatsappOutboxRepository, EnqueueWhatsappOutboxInput } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository, WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository, WhatsappTemplate } from '../repositories/whatsapp-templates.repository';
import {
    APPOINTMENT_CONFIRMATION_TEMPLATE_SLUG,
    WhatsappAppointmentConfirmationService,
    type AppointmentConfirmationSource,
} from '../services/whatsapp-appointment-confirmation.service';

const NOW = new Date('2026-12-28T15:00:00.000Z');
const STARTS_AT = new Date('2026-12-30T15:00:00.000Z');
const STARTS_AT_EPOCH = Math.floor(STARTS_AT.getTime() / 1000);
const RULE_ID = 'rule-confirmation-1';
const APPOINTMENT_ID = 'appointment-1';
const PATIENT_ID = 'patient-1';

const businessHours = {
    timezone: 'America/Sao_Paulo',
    weekly: Object.fromEntries(Array.from({ length: 7 }, (_, day) => [String(day), [{ start: '00:00', end: '23:59' }]])),
    holidays: [],
};

const session = {
    clinicDisplayName: 'Clínica Teste',
    clinicContactPhone: '11999999999',
    footerText: 'Clínica Teste',
    businessHours,
} as unknown as WhatsappSession;

const patient = {
    id: PATIENT_ID,
    fullName: 'Maria Silva',
    socialName: null,
    phone: '11987654321',
    isIncapable: false,
    birthDate: '1990-05-10',
    legalGuardianName: null,
    legalGuardianPhone: null,
    whatsappOptIn: true,
    whatsappOptOutAt: null,
} as unknown as Awaited<ReturnType<IPatientsRepository['findById']>>;

const template = {
    id: 'template-1',
    slug: APPOINTMENT_CONFIRMATION_TEMPLATE_SLUG,
    isActive: true,
    variants: ['Olá, {{primeiro_nome}}! Confirme sua consulta pelo link: {{link_confirmacao}}'],
    guardianVariants: [],
} as unknown as WhatsappTemplate;

const source: AppointmentConfirmationSource = {
    id: APPOINTMENT_ID,
    patientId: PATIENT_ID,
    patientName: 'Maria Silva',
    professionalName: 'Dra. Ana',
    departmentId: null,
    departmentName: null,
    status: 'scheduled',
    startsAt: STARTS_AT,
};

describe('[UNIT TEST]: Serviço de confirmação de consulta por WhatsApp', () => {
    let enqueue: ReturnType<typeof vi.fn>;
    let hasConfirmationRequest: ReturnType<typeof vi.fn>;
    let cancelPendingConfirmationRequests: ReturnType<typeof vi.fn>;
    let service: WhatsappAppointmentConfirmationService;

    beforeEach(() => {
        vi.clearAllMocks();
        enqueue = vi.fn(async (data: EnqueueWhatsappOutboxInput) => ({
            id: 'outbox-1',
            status: 'pending',
            scheduledFor: data.scheduledFor ?? NOW,
        }));
        hasConfirmationRequest = vi.fn(async () => false);
        cancelPendingConfirmationRequests = vi.fn(async () => 0);

        const templatesRepository: Pick<IWhatsappTemplatesRepository, 'findBySlug'> = {
            findBySlug: vi.fn(async () => template),
        };
        const patientsRepository: Pick<IPatientsRepository, 'findById'> = {
            findById: vi.fn(async () => patient),
        };
        const sessionsRepository: Pick<IWhatsappSessionsRepository, 'getOrCreateDefault'> = {
            getOrCreateDefault: vi.fn(async () => session),
        };
        const outboxRepository = { enqueue, hasConfirmationRequest, cancelPendingConfirmationRequests } as unknown as Pick<
            IWhatsappOutboxRepository,
            'enqueue' | 'hasConfirmationRequest' | 'cancelPendingConfirmationRequests'
        >;

        service = new WhatsappAppointmentConfirmationService({
            templatesRepository,
            patientsRepository,
            outboxRepository,
            sessionsRepository,
            auditLogger: noopAuditLogger,
            now: () => NOW,
            frontendUrl: 'https://app.clinica.test',
            secret: 'test-secret-key',
        });
    });

    it('não enfileira confirmação automática quando já existe solicitação manual para o mesmo agendamento/horário', async () => {
        hasConfirmationRequest.mockResolvedValue(true);

        const result = await service.enqueueAutomated(source, {
            ruleId: RULE_ID,
            template,
            scheduledFor: NOW,
            expiresAt: STARTS_AT,
        });

        expect(result).toBeNull();
        expect(hasConfirmationRequest).toHaveBeenCalledWith(APPOINTMENT_ID, STARTS_AT_EPOCH);
        expect(enqueue).not.toHaveBeenCalled();
        expect(cancelPendingConfirmationRequests).not.toHaveBeenCalled();
    });

    it('enfileira confirmação automática com a chave da regra quando ainda não há solicitação', async () => {
        const result = await service.enqueueAutomated(source, {
            ruleId: RULE_ID,
            template,
            scheduledFor: NOW,
            expiresAt: STARTS_AT,
        });

        expect(result).toEqual({ id: 'outbox-1' });
        expect(hasConfirmationRequest).toHaveBeenCalledWith(APPOINTMENT_ID, STARTS_AT_EPOCH);
        expect(enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                appointmentId: APPOINTMENT_ID,
                idempotencyKey: `alert:confirm-${RULE_ID}:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}`,
            }),
        );
    });

    it('mantém o envio manual liberado mesmo quando já existe solicitação de confirmação', async () => {
        hasConfirmationRequest.mockResolvedValue(true);
        vi.mocked(redisClient.set).mockResolvedValue('OK');

        const result = await service.send(source, 'actor-1');

        expect(result.message.id).toBe('outbox-1');
        expect(hasConfirmationRequest).not.toHaveBeenCalled();
        expect(enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                appointmentId: APPOINTMENT_ID,
                idempotencyKey: expect.stringMatching(new RegExp(`^alert:confirm-[^:]+:${APPOINTMENT_ID}:${STARTS_AT_EPOCH}$`)),
            }),
        );
        expect(cancelPendingConfirmationRequests).toHaveBeenCalledWith(APPOINTMENT_ID, STARTS_AT_EPOCH, 'outbox-1');
    });
});
