import type { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type {
    AppointmentQueueSyncInput,
    AppointmentQueueTicketSummary,
    IAppointmentQueueSync,
} from '@/modules/appointments/types/appointments.types';
import type { IQueuePanelRepository } from './queue-panel.repository';
import type { QueueTicketPriority, QueueTicketRecord, QueueTicketStatus } from './queue-panel.types';
import { deriveTicketPrefix, toClinicIsoDate } from './queue-panel.utils';
import type { TvPanelBroker } from './tv-panel.broker';

function toSummary(record: QueueTicketRecord): AppointmentQueueTicketSummary {
    return {
        id: record.id,
        ticketCode: record.ticketCode,
        priority: record.priority,
        status: record.status,
        callCount: record.callCount,
        locationName: record.locationNameSnapshot,
    };
}

function mapAppointmentStatusToTicketStatus(status: AppointmentQueueSyncInput['nextStatus']): QueueTicketStatus | null {
    if (status === 'in_progress') return 'in_service';
    if (status === 'completed') return 'completed';
    if (status === 'no_show') return 'no_show';
    if (status === 'cancelled') return 'cancelled';
    if (status === 'scheduled' || status === 'rescheduled' || status === 'confirmed' || status === 'waitlist') {
        return 'cancelled';
    }
    return null;
}

export class AppointmentQueueSyncService implements IAppointmentQueueSync {
    constructor(
        private readonly repository: IQueuePanelRepository,
        private readonly broker: TvPanelBroker,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    async syncAppointmentStatus(
        input: AppointmentQueueSyncInput,
        tx: TransactionClient,
    ): Promise<AppointmentQueueTicketSummary | null> {
        const { appointment, previousStatus, nextStatus, actorId, queuePriority } = input;
        const now = new Date();

        if (nextStatus === 'waiting_room') {
            const existing = await this.repository.findActiveQueueTicketByAppointmentId(appointment.id, tx);
            if (existing) {
                return toSummary(existing);
            }
            const priority: QueueTicketPriority = queuePriority ?? 'normal';
            const clinicDate = toClinicIsoDate(now);
            const prefix = deriveTicketPrefix(priority);
            const sequenceNumber = await this.repository.nextDailySequence(clinicDate, prefix, tx);
            const ticketCode = `${prefix}-${String(sequenceNumber).padStart(3, '0')}`;
            const created = await this.repository.insertQueueTicket(
                {
                    clinicDate,
                    prefix,
                    sequenceNumber,
                    ticketCode,
                    priority,
                    status: 'waiting',
                    appointmentId: appointment.id,
                    patientId: appointment.patientId,
                    patientNameSnapshot: appointment.patientName,
                    professionalId: appointment.professionalId,
                    professionalNameSnapshot: appointment.professionalName,
                    departmentId: appointment.departmentId,
                    departmentNameSnapshot: appointment.departmentName,
                    locationId: null,
                    locationNameSnapshot: null,
                    callCount: 0,
                    createdById: actorId,
                    updatedById: null,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.QUEUE_TICKET_CREATED,
                    entityType: 'queue_ticket',
                    entityId: created.id,
                    subjectId: created.patientId,
                    metadata: {
                        ticketCode: created.ticketCode,
                        priority: created.priority,
                        appointmentId: appointment.id,
                        departmentId: created.departmentId,
                        professionalId: created.professionalId,
                        source: 'appointment_check_in',
                    },
                },
                tx,
            );
            this.notifyPanelSoon();
            return toSummary(created);
        }

        if (!previousStatus || previousStatus === nextStatus) {
            return null;
        }
        const active = await this.repository.findActiveQueueTicketByAppointmentId(appointment.id, tx);
        if (!active) return null;
        const targetStatus = mapAppointmentStatusToTicketStatus(nextStatus);
        if (!targetStatus || targetStatus === active.status) {
            return toSummary(active);
        }
        const updated = await this.repository.updateQueueTicket(
            active.id,
            {
                status: targetStatus,
                updatedById: actorId,
                ...(targetStatus === 'in_service' ? { inServiceAt: active.inServiceAt ?? now } : {}),
                ...(targetStatus === 'completed' || targetStatus === 'no_show' || targetStatus === 'cancelled'
                    ? { finishedAt: active.finishedAt ?? now }
                    : {}),
            },
            tx,
        );
        if (!updated) return null;
        await this.auditLogger.record(
            {
                actorId,
                action: AUDIT_ACTIONS.QUEUE_TICKET_STATUS_CHANGED,
                entityType: 'queue_ticket',
                entityId: updated.id,
                subjectId: updated.patientId,
                metadata: {
                    ticketCode: updated.ticketCode,
                    previousStatus: active.status,
                    status: updated.status,
                    appointmentId: appointment.id,
                    source: 'appointment_sync',
                },
            },
            tx,
        );
        this.notifyPanelSoon();
        return toSummary(updated);
    }

    async findActiveTicketSummaries(appointmentIds: string[]): Promise<Map<string, AppointmentQueueTicketSummary>> {
        const map = new Map<string, AppointmentQueueTicketSummary>();
        if (appointmentIds.length === 0) return map;
        const tickets = await this.repository.findActiveQueueTicketsByAppointmentIds(appointmentIds);
        for (const ticket of tickets) {
            if (ticket.appointmentId) {
                map.set(ticket.appointmentId, toSummary(ticket));
            }
        }
        return map;
    }

    private notifyPanelSoon(): void {
        this.broker.publishSoon({ type: 'panel.updated' });
    }
}
