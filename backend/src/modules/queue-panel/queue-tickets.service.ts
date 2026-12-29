import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import { IMetricsVersionInvalidator, noopMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import type { IQueuePanelRepository } from './queue-panel.repository';
import type { QueueTicketCallDTO, QueueTicketCreateDTO, QueueTicketStatusDTO, QueueTicketsListQuery } from './queue-panel.schemas';
import type { QueueTicketRecord, QueueTicketView } from './queue-panel.types';
import { deriveTicketPrefix, toClinicIsoDate } from './queue-panel.utils';
import type { TvPanelBroker } from './tv-panel.broker';

const PRIORITY_RANK: Record<QueueTicketRecord['priority'], number> = {
    urgent: 0,
    priority: 1,
    normal: 2,
};

const ACTIVE_STATUSES = new Set<QueueTicketRecord['status']>(['waiting', 'called']);

function sortQueueTickets(tickets: QueueTicketRecord[]): QueueTicketRecord[] {
    return [...tickets].sort((a, b) => {
        const aActive = ACTIVE_STATUSES.has(a.status) ? 0 : 1;
        const bActive = ACTIVE_STATUSES.has(b.status) ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        if (aActive === 0) {
            const priorityDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
            if (priorityDiff !== 0) return priorityDiff;
            return a.sequenceNumber - b.sequenceNumber;
        }
        const aTime = (a.finishedAt ?? a.lastCalledAt ?? a.updatedAt).getTime();
        const bTime = (b.finishedAt ?? b.lastCalledAt ?? b.updatedAt).getTime();
        return bTime - aTime;
    });
}

export class QueueTicketsService {
    constructor(
        private readonly repository: IQueuePanelRepository,
        private readonly appointmentsRepository: Pick<IAppointmentsRepository, 'findById' | 'findByIdForUpdate' | 'update'>,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly broker: TvPanelBroker,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly metricsVersionInvalidator: IMetricsVersionInvalidator = noopMetricsVersionInvalidator,
    ) {}

    async list(filters: QueueTicketsListQuery): Promise<{ clinicDate: string; tickets: QueueTicketView[] }> {
        const clinicDate = filters.clinicDate ?? toClinicIsoDate(new Date());
        const tickets = await this.repository.listQueueTickets({
            clinicDate,
            ...(filters.status ? { status: filters.status } : {}),
            ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
            ...(filters.professionalId ? { professionalId: filters.professionalId } : {}),
        });
        return { clinicDate, tickets: sortQueueTickets(tickets) };
    }

    async issueTicket(data: QueueTicketCreateDTO, actorId: string): Promise<QueueTicketView> {
        const priority = data.priority;
        let patientId: string | null = data.patientId ?? null;
        let patientNameSnapshot: string | null = data.patientName?.trim() || null;
        let professionalId: string | null = data.professionalId ?? null;
        let professionalNameSnapshot: string | null = null;
        let departmentId: string | null = data.departmentId ?? null;
        let departmentNameSnapshot: string | null = null;
        const appointmentId: string | null = data.appointmentId ?? null;

        if (appointmentId) {
            const appointment = await this.appointmentsRepository.findById(appointmentId, false);
            if (!appointment) {
                throw new AppError('Agendamento informado não encontrado.', 404);
            }
            if (appointment.status === 'cancelled' || appointment.status === 'completed' || appointment.status === 'no_show') {
                throw new AppError('Não é possível emitir senha para um agendamento encerrado.', 409);
            }
            patientId = appointment.patientId ?? patientId;
            patientNameSnapshot = appointment.patientName;
            professionalId = appointment.professionalId ?? professionalId;
            professionalNameSnapshot = appointment.professionalName;
            departmentId = appointment.departmentId ?? departmentId;
            departmentNameSnapshot = appointment.departmentName;
        } else {
            if (patientId) {
                const patient = await this.patientsRepository.findById(patientId);
                if (!patient) {
                    throw new AppError('Paciente informado não encontrado.', 400);
                }
                patientNameSnapshot = patient.socialName?.trim() || patient.fullName.trim() || patientNameSnapshot;
            }
            if (professionalId) {
                const professional = await this.usersRepository.findById(professionalId);
                if (!professional || !professional.isActive) {
                    throw new AppError('Profissional informado não encontrado ou inativo.', 400);
                }
                professionalNameSnapshot = `${professional.firstName} ${professional.lastName}`.trim();
            }
            if (departmentId) {
                const department = await this.departmentsRepository.findById(departmentId);
                if (!department) {
                    throw new AppError('Departamento informado não encontrado.', 400);
                }
                departmentNameSnapshot = department.name;
            }
        }

        const created = await this.repository.transaction(async (tx) => {
            if (appointmentId) {
                const existing = await this.repository.findActiveQueueTicketByAppointmentId(appointmentId, tx);
                if (existing) {
                    throw new AppError('Já existe uma senha ativa para este agendamento.', 409, 'QUEUE_ACTIVE_TICKET_EXISTS');
                }
            }
            const clinicDate = toClinicIsoDate(new Date());
            const prefix = deriveTicketPrefix(priority);
            const sequenceNumber = await this.repository.nextDailySequence(clinicDate, prefix, tx);
            const ticketCode = `${prefix}-${String(sequenceNumber).padStart(3, '0')}`;
            return this.repository.insertQueueTicket(
                {
                    clinicDate,
                    prefix,
                    sequenceNumber,
                    ticketCode,
                    priority,
                    status: 'waiting',
                    appointmentId,
                    patientId,
                    patientNameSnapshot,
                    professionalId,
                    professionalNameSnapshot,
                    departmentId,
                    departmentNameSnapshot,
                    callCount: 0,
                    createdById: actorId,
                    updatedById: null,
                },
                tx,
            );
        });

        await this.auditLogger.record({
            actorId,
            action: AUDIT_ACTIONS.QUEUE_TICKET_CREATED,
            entityType: 'queue_ticket',
            entityId: created.id,
            subjectId: created.patientId,
            metadata: {
                ticketCode: created.ticketCode,
                priority: created.priority,
                appointmentId: created.appointmentId,
                departmentId: created.departmentId,
                professionalId: created.professionalId,
                isWalkIn: !created.appointmentId,
            },
        });
        this.broker.publishSoon({ type: 'panel.updated' });
        return created;
    }

    async callTicket(id: string, data: QueueTicketCallDTO, actorId: string): Promise<QueueTicketView> {
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const location = await this.repository.findServiceLocationById(data.locationId);
        if (!location || !location.isActive) {
            throw new AppError('Sala ou guichê não encontrado ou inativo.', 400);
        }
        const outcome = await this.repository.transaction(async (tx) => {
            const ticket = await this.repository.findQueueTicketByIdForUpdate(id, tx);
            if (!ticket) {
                throw new AppError('Senha não encontrada.', 404);
            }
            await this.assertCanOperateTicket(ticket, actorId, permissions);
            if (ticket.status !== 'waiting' && ticket.status !== 'called') {
                throw new AppError('Esta senha não está mais aguardando chamada.', 409, 'QUEUE_TICKET_NOT_CALLABLE');
            }
            const now = new Date();
            const nextCallCount = ticket.callCount + 1;
            const updated = await this.repository.updateQueueTicket(
                ticket.id,
                {
                    status: 'called',
                    callCount: nextCallCount,
                    calledAt: ticket.calledAt ?? now,
                    lastCalledAt: now,
                    lastCalledById: actorId,
                    locationId: location.id,
                    locationNameSnapshot: location.name,
                    updatedById: actorId,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Senha não encontrada.', 404);
            }
            await this.repository.insertQueueCallEvent(
                {
                    ticketId: updated.id,
                    clinicDate: updated.clinicDate,
                    ticketCode: updated.ticketCode,
                    locationId: location.id,
                    locationName: location.name,
                    calledById: actorId,
                    callNumber: nextCallCount,
                    calledAt: now,
                },
                tx,
            );
            await this.auditLogger.record(
                {
                    actorId,
                    action: ticket.callCount === 0 ? AUDIT_ACTIONS.QUEUE_TICKET_CALLED : AUDIT_ACTIONS.QUEUE_TICKET_RECALLED,
                    entityType: 'queue_ticket',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        ticketCode: updated.ticketCode,
                        locationId: location.id,
                        locationName: location.name,
                        callCount: nextCallCount,
                        appointmentId: updated.appointmentId,
                        previousStatus: ticket.status,
                    },
                },
                tx,
            );
            return { ticket: updated };
        });
        this.broker.publishSoon({ type: 'panel.called' });
        return outcome.ticket;
    }

    async updateTicketStatus(id: string, data: QueueTicketStatusDTO, actorId: string): Promise<QueueTicketView> {
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const outcome = await this.repository.transaction(async (tx) => {
            const ticket = await this.repository.findQueueTicketByIdForUpdate(id, tx);
            if (!ticket) {
                throw new AppError('Senha não encontrada.', 404);
            }
            const canManage = await this.assertCanOperateTicket(ticket, actorId, permissions);
            if (data.priority !== undefined && !canManage) {
                throw new AppError('Apenas usuários com permissão de gerenciar fila podem alterar a prioridade.', 403);
            }
            if (data.status === undefined && data.priority === undefined) {
                return { ticket, changed: false, appointmentSynced: false };
            }
            if (data.status === 'in_service') {
                const isLinkedProfessional = ticket.professionalId !== null && ticket.professionalId === actorId;
                const isUnlinkedManagedByQueue = ticket.professionalId === null && canManage;
                if (!isLinkedProfessional && !isUnlinkedManagedByQueue) {
                    throw new AppError('Apenas o profissional vinculado ao paciente pode iniciar o atendimento.', 403, 'QUEUE_TICKET_START_OWNER_ONLY');
                }
            }
            const statusChanged = data.status !== undefined && data.status !== ticket.status;
            const priorityChanged = data.priority !== undefined && data.priority !== ticket.priority;
            if (!statusChanged && !priorityChanged) {
                const appointmentSynced =
                    data.status === 'no_show' ? await this.syncLinkedAppointmentNoShow(ticket, actorId, tx) : false;
                return { ticket, changed: false, appointmentSynced };
            }
            const now = new Date();
            const patch: Parameters<IQueuePanelRepository['updateQueueTicket']>[1] = {
                updatedById: actorId,
                ...(data.priority !== undefined ? { priority: data.priority } : {}),
            };
            if (data.status !== undefined) {
                patch.status = data.status;
                if (data.status === 'in_service') {
                    patch.inServiceAt = ticket.inServiceAt ?? now;
                }
                if (data.status === 'completed' || data.status === 'no_show' || data.status === 'cancelled') {
                    patch.finishedAt = ticket.finishedAt ?? now;
                }
            }
            const updated = await this.repository.updateQueueTicket(ticket.id, patch, tx);
            if (!updated) {
                throw new AppError('Senha não encontrada.', 404);
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.QUEUE_TICKET_STATUS_CHANGED,
                    entityType: 'queue_ticket',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        ticketCode: updated.ticketCode,
                        previousStatus: ticket.status,
                        ...(data.status !== undefined ? { status: updated.status } : {}),
                        ...(data.priority !== undefined ? { priority: updated.priority } : {}),
                        appointmentId: updated.appointmentId,
                    },
                },
                tx,
            );
            const appointmentSynced = updated.status === 'no_show' ? await this.syncLinkedAppointmentNoShow(updated, actorId, tx) : false;
            return { ticket: updated, changed: true, appointmentSynced };
        });
        if (outcome.changed || outcome.appointmentSynced) {
            this.broker.publishSoon({ type: 'panel.updated' });
        }
        if (outcome.appointmentSynced) {
            this.metricsVersionInvalidator.invalidateAppointments();
        }
        return outcome.ticket;
    }

    /**
     * Mantém o agendamento vinculado coerente quando a senha é marcada como não comparecida no painel.
     * Ignora agendamentos já finalizados para não sobrescrever um atendimento concluído/cancelado.
     */
    private async syncLinkedAppointmentNoShow(ticket: QueueTicketRecord, actorId: string, tx: TransactionClient): Promise<boolean> {
        if (!ticket.appointmentId) {
            return false;
        }
        const appointment = await this.appointmentsRepository.findByIdForUpdate(ticket.appointmentId, tx);
        if (!appointment) {
            return false;
        }
        if (appointment.status === 'no_show' || appointment.status === 'completed' || appointment.status === 'cancelled') {
            return false;
        }
        const hasSavedAttendance = appointment.attendanceDurationSeconds !== null;
        const updated = await this.appointmentsRepository.update(
            appointment.id,
            {
                status: 'no_show',
                waitingRoomAt: null,
                inProgressAt: hasSavedAttendance ? appointment.inProgressAt : null,
                completedAt: hasSavedAttendance ? appointment.completedAt : null,
                attendanceDurationSeconds: hasSavedAttendance ? appointment.attendanceDurationSeconds : null,
                updatedById: actorId,
            },
            tx,
        );
        if (!updated) {
            return false;
        }
        await this.auditLogger.record(
            {
                actorId,
                action: AUDIT_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                entityType: 'appointment',
                entityId: updated.id,
                subjectId: updated.patientId,
                metadata: {
                    previousStatus: appointment.status,
                    status: updated.status,
                    source: 'queue_ticket_no_show',
                    queueTicketId: ticket.id,
                    ticketCode: ticket.ticketCode,
                },
            },
            tx,
        );
        return true;
    }

    private async assertCanOperateTicket(ticket: QueueTicketRecord, actorId: string, permissions: readonly string[]): Promise<boolean> {
        const canManage = permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.QUEUE_MANAGE);
        if (canManage) return true;
        if (!permissions.includes(PERMISSIONS.APPOINTMENTS_UPDATE)) {
            throw new AppError('Acesso negado. Você não possui permissão para operar esta senha.', 403);
        }
        if (!ticket.appointmentId) {
            throw new AppError('Acesso negado. Senhas avulsas exigem permissão de gerenciar fila.', 403);
        }
        const appointment = await this.appointmentsRepository.findById(ticket.appointmentId, false);
        if (!appointment || appointment.professionalId !== actorId) {
            throw new AppError('Apenas o profissional responsável pelo agendamento pode operar esta senha.', 403);
        }
        if (appointment.status !== 'waiting_room') {
            throw new AppError('A senha só pode ser chamada enquanto o paciente aguarda atendimento.', 409, 'QUEUE_APPOINTMENT_NOT_WAITING');
        }
        return false;
    }
}
