import { PERMISSIONS } from '@/common/constants/permissions';
import { TransactionClient } from '@/database';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import type { AppointmentRecord } from '@/modules/appointments/types/appointments.types';
import type { IMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import { describe, expect, it, vi } from 'vitest';
import type { IQueuePanelRepository } from '../queue-panel.repository';
import type { QueueTicketRecord } from '../queue-panel.types';
import { QueueTicketsService } from '../queue-tickets.service';
import type { TvPanelBroker } from '../tv-panel.broker';

function makeTicket(overrides: Partial<QueueTicketRecord> = {}): QueueTicketRecord {
    const now = new Date('2026-12-29T12:00:00.000Z');
    return {
        id: 'ticket-1',
        clinicDate: '2026-12-29',
        prefix: 'N',
        sequenceNumber: 1,
        ticketCode: 'N-001',
        priority: 'normal',
        status: 'waiting',
        appointmentId: 'appointment-1',
        patientId: 'patient-1',
        patientNameSnapshot: 'Maria Silva',
        professionalId: 'professional-1',
        professionalNameSnapshot: 'Dra. Ana',
        departmentId: null,
        departmentNameSnapshot: null,
        locationId: null,
        locationNameSnapshot: null,
        callCount: 0,
        calledAt: null,
        lastCalledAt: null,
        inServiceAt: null,
        finishedAt: null,
        lastCalledById: null,
        createdById: 'actor-1',
        updatedById: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

function makeAppointment(overrides: Partial<AppointmentRecord> = {}): AppointmentRecord {
    const now = new Date('2026-12-29T12:00:00.000Z');
    return {
        id: 'appointment-1',
        patientId: 'patient-1',
        patientName: 'Maria Silva',
        professionalId: 'professional-1',
        professionalName: 'Dra. Ana',
        departmentId: null,
        departmentName: null,
        startsAt: new Date('2026-12-29T13:00:00.000Z'),
        endsAt: new Date('2026-12-29T13:30:00.000Z'),
        type: 'consultation',
        status: 'waiting_room',
        waitingRoomAt: now,
        inProgressAt: null,
        completedAt: null,
        attendanceDurationSeconds: null,
        examDeliveryForecastDate: null,
        notes: null,
        createdById: 'actor-1',
        updatedById: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

function makeService(options: { ticket?: QueueTicketRecord; appointment?: AppointmentRecord | null } = {}) {
    const tx = {} as TransactionClient;
    let currentTicket = options.ticket ?? makeTicket();
    let currentAppointment = options.appointment === undefined ? makeAppointment() : options.appointment;

    const updateQueueTicket = vi.fn(async (_id: string, data: Partial<QueueTicketRecord>) => {
        currentTicket = { ...currentTicket, ...data, updatedAt: new Date() };
        return currentTicket;
    });
    const repository = {
        transaction: vi.fn(async (fn: (db: TransactionClient) => Promise<unknown>) => fn(tx)),
        findQueueTicketByIdForUpdate: vi.fn(async () => currentTicket),
        updateQueueTicket,
    } as unknown as IQueuePanelRepository;

    const appointmentUpdate = vi.fn(async (_id: string, data: Partial<AppointmentRecord>) => {
        if (!currentAppointment) return null;
        currentAppointment = { ...currentAppointment, ...data, updatedAt: new Date() };
        return currentAppointment;
    });
    const appointmentsRepository = {
        findById: vi.fn(async () => currentAppointment),
        findByIdForUpdate: vi.fn(async () => currentAppointment),
        update: appointmentUpdate,
    } as unknown as Pick<IAppointmentsRepository, 'findById' | 'findByIdForUpdate' | 'update'>;

    const auditRecord = vi.fn(async () => undefined);
    const auditLogger = {
        record: auditRecord,
        recordBestEffort: vi.fn(async () => undefined),
    } as unknown as IAuditLogger;
    const broker = { publishSoon: vi.fn() } as unknown as TvPanelBroker;
    const metricsVersionInvalidator: IMetricsVersionInvalidator = {
        invalidateAppointments: vi.fn(),
        invalidateFinancial: vi.fn(),
        invalidatePatients: vi.fn(),
    };
    const userPermissionsProvider = {
        getPermissions: vi.fn(async () => [PERMISSIONS.QUEUE_MANAGE]),
    };

    const service = new QueueTicketsService(
        repository,
        appointmentsRepository,
        {} as never,
        {} as never,
        {} as never,
        userPermissionsProvider as never,
        broker,
        auditLogger,
        metricsVersionInvalidator,
    );

    return {
        service,
        tx,
        appointmentUpdate,
        updateQueueTicket,
        auditRecord,
        broker,
        metricsVersionInvalidator,
    };
}

describe('[UNIT TEST]: Serviço de senhas do painel de TV', () => {
    it('ao marcar a senha como não compareceu, atualiza o agendamento vinculado, audita e invalida métricas', async () => {
        const { service, tx, appointmentUpdate, auditRecord, broker, metricsVersionInvalidator } = makeService();

        const result = await service.updateTicketStatus('ticket-1', { status: 'no_show' }, 'actor-1');

        expect(result.status).toBe('no_show');
        expect(result.finishedAt).toBeInstanceOf(Date);
        expect(appointmentUpdate).toHaveBeenCalledWith(
            'appointment-1',
            expect.objectContaining({
                status: 'no_show',
                waitingRoomAt: null,
                inProgressAt: null,
                completedAt: null,
                attendanceDurationSeconds: null,
                updatedById: 'actor-1',
            }),
            tx,
        );
        expect(auditRecord).toHaveBeenCalledWith(
            expect.objectContaining({
                actorId: 'actor-1',
                action: AUDIT_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                entityType: 'appointment',
                entityId: 'appointment-1',
                metadata: expect.objectContaining({
                    previousStatus: 'waiting_room',
                    status: 'no_show',
                    source: 'queue_ticket_no_show',
                    queueTicketId: 'ticket-1',
                    ticketCode: 'N-001',
                }),
            }),
            tx,
        );
        expect(metricsVersionInvalidator.invalidateAppointments).toHaveBeenCalledOnce();
        expect(broker.publishSoon).toHaveBeenCalledWith({ type: 'panel.updated' });
    });

    it('não sobrescreve agendamento já concluído ou cancelado ao marcar a senha como não compareceu', async () => {
        const completedAppointment = makeAppointment({ status: 'completed', completedAt: new Date(), attendanceDurationSeconds: 1800 });
        const { service, appointmentUpdate, auditRecord, metricsVersionInvalidator } = makeService({
            appointment: completedAppointment,
        });

        const result = await service.updateTicketStatus('ticket-1', { status: 'no_show' }, 'actor-1');

        expect(result.status).toBe('no_show');
        expect(appointmentUpdate).not.toHaveBeenCalled();
        expect(auditRecord).toHaveBeenCalledWith(
            expect.objectContaining({ action: AUDIT_ACTIONS.QUEUE_TICKET_STATUS_CHANGED }),
            expect.anything(),
        );
        expect(metricsVersionInvalidator.invalidateAppointments).not.toHaveBeenCalled();
    });

    it('não tenta atualizar agendamento quando a senha não possui vínculo', async () => {
        const { service, appointmentUpdate, metricsVersionInvalidator } = makeService({
            ticket: makeTicket({ appointmentId: null }),
        });

        const result = await service.updateTicketStatus('ticket-1', { status: 'no_show' }, 'actor-1');

        expect(result.status).toBe('no_show');
        expect(appointmentUpdate).not.toHaveBeenCalled();
        expect(metricsVersionInvalidator.invalidateAppointments).not.toHaveBeenCalled();
    });

    it('sincroniza agendamento pendente mesmo se a senha já estiver como não compareceu', async () => {
        const { service, appointmentUpdate, metricsVersionInvalidator } = makeService({
            ticket: makeTicket({ status: 'no_show', finishedAt: new Date('2026-12-29T12:30:00.000Z') }),
        });

        const result = await service.updateTicketStatus('ticket-1', { status: 'no_show' }, 'actor-1');

        expect(result.status).toBe('no_show');
        expect(appointmentUpdate).toHaveBeenCalledWith(
            'appointment-1',
            expect.objectContaining({ status: 'no_show', updatedById: 'actor-1' }),
            expect.anything(),
        );
        expect(metricsVersionInvalidator.invalidateAppointments).toHaveBeenCalledOnce();
    });
});
