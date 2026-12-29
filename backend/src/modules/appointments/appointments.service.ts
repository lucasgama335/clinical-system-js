import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import { TransactionClient } from '@/database';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import { resolveActorDisplayName } from '@/modules/patients/shared/actor-display-name';
import { hasGlobalPatientAccess, IPatientAccessLinkRepository, PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import { IPatientViewDedupeCache, shouldAuditPatientView } from '@/modules/patients/shared/view-dedupe';
import { IPatientActivityTracker, noopPatientActivityTracker } from '@/modules/patients/shared/patient-activity-tracker';
import { IMetricsVersionInvalidator, noopMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import { buildUploadContentUrl } from '@/modules/uploads/utils/uploads.helpers';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { canManageProfessionalSchedule, canReadAppointment, resolveAppointmentAccessPolicy, resolveAppointmentVisibilityScope } from './appointments-access-policy';
import { IAppointmentGrantsRepository } from './repositories/appointment-grants.repository';
import { IAppointmentsRepository } from './repositories/appointments.repository';
import {
    AppointmentsConflictsQuery,
    AppointmentsSummaryQuery,
    clinicDateBoundaryToDate,
    CreateAppointmentDTO,
    toClinicIsoDate,
    toClinicTimeHHmm,
    UpdateAppointmentDTO,
    UpdateAppointmentStatusDTO,
} from './schemas/appointments.schemas';
import {
    ActiveAttendanceResponse,
    AppointmentAccessPolicy,
    AppointmentAccessSummary,
    AppointmentConflictItem,
    AppointmentDetailView,
    AppointmentProfessionalOption,
    AppointmentQueueTicketSummary,
    AppointmentRecord,
    IAppointmentQueueSync,
    AppointmentsDailySummary,
    AppointmentsListFilters,
    AppointmentsListResponse,
    AppointmentsSummaryResponse,
    AppointmentStatus,
    AppointmentType,
    AppointmentView,
    UpdateAppointmentPersistenceInput,
    WaitingQueueResponse,
} from './types/appointments.types';

const STATUS_LABELS: Record<AppointmentStatus, string> = {
    scheduled: 'Agendado',
    rescheduled: 'Remarcado',
    confirmed: 'Confirmado',
    waiting_room: 'Aguardando Atendimento',
    in_progress: 'Em Atendimento',
    completed: 'Atendido',
    cancelled: 'Cancelado',
    no_show: 'Não Compareceu',
    waitlist: 'Lista de Espera',
};

const TYPE_LABELS: Record<AppointmentType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno Autorizado',
};

const MIN_DURATION_MS = 5 * 60 * 1000;
const MAX_DURATION_MS = 12 * 60 * 60 * 1000;

interface AppointmentViewAvatars {
    professionalAvatarUrl: string | null;
    patientAvatarUrl: string | null;
}

function toAvatarUrl(avatarUploadId: string | null | undefined): string | null {
    return typeof avatarUploadId === 'string' && avatarUploadId.length > 0 ? buildUploadContentUrl(avatarUploadId) : null;
}

function applyPatientAvatarVisibility(view: AppointmentView, actorId: string, canViewAllPatientAvatars: boolean): AppointmentView {
    if (view.patientAvatarUrl === null) {
        return view;
    }
    if (canViewAllPatientAvatars || (view.patientId !== null && view.professionalId === actorId && view.status !== 'cancelled')) {
        return view;
    }
    return {
        ...view,
        patientAvatarUrl: null,
    };
}

function formatDateBr(isoDate: string): string {
    const [y, m, d] = isoDate.split('-');
    return y && m && d ? `${d}/${m}/${y}` : isoDate;
}

function formatDurationSecondsBr(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const seconds = safe % 60;
    if (hours > 0) {
        if (seconds === 0) {
            return minutes === 0 ? `${hours}h` : `${hours}h ${String(minutes).padStart(2, '0')}m`;
        }
        return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
    }
    if (minutes > 0) {
        return seconds === 0 ? `${minutes} min` : `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    }
    return `${seconds}s`;
}

function resolveAttendanceTimestamps(
    existing: Pick<AppointmentRecord, 'status' | 'waitingRoomAt' | 'inProgressAt' | 'completedAt' | 'attendanceDurationSeconds'> | null,
    nextStatus: AppointmentStatus,
    now = new Date(),
): {
    waitingRoomAt: Date | null;
    inProgressAt: Date | null;
    completedAt: Date | null;
    attendanceDurationSeconds: number | null;
} {
    const hasSavedAttendance = existing !== null && existing.attendanceDurationSeconds !== null;
    if (nextStatus === 'in_progress') {
        if (existing?.status === 'in_progress') {
            return {
                waitingRoomAt: existing.waitingRoomAt ?? null,
                inProgressAt: existing.inProgressAt ?? now,
                completedAt: null,
                attendanceDurationSeconds: null,
            };
        }
        return {
            waitingRoomAt: existing?.waitingRoomAt ?? null,
            inProgressAt: now,
            completedAt: null,
            attendanceDurationSeconds: null,
        };
    }
    if (nextStatus === 'completed') {
        if (existing?.status === 'completed') {
            return {
                waitingRoomAt: existing.waitingRoomAt ?? null,
                inProgressAt: existing.inProgressAt,
                completedAt: existing.completedAt ?? now,
                attendanceDurationSeconds: existing.attendanceDurationSeconds,
            };
        }
        if (existing?.status === 'in_progress' && existing.inProgressAt) {
            const elapsedSeconds = Math.max(0, Math.round((now.getTime() - existing.inProgressAt.getTime()) / 1000));
            return {
                waitingRoomAt: existing.waitingRoomAt ?? null,
                inProgressAt: existing.inProgressAt,
                completedAt: now,
                attendanceDurationSeconds: elapsedSeconds,
            };
        }
        if (hasSavedAttendance) {
            return {
                waitingRoomAt: existing.waitingRoomAt ?? null,
                inProgressAt: existing.inProgressAt,
                completedAt: existing.completedAt ?? now,
                attendanceDurationSeconds: existing.attendanceDurationSeconds,
            };
        }
        return {
            waitingRoomAt: existing?.waitingRoomAt ?? null,
            inProgressAt: null,
            completedAt: now,
            attendanceDurationSeconds: null,
        };
    }
    if (nextStatus === 'waiting_room') {
        return {
            waitingRoomAt: existing?.status === 'waiting_room' ? (existing.waitingRoomAt ?? now) : now,
            inProgressAt: hasSavedAttendance ? existing.inProgressAt : null,
            completedAt: hasSavedAttendance ? existing.completedAt : null,
            attendanceDurationSeconds: hasSavedAttendance ? existing.attendanceDurationSeconds : null,
        };
    }
    return {
        waitingRoomAt: null,
        inProgressAt: hasSavedAttendance ? existing.inProgressAt : null,
        completedAt: hasSavedAttendance ? existing.completedAt : null,
        attendanceDurationSeconds: hasSavedAttendance ? existing.attendanceDurationSeconds : null,
    };
}

function toViewFromRecord(record: AppointmentRecord, avatars: AppointmentViewAvatars = { professionalAvatarUrl: null, patientAvatarUrl: null }): AppointmentView {
    return {
        id: record.id,
        patientId: record.patientId,
        patientName: record.patientName,
        patientAvatarUrl: avatars.patientAvatarUrl,
        professionalId: record.professionalId,
        professionalName: record.professionalName,
        professionalAvatarUrl: avatars.professionalAvatarUrl,
        departmentId: record.departmentId,
        departmentName: record.departmentName,
        date: toClinicIsoDate(record.startsAt),
        startTime: toClinicTimeHHmm(record.startsAt),
        endTime: toClinicTimeHHmm(record.endsAt),
        startsAt: record.startsAt,
        endsAt: record.endsAt,
        type: record.type,
        status: record.status,
        waitingRoomAt: record.waitingRoomAt,
        inProgressAt: record.inProgressAt,
        completedAt: record.completedAt,
        attendanceDurationSeconds: record.attendanceDurationSeconds,
        examDeliveryForecastDate: record.examDeliveryForecastDate ?? null,
        notes: record.notes,
        createdById: record.createdById,
        updatedById: record.updatedById,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

function assertValidTimeRange(startsAt: Date, endsAt: Date): void {
    const diff = endsAt.getTime() - startsAt.getTime();
    if (diff <= 0) {
        throw new AppError('O horário de término deve ser posterior ao horário de início.', 400);
    }
    if (diff < MIN_DURATION_MS) {
        throw new AppError('A duração mínima de um agendamento é de 5 minutos.', 400);
    }
    if (diff > MAX_DURATION_MS) {
        throw new AppError('A duração máxima de um agendamento é de 12 horas.', 400);
    }
    if (toClinicIsoDate(startsAt) !== toClinicIsoDate(endsAt)) {
        throw new AppError('O agendamento deve iniciar e terminar no mesmo dia.', 400);
    }
}

export class AppointmentsService {
    constructor(
        private readonly appointmentsRepository: IAppointmentsRepository,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'> & Partial<Pick<IPatientAccessLinkRepository, 'hasDirectLinkToPatient'>>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly departmentsRepository: Pick<IDepartmentsRepository, 'findById'>,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly timelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly grantsRepository?: IAppointmentGrantsRepository,
        private readonly viewDedupeCache?: IPatientViewDedupeCache,
        private readonly patientAccessPolicy?: PatientAccessPolicy,
        private readonly queueSync?: IAppointmentQueueSync,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
        private readonly metricsVersionInvalidator: IMetricsVersionInvalidator = noopMetricsVersionInvalidator,
    ) {}

    private resolvePolicy(actorId: string, operation: string, entityId?: string | null) {
        return resolveAppointmentAccessPolicy(
            {
                userPermissionsProvider: this.userPermissionsProvider,
                grantsRepository: this.grantsRepository,
                auditLogger: this.auditLogger,
            },
            actorId,
            operation,
            entityId,
        );
    }

    private async resolveViewAvatars(
        record: AppointmentRecord,
        actorId: string,
        actorPermissions: readonly string[],
        prefetched?: {
            professionalAvatarUploadId?: string | null;
            patientAvatarUploadId?: string | null;
        },
    ): Promise<AppointmentViewAvatars> {
        let professionalAvatarUploadId = prefetched?.professionalAvatarUploadId;
        if (professionalAvatarUploadId === undefined && record.professionalId) {
            const professional = await this.usersRepository.findById(record.professionalId);
            professionalAvatarUploadId = professional?.avatarUploadId ?? null;
        }

        const canReadPatientAvatar =
            record.patientId !== null && (hasGlobalPatientAccess(actorPermissions) || (record.professionalId === actorId && record.status !== 'cancelled'));

        let patientAvatarUploadId: string | null = null;
        if (canReadPatientAvatar && record.patientId) {
            if (prefetched?.patientAvatarUploadId !== undefined) {
                patientAvatarUploadId = prefetched.patientAvatarUploadId;
            } else {
                const patient = await this.patientsRepository.findById(record.patientId);
                patientAvatarUploadId = patient?.avatarUploadId ?? null;
            }
        }

        return {
            professionalAvatarUrl: toAvatarUrl(professionalAvatarUploadId ?? null),
            patientAvatarUrl: toAvatarUrl(patientAvatarUploadId),
        };
    }

    async getAccessSummary(actorId: string): Promise<AppointmentAccessSummary> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const scope = resolveAppointmentVisibilityScope(actorPermissions);
        const activeGrants =
            scope !== 'all' && this.grantsRepository ? await this.grantsRepository.findActiveGrantsForUser(actorId) : { readProfessionalIds: [], manageProfessionalIds: [] };
        const hasActiveGrants = activeGrants.readProfessionalIds.length > 0 || activeGrants.manageProfessionalIds.length > 0;
        const canAccess = scope !== null || hasActiveGrants || actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE);
        return {
            canAccess,
            visibilityScope: scope ?? 'none',
            hasActiveGrants,
        };
    }

    async getActiveAttendance(actorId: string): Promise<ActiveAttendanceResponse> {
        assertActorId(actorId);
        const appointment = await this.appointmentsRepository.findActiveInProgressViewByProfessional(actorId);
        if (!appointment) {
            return {
                appointment: null,
                canComplete: false,
            };
        }
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canComplete = actorPermissions.includes(PERMISSIONS.ALL) || actorPermissions.includes(PERMISSIONS.APPOINTMENTS_UPDATE);
        return {
            appointment: applyPatientAvatarVisibility(appointment, actorId, hasGlobalPatientAccess(actorPermissions)),
            canComplete,
        };
    }

    async getWaitingQueue(actorId: string): Promise<WaitingQueueResponse> {
        assertActorId(actorId);
        const actorPermissions = await this.userPermissionsProvider.getPermissions(actorId);
        const scope = resolveAppointmentVisibilityScope(actorPermissions);
        const activeGrants =
            scope !== 'all' && this.grantsRepository ? await this.grantsRepository.findActiveGrantsForUser(actorId) : { readProfessionalIds: [], manageProfessionalIds: [] };
        const hasAnyAccess = scope !== null || activeGrants.readProfessionalIds.length > 0 || activeGrants.manageProfessionalIds.length > 0;
        if (!hasAnyAccess) {
            return {
                items: [],
                isMultiSchedule: false,
            };
        }
        const policy: AppointmentAccessPolicy = {
            actorId,
            scope: scope ?? 'none',
            grantedReadProfessionalIds: activeGrants.readProfessionalIds,
            grantedManageProfessionalIds: activeGrants.manageProfessionalIds,
        };
        const rawItems = await this.appointmentsRepository.findWaitingQueue(policy);
        const canViewAllPatientAvatars = hasGlobalPatientAccess(actorPermissions);
        const ticketSummaries = this.queueSync ? await this.queueSync.findActiveTicketSummaries(rawItems.map((item) => item.id)) : null;
        const items = rawItems.map((item) => {
            const base = applyPatientAvatarVisibility(item, actorId, canViewAllPatientAvatars);
            return ticketSummaries ? { ...base, queueTicket: ticketSummaries.get(item.id) ?? null } : base;
        });
        const isMultiSchedule = scope === 'all' || activeGrants.readProfessionalIds.some((id) => id !== actorId) || activeGrants.manageProfessionalIds.some((id) => id !== actorId);
        return {
            items,
            isMultiSchedule,
        };
    }

    private async assertCanManageSchedule(
        policy: AppointmentAccessPolicy,
        actorPermissions: readonly string[],
        professionalId: string | null,
        requiredOwnPermission: string,
        actorId: string,
        operation: string,
        entityId?: string | null,
    ): Promise<void> {
        if (canManageProfessionalSchedule(professionalId, policy, actorPermissions, requiredOwnPermission)) {
            return;
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'appointment',
            entityId: entityId ?? null,
            metadata: {
                reason: 'appointment_manage_scope_denied',
                attemptedOperation: operation,
                visibilityScope: policy.scope,
            },
        });
        throw new AppError('Acesso negado. Você não possui permissão para gerenciar a agenda deste profissional.', 403);
    }

    private async resolveDepartmentSnapshot(departmentId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) {
            return { id: null, name: null };
        }
        const department = await this.departmentsRepository.findById(departmentId);
        if (!department) {
            throw new AppError('Departamento ou especialidade informado não encontrado.', 400);
        }
        return { id: department.id, name: department.name };
    }

    private async resolvePatientSnapshot(
        patientId: string | null | undefined,
        rawPatientName: string | null | undefined,
        actorPermissions: readonly string[],
        actorId: string,
        existingPatientId?: string | null,
    ): Promise<{ id: string | null; name: string; avatarUploadId: string | null }> {
        if (patientId) {
            const isLinkingNewOrChangedPatient = existingPatientId === undefined || patientId !== existingPatientId;
            const hasGlobalPatients = hasGlobalPatientAccess(actorPermissions);
            const canViewPatients = hasGlobalPatients || actorPermissions.includes(PERMISSIONS.PATIENTS_SHOW);
            if (isLinkingNewOrChangedPatient && !canViewPatients) {
                await this.auditLogger.recordBestEffort({
                    actorId,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'patient',
                    entityId: patientId,
                    subjectId: patientId,
                    metadata: { reason: 'missing_patients_show_for_appointment_link' },
                });
                throw new AppError('Acesso negado. Você não possui permissão para vincular pacientes cadastrados.', 403);
            }
            if (isLinkingNewOrChangedPatient && !hasGlobalPatients && this.patientAccessPolicy) {
                await this.patientAccessPolicy.assertCanAccessPatient(actorId, patientId, 'appointment_link_patient');
            }
            const patient = await this.patientsRepository.findById(patientId);
            if (!patient) {
                throw new AppError('Paciente informado não encontrado.', 404);
            }
            const displayName = (patient.socialName ?? '').trim() || patient.fullName.trim();
            return {
                id: patient.id,
                name: displayName,
                avatarUploadId: patient.avatarUploadId ?? null,
            };
        }
        const normalized = rawPatientName?.trim() ?? '';
        if (normalized.length < 2) {
            throw new AppError('Selecione um paciente cadastrado ou informe o nome do paciente avulso.', 400);
        }
        return { id: null, name: normalized, avatarUploadId: null };
    }

    async list(actorId: string, filters: AppointmentsListFilters): Promise<AppointmentsListResponse> {
        const { policy, actorPermissions, hasActiveGrants } = await this.resolvePolicy(actorId, 'list');
        const { appointments: rawList, truncated } = await this.appointmentsRepository.findMany(policy, filters);
        const canViewAllPatientAvatars = hasGlobalPatientAccess(actorPermissions);
        const ticketSummaries = this.queueSync ? await this.queueSync.findActiveTicketSummaries(rawList.map((item) => item.id)) : null;
        const list = rawList.map((item) => {
            const base = applyPatientAvatarVisibility(item, actorId, canViewAllPatientAvatars);
            return ticketSummaries ? { ...base, queueTicket: ticketSummaries.get(item.id) ?? null } : base;
        });
        return {
            appointments: list,
            meta: {
                total: list.length,
                truncated,
                visibilityScope: policy.scope,
                hasActiveGrants,
            },
        };
    }

    async getSummary(actorId: string, query: AppointmentsSummaryQuery): Promise<AppointmentsSummaryResponse> {
        const { policy, actorPermissions, hasActiveGrants } = await this.resolvePolicy(actorId, 'summary');
        const dayStart = clinicDateBoundaryToDate(query.selectedDate, 'start');
        const dayEnd = clinicDateBoundaryToDate(query.selectedDate, 'end');
        const [countByDate, countByProfessional, countByStatus, dayStatusCounts, rawNextPending] = await Promise.all([
            this.appointmentsRepository.countByDateInRange(policy, query.calendarStartDate, query.calendarEndDate, query.professionalId),
            this.appointmentsRepository.countByProfessionalInRange(policy, query.startDate, query.endDate),
            this.appointmentsRepository.countByStatusInRange(policy, query.startDate, query.endDate, query.professionalId),
            this.appointmentsRepository.countByStatusInRange(policy, dayStart, dayEnd, query.professionalId),
            this.appointmentsRepository.findNextPendingInRange(policy, dayStart, dayEnd, query.professionalId),
        ]);
        const nextPending = rawNextPending ? applyPatientAvatarVisibility(rawNextPending, actorId, hasGlobalPatientAccess(actorPermissions)) : null;
        const dailySummary: AppointmentsDailySummary = {
            totalActive: dayStatusCounts.all - dayStatusCounts.cancelled,
            scheduledCount: dayStatusCounts.scheduled,
            rescheduledCount: dayStatusCounts.rescheduled,
            confirmedCount: dayStatusCounts.confirmed,
            waitingRoomCount: dayStatusCounts.waiting_room,
            inProgressCount: dayStatusCounts.in_progress,
            completedCount: dayStatusCounts.completed,
            noShowCount: dayStatusCounts.no_show,
            waitlistCount: dayStatusCounts.waitlist,
            nextPending,
        };
        return {
            countByDate,
            countByProfessional,
            countByStatus,
            dailySummary,
            meta: {
                visibilityScope: policy.scope,
                hasActiveGrants,
            },
        };
    }

    async listProfessionals(actorId: string): Promise<AppointmentProfessionalOption[]> {
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'list_professionals');
        return this.appointmentsRepository.listProfessionals(policy, actorPermissions);
    }

    async checkConflicts(actorId: string, query: AppointmentsConflictsQuery): Promise<AppointmentConflictItem[]> {
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'check_conflicts');
        const canWrite =
            canManageProfessionalSchedule(query.professionalId, policy, actorPermissions, PERMISSIONS.APPOINTMENTS_CREATE) ||
            canManageProfessionalSchedule(query.professionalId, policy, actorPermissions, PERMISSIONS.APPOINTMENTS_UPDATE);
        if (!canWrite) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'appointment',
                metadata: {
                    reason: 'appointment_conflicts_scope_denied',
                    targetProfessionalId: query.professionalId,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para verificar conflitos deste profissional.', 403);
        }
        return this.appointmentsRepository.findConflicts(query.professionalId, query.startsAt, query.endsAt, query.excludeId);
    }

    async show(id: string, actorId: string): Promise<AppointmentDetailView> {
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'show', id);
        const hasGlobalPatients = hasGlobalPatientAccess(actorPermissions);
        const canViewPatients = hasGlobalPatients || actorPermissions.includes(PERMISSIONS.PATIENTS_SHOW);
        const detail = await this.appointmentsRepository.findById(id, canViewPatients);
        if (!detail) {
            throw new AppError('Agendamento não encontrado.', 404);
        }
        if (!canReadAppointment({ professionalId: detail.professionalId }, policy)) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'appointment',
                entityId: detail.id,
                subjectId: detail.patientId,
                metadata: {
                    reason: 'appointment_scope_denied',
                    visibilityScope: policy.scope,
                },
            });
            throw new AppError('Acesso negado. Você não possui permissão para visualizar este agendamento.', 403);
        }
        const canReadPatientRecord =
            hasGlobalPatients ||
            (detail.patientId !== null &&
                ((detail.professionalId === actorId && detail.status !== 'cancelled') ||
                    (typeof this.patientsRepository.hasDirectLinkToPatient === 'function'
                        ? await this.patientsRepository.hasDirectLinkToPatient(actorId, detail.patientId)
                        : false)));

        const shouldAudit = await shouldAuditPatientView(this.viewDedupeCache, `audit:appointment-view:${actorId}:${detail.id}`);
        if (shouldAudit) {
            await this.auditLogger.recordBestEffort({
                actorId,
                action: AUDIT_ACTIONS.APPOINTMENT_VIEWED,
                entityType: 'appointment',
                entityId: detail.id,
                subjectId: detail.patientId,
                metadata: {
                    includesLinkedPatient: canReadPatientRecord && detail.linkedPatient !== null,
                },
            });
        }
        const ticketSummaries = this.queueSync ? await this.queueSync.findActiveTicketSummaries([detail.id]) : null;
        const enrichedDetail: AppointmentDetailView = ticketSummaries ? { ...detail, queueTicket: ticketSummaries.get(detail.id) ?? null } : detail;
        if (canReadPatientRecord) {
            return enrichedDetail;
        }
        return {
            ...enrichedDetail,
            patientAvatarUrl: null,
            linkedPatient: null,
        };
    }

    private async assertOwnerToStartAttendance(professionalId: string | null, actorId: string, operation: string, entityId?: string | null): Promise<void> {
        if (professionalId === actorId) {
            return;
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'appointment',
            entityId: entityId ?? null,
            metadata: {
                reason: 'appointment_start_requires_schedule_owner',
                attemptedOperation: operation,
                professionalId,
            },
        });
        throw new AppError('Apenas o profissional responsável pela agenda pode iniciar o atendimento.', 403, 'APPOINTMENT_START_OWNER_ONLY');
    }

    private async assertSingleInProgressForProfessional(professionalId: string, excludeId: string | undefined, tx: TransactionClient): Promise<void> {
        const active = await this.appointmentsRepository.findInProgressByProfessional(professionalId, excludeId, tx);
        if (active) {
            throw new AppError(
                `Já existe um atendimento em andamento para este profissional (${active.patientName}, ${active.startTime}–${active.endTime}). Conclua ou altere o atendimento atual antes de iniciar outro.`,
                409,
                'PROFESSIONAL_ALREADY_IN_PROGRESS',
            );
        }
    }

    async create(data: CreateAppointmentDTO, actorId: string): Promise<AppointmentView> {
        assertActorId(actorId);
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'create');
        const professional = await this.usersRepository.findById(data.professionalId);
        if (!professional || !professional.isActive) {
            throw new AppError('Profissional responsável não encontrado ou inativo.', 400);
        }
        await this.assertCanManageSchedule(policy, actorPermissions, professional.id, PERMISSIONS.APPOINTMENTS_CREATE, actorId, 'create');
        const departmentSnapshot = await this.resolveDepartmentSnapshot(data.departmentId);
        const patientSnapshot = await this.resolvePatientSnapshot(data.patientId, data.patientName, actorPermissions, actorId);
        const professionalName = `${professional.firstName} ${professional.lastName}`.trim();
        const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId);
        const created = await this.appointmentsRepository.transaction(async (tx) => {
            if (data.status === 'in_progress') {
                await this.assertOwnerToStartAttendance(professional.id, actorId, 'create');
                await this.appointmentsRepository.acquireProfessionalLock(professional.id, tx);
                await this.assertSingleInProgressForProfessional(professional.id, undefined, tx);
            }
            const initialTimestamps = resolveAttendanceTimestamps(null, data.status);
            const inserted = await this.appointmentsRepository.create(
                {
                    patientId: patientSnapshot.id,
                    patientName: patientSnapshot.name,
                    professionalId: professional.id,
                    professionalName,
                    departmentId: departmentSnapshot.id,
                    departmentName: departmentSnapshot.name,
                    startsAt: data.startsAt,
                    endsAt: data.endsAt,
                    type: data.type,
                    status: data.status,
                    waitingRoomAt: initialTimestamps.waitingRoomAt,
                    inProgressAt: initialTimestamps.inProgressAt,
                    completedAt: initialTimestamps.completedAt,
                    attendanceDurationSeconds: initialTimestamps.attendanceDurationSeconds,
                    examDeliveryForecastDate: data.type === 'exam' ? (data.examDeliveryForecastDate ?? null) : null,
                    notes: data.notes ?? null,
                    createdById: actorId,
                    updatedById: null,
                },
                tx,
            );
            const view = toViewFromRecord(inserted);
            if (inserted.patientId) {
                await this.timelineRecorder.record(
                    {
                        patientId: inserted.patientId,
                        actorId,
                        actorName: actorDisplayName,
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_CREATED,
                        title: `${TYPE_LABELS[inserted.type]} agendada`,
                        summary: `${formatDateBr(view.date)} às ${view.startTime}–${view.endTime} com ${professionalName} (${STATUS_LABELS[inserted.status]}).`,
                        entityType: 'appointment',
                        entityId: inserted.id,
                        metadata: {
                            professionalId: inserted.professionalId,
                            departmentId: inserted.departmentId,
                            type: inserted.type,
                            status: inserted.status,
                        },
                        occurredAt: inserted.createdAt,
                    },
                    tx,
                );
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_CREATED,
                    entityType: 'appointment',
                    entityId: inserted.id,
                    subjectId: inserted.patientId,
                    metadata: {
                        professionalId: inserted.professionalId,
                        departmentId: inserted.departmentId,
                        type: inserted.type,
                        status: inserted.status,
                        isWalkIn: inserted.patientId === null,
                    },
                },
                tx,
            );
            await this.queueSync?.syncAppointmentStatus(
                {
                    appointment: inserted,
                    previousStatus: null,
                    nextStatus: inserted.status,
                    actorId,
                },
                tx,
            );
            if (inserted.patientId && ['waiting_room', 'in_progress', 'completed'].includes(inserted.status)) {
                await this.patientActivityTracker.touchActivity(
                    {
                        patientId: inserted.patientId,
                        activityType: 'appointment',
                        occurredAt: inserted.completedAt ?? inserted.inProgressAt ?? inserted.waitingRoomAt ?? inserted.startsAt,
                        departmentId: inserted.departmentId,
                        professionalId: inserted.professionalId,
                        completedAt: inserted.completedAt,
                    },
                    tx,
                );
            }
            return inserted;
        });
        this.metricsVersionInvalidator.invalidateAppointments();
        const avatars = await this.resolveViewAvatars(created, actorId, actorPermissions, {
            professionalAvatarUploadId: professional.avatarUploadId ?? null,
            patientAvatarUploadId: patientSnapshot.avatarUploadId,
        });
        return toViewFromRecord(created, avatars);
    }

    async update(id: string, data: UpdateAppointmentDTO, actorId: string): Promise<AppointmentView> {
        assertActorId(actorId);
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'update', id);
        const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId);
        const outcome = await this.appointmentsRepository.transaction(async (tx) => {
            const existing = await this.appointmentsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            await this.assertCanManageSchedule(policy, actorPermissions, existing.professionalId, PERMISSIONS.APPOINTMENTS_UPDATE, actorId, 'update', existing.id);
            if (existing.updatedAt.getTime() !== data.expectedUpdatedAt.getTime()) {
                throw new AppError(
                    'Este agendamento foi alterado por outro usuário enquanto você editava. Recarregue os dados e tente novamente.',
                    409,
                    'APPOINTMENT_STALE_VERSION',
                );
            }
            const nextStartsAt = data.startsAt ?? existing.startsAt;
            const nextEndsAt = data.endsAt ?? existing.endsAt;
            assertValidTimeRange(nextStartsAt, nextEndsAt);
            let nextProfessionalId = existing.professionalId;
            let nextProfessionalName = existing.professionalName;
            let prefetchedProfessionalAvatarUploadId: string | null | undefined;
            if (data.professionalId !== undefined && data.professionalId !== existing.professionalId) {
                const professional = await this.usersRepository.findById(data.professionalId);
                if (!professional || !professional.isActive) {
                    throw new AppError('Profissional responsável não encontrado ou inativo.', 400);
                }
                nextProfessionalId = professional.id;
                nextProfessionalName = `${professional.firstName} ${professional.lastName}`.trim();
                prefetchedProfessionalAvatarUploadId = professional.avatarUploadId ?? null;
                await this.assertCanManageSchedule(
                    policy,
                    actorPermissions,
                    nextProfessionalId,
                    PERMISSIONS.APPOINTMENTS_UPDATE,
                    actorId,
                    'update_target_professional',
                    existing.id,
                );
            }
            let nextDepartmentId = existing.departmentId;
            let nextDepartmentName = existing.departmentName;
            if (data.departmentId !== undefined && data.departmentId !== existing.departmentId) {
                const dept = await this.resolveDepartmentSnapshot(data.departmentId);
                nextDepartmentId = dept.id;
                nextDepartmentName = dept.name;
            }
            let nextPatientId = existing.patientId;
            let nextPatientName = existing.patientName;
            let prefetchedPatientAvatarUploadId: string | null | undefined;
            if (data.patientId !== undefined || data.patientName !== undefined) {
                const resolvedPatientId = data.patientId !== undefined ? data.patientId : existing.patientId;
                const resolvedPatientName = data.patientName !== undefined ? data.patientName : existing.patientName;
                const patientSnapshot = await this.resolvePatientSnapshot(resolvedPatientId, resolvedPatientName, actorPermissions, actorId, existing.patientId);
                nextPatientId = patientSnapshot.id;
                nextPatientName = patientSnapshot.name;
                prefetchedPatientAvatarUploadId = patientSnapshot.avatarUploadId;
            }
            const nextType = data.type ?? existing.type;
            const nextStatus = data.status ?? existing.status;
            const nextExamDeliveryForecastDate =
                nextType === 'exam'
                    ? data.examDeliveryForecastDate !== undefined
                        ? data.examDeliveryForecastDate
                        : existing.examDeliveryForecastDate
                    : null;
            const nextNotes = data.notes !== undefined ? data.notes : existing.notes;
            if (nextStatus === 'in_progress' && (existing.status !== 'in_progress' || nextProfessionalId !== existing.professionalId)) {
                await this.assertOwnerToStartAttendance(nextProfessionalId, actorId, 'update', existing.id);
                if (nextProfessionalId) {
                    await this.appointmentsRepository.acquireProfessionalLock(nextProfessionalId, tx);
                    await this.assertSingleInProgressForProfessional(nextProfessionalId, existing.id, tx);
                }
            }
            const attendanceTimestamps = resolveAttendanceTimestamps(existing, nextStatus);
            const updatePayload: UpdateAppointmentPersistenceInput = {
                patientId: nextPatientId,
                patientName: nextPatientName,
                professionalId: nextProfessionalId,
                professionalName: nextProfessionalName,
                departmentId: nextDepartmentId,
                departmentName: nextDepartmentName,
                startsAt: nextStartsAt,
                endsAt: nextEndsAt,
                type: nextType,
                status: nextStatus,
                waitingRoomAt: attendanceTimestamps.waitingRoomAt,
                inProgressAt: attendanceTimestamps.inProgressAt,
                completedAt: attendanceTimestamps.completedAt,
                attendanceDurationSeconds: attendanceTimestamps.attendanceDurationSeconds,
                examDeliveryForecastDate: nextExamDeliveryForecastDate,
                notes: nextNotes,
                updatedById: actorId,
            };
            const changedFields: string[] = [];
            if (nextPatientId !== existing.patientId) changedFields.push('patientId');
            if (nextPatientName !== existing.patientName) changedFields.push('patientName');
            if (nextProfessionalId !== existing.professionalId) changedFields.push('professionalId');
            if (nextDepartmentId !== existing.departmentId) changedFields.push('departmentId');
            if (nextStartsAt.getTime() !== existing.startsAt.getTime()) changedFields.push('startsAt');
            if (nextEndsAt.getTime() !== existing.endsAt.getTime()) changedFields.push('endsAt');
            if (nextType !== existing.type) changedFields.push('type');
            if (nextStatus !== existing.status) changedFields.push('status');
            if (nextExamDeliveryForecastDate !== existing.examDeliveryForecastDate) changedFields.push('examDeliveryForecastDate');
            if (nextNotes !== existing.notes) changedFields.push('notes');
            if (changedFields.length === 0) {
                return {
                    record: existing,
                    prefetchedProfessionalAvatarUploadId,
                    prefetchedPatientAvatarUploadId,
                };
            }
            const updated = await this.appointmentsRepository.update(existing.id, updatePayload, tx);
            if (!updated) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            const view = toViewFromRecord(updated);
            if (existing.patientId && updated.patientId !== existing.patientId) {
                await this.timelineRecorder.record(
                    {
                        patientId: existing.patientId,
                        actorId,
                        actorName: actorDisplayName,
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_UPDATED,
                        title: 'Agendamento desvinculado',
                        summary: `${TYPE_LABELS[existing.type]} em ${formatDateBr(view.date)} às ${view.startTime}–${view.endTime} com ${existing.professionalName} foi desvinculado deste paciente.`,
                        entityType: 'appointment',
                        entityId: updated.id,
                        metadata: {
                            changedFields,
                            previousPatientId: existing.patientId,
                            nextPatientId: updated.patientId,
                        },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
            }
            if (updated.patientId) {
                const isRescheduled = nextStartsAt.getTime() !== existing.startsAt.getTime() || nextEndsAt.getTime() !== existing.endsAt.getTime();
                await this.timelineRecorder.record(
                    {
                        patientId: updated.patientId,
                        actorId,
                        actorName: actorDisplayName,
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_UPDATED,
                        title: isRescheduled ? 'Agendamento reagendado' : 'Agendamento atualizado',
                        summary: `${TYPE_LABELS[updated.type]} em ${formatDateBr(view.date)} às ${view.startTime}–${view.endTime} com ${updated.professionalName} (${STATUS_LABELS[updated.status]}).`,
                        entityType: 'appointment',
                        entityId: updated.id,
                        metadata: {
                            changedFields,
                            status: updated.status,
                            type: updated.type,
                        },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_UPDATED,
                    entityType: 'appointment',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        changedFields,
                        status: updated.status,
                        type: updated.type,
                    },
                },
                tx,
            );
            await this.queueSync?.syncAppointmentStatus(
                {
                    appointment: updated,
                    previousStatus: existing.status,
                    nextStatus: updated.status,
                    actorId,
                },
                tx,
            );
            if (updated.patientId) {
                await this.patientActivityTracker.recalculate(updated.patientId, tx);
            }
            if (existing.patientId && existing.patientId !== updated.patientId) {
                await this.patientActivityTracker.recalculate(existing.patientId, tx);
            }
            return {
                record: updated,
                prefetchedProfessionalAvatarUploadId,
                prefetchedPatientAvatarUploadId,
            };
        });
        this.metricsVersionInvalidator.invalidateAppointments();
        const avatars = await this.resolveViewAvatars(outcome.record, actorId, actorPermissions, {
            professionalAvatarUploadId: outcome.prefetchedProfessionalAvatarUploadId,
            patientAvatarUploadId: outcome.prefetchedPatientAvatarUploadId,
        });
        return toViewFromRecord(outcome.record, avatars);
    }

    async updateStatus(id: string, data: UpdateAppointmentStatusDTO, actorId: string): Promise<AppointmentView> {
        assertActorId(actorId);
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'update_status', id);
        const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId);
        const outcome = await this.appointmentsRepository.transaction(async (tx) => {
            const existing = await this.appointmentsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            await this.assertCanManageSchedule(policy, actorPermissions, existing.professionalId, PERMISSIONS.APPOINTMENTS_UPDATE, actorId, 'update_status', existing.id);
            if (data.expectedUpdatedAt && existing.updatedAt.getTime() !== data.expectedUpdatedAt.getTime()) {
                throw new AppError('Este agendamento foi alterado por outro usuário. Recarregue os dados e tente novamente.', 409, 'APPOINTMENT_STALE_VERSION');
            }
            if (existing.status === data.status) {
                const queueTicket: AppointmentQueueTicketSummary | null = this.queueSync
                    ? await this.queueSync.syncAppointmentStatus(
                          {
                              appointment: existing,
                              previousStatus: existing.status,
                              nextStatus: data.status,
                              actorId,
                              queuePriority: data.queuePriority,
                          },
                          tx,
                      )
                    : null;
                return { record: existing, queueTicket };
            }
            if (data.status === 'in_progress') {
                await this.assertOwnerToStartAttendance(existing.professionalId, actorId, 'update_status', existing.id);
                if (existing.professionalId) {
                    await this.appointmentsRepository.acquireProfessionalLock(existing.professionalId, tx);
                    await this.assertSingleInProgressForProfessional(existing.professionalId, existing.id, tx);
                }
            }
            const attendanceTimestamps = resolveAttendanceTimestamps(existing, data.status);
            const updated = await this.appointmentsRepository.update(
                existing.id,
                {
                    status: data.status,
                    waitingRoomAt: attendanceTimestamps.waitingRoomAt,
                    inProgressAt: attendanceTimestamps.inProgressAt,
                    completedAt: attendanceTimestamps.completedAt,
                    attendanceDurationSeconds: attendanceTimestamps.attendanceDurationSeconds,
                    updatedById: actorId,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            const view = toViewFromRecord(updated);
            const durationSummarySuffix =
                updated.status === 'completed' && updated.attendanceDurationSeconds !== null
                    ? ` Tempo de atendimento: ${formatDurationSecondsBr(updated.attendanceDurationSeconds)}.`
                    : '';
            if (updated.patientId) {
                await this.timelineRecorder.record(
                    {
                        patientId: updated.patientId,
                        actorId,
                        actorName: actorDisplayName,
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                        title: `Agendamento: ${STATUS_LABELS[updated.status]}`,
                        summary: `${TYPE_LABELS[updated.type]} de ${formatDateBr(view.date)} às ${view.startTime} alterado de "${STATUS_LABELS[existing.status]}" para "${STATUS_LABELS[updated.status]}".${durationSummarySuffix}`,
                        entityType: 'appointment',
                        entityId: updated.id,
                        metadata: {
                            previousStatus: existing.status,
                            status: updated.status,
                            ...(updated.attendanceDurationSeconds !== null ? { attendanceDurationSeconds: updated.attendanceDurationSeconds } : {}),
                        },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                    entityType: 'appointment',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        previousStatus: existing.status,
                        status: updated.status,
                        ...(updated.attendanceDurationSeconds !== null ? { attendanceDurationSeconds: updated.attendanceDurationSeconds } : {}),
                    },
                },
                tx,
            );
            const queueTicket: AppointmentQueueTicketSummary | null = this.queueSync
                ? await this.queueSync.syncAppointmentStatus(
                      {
                          appointment: updated,
                          previousStatus: existing.status,
                          nextStatus: updated.status,
                          actorId,
                          queuePriority: data.queuePriority,
                      },
                      tx,
                  )
                : null;
            if (updated.patientId) {
                await this.patientActivityTracker.recalculate(updated.patientId, tx);
            }
            return { record: updated, queueTicket };
        });
        this.metricsVersionInvalidator.invalidateAppointments();
        const avatars = await this.resolveViewAvatars(outcome.record, actorId, actorPermissions);
        const view = toViewFromRecord(outcome.record, avatars);
        return this.queueSync ? { ...view, queueTicket: outcome.queueTicket ?? null } : view;
    }

    /**
     * Carrega o agendamento garantindo que o usuário pode gerenciá-lo (mesma política do update de situação).
     */
    async getRecordForWhatsappConfirmation(id: string, actorId: string): Promise<AppointmentRecord> {
        assertActorId(actorId);
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'whatsapp_confirmation', id);
        const existing = await this.appointmentsRepository.transaction((tx) => this.appointmentsRepository.findByIdForUpdate(id, tx));
        if (!existing) {
            throw new AppError('Agendamento não encontrado.', 404);
        }
        await this.assertCanManageSchedule(policy, actorPermissions, existing.professionalId, PERMISSIONS.APPOINTMENTS_UPDATE, actorId, 'whatsapp_confirmation', existing.id);
        const hasGlobalPatients = hasGlobalPatientAccess(actorPermissions);
        const canAccessPatient =
            hasGlobalPatients ||
            (existing.patientId !== null &&
                ((existing.professionalId === actorId && existing.status !== 'cancelled') ||
                    (typeof this.patientsRepository.hasDirectLinkToPatient === 'function'
                        ? await this.patientsRepository.hasDirectLinkToPatient(actorId, existing.patientId)
                        : false)));
        if (!canAccessPatient) {
            throw new AppError('Acesso negado. Você não possui vínculo com o paciente deste agendamento para acessar o telefone de confirmação.', 403);
        }
        return existing;
    }

    /**
     * Confirma a consulta a partir do link público enviado ao paciente (sem usuário autenticado).
     * Revalida o horário esperado dentro da transação (remarcação invalida o link) e aceita apenas
     * consultas nas situações "Agendado" ou "Remarcado".
     */
    async confirmByWhatsappLink(appointmentId: string, expectedStartsAtEpoch?: number): Promise<{ record: AppointmentRecord; alreadyConfirmed: boolean }> {
        const outcome = await this.appointmentsRepository.transaction(async (tx) => {
            const existing = await this.appointmentsRepository.findByIdForUpdate(appointmentId, tx);
            if (!existing) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            if (expectedStartsAtEpoch !== undefined && Math.floor(existing.startsAt.getTime() / 1000) !== expectedStartsAtEpoch) {
                throw new AppError('Esta consulta foi remarcada. Solicite um novo link de confirmação à clínica.', 409, 'APPOINTMENT_NOT_CONFIRMABLE');
            }
            if (existing.status === 'confirmed') {
                return { record: existing, alreadyConfirmed: true };
            }
            if (existing.status !== 'scheduled' && existing.status !== 'rescheduled') {
                throw new AppError('Esta consulta não está mais disponível para confirmação.', 409, 'APPOINTMENT_NOT_CONFIRMABLE');
            }
            const attendanceTimestamps = resolveAttendanceTimestamps(existing, 'confirmed');
            const updated = await this.appointmentsRepository.update(
                existing.id,
                {
                    status: 'confirmed',
                    waitingRoomAt: attendanceTimestamps.waitingRoomAt,
                    inProgressAt: attendanceTimestamps.inProgressAt,
                    completedAt: attendanceTimestamps.completedAt,
                    attendanceDurationSeconds: attendanceTimestamps.attendanceDurationSeconds,
                    updatedById: null,
                },
                tx,
            );
            if (!updated) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            const view = toViewFromRecord(updated);
            if (updated.patientId) {
                await this.timelineRecorder.record(
                    {
                        patientId: updated.patientId,
                        actorId: null,
                        actorName: 'Paciente via link de confirmação',
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                        title: 'Agendamento: Confirmado',
                        summary: `${TYPE_LABELS[updated.type]} de ${formatDateBr(view.date)} às ${view.startTime} alterado de "${STATUS_LABELS[existing.status]}" para "${STATUS_LABELS[updated.status]}" pelo paciente através do link de confirmação no WhatsApp.`,
                        entityType: 'appointment',
                        entityId: updated.id,
                        metadata: { previousStatus: existing.status, status: updated.status, source: 'whatsapp_confirmation_link' },
                        occurredAt: updated.updatedAt,
                    },
                    tx,
                );
            }
            await this.auditLogger.record(
                {
                    actorId: null,
                    action: AUDIT_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                    entityType: 'appointment',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: { previousStatus: existing.status, status: updated.status, source: 'whatsapp_confirmation_link' },
                },
                tx,
            );
            if (updated.patientId) {
                await this.patientActivityTracker.recalculate(updated.patientId, tx);
            }
            return { record: updated, alreadyConfirmed: false };
        });
        this.metricsVersionInvalidator.invalidateAppointments();
        return outcome;
    }

    async delete(id: string, actorId: string): Promise<void> {
        assertActorId(actorId);
        const { policy, actorPermissions } = await this.resolvePolicy(actorId, 'delete', id);
        const actorDisplayName = await resolveActorDisplayName(this.usersRepository, actorId);
        await this.appointmentsRepository.transaction(async (tx) => {
            const existing = await this.appointmentsRepository.findByIdForUpdate(id, tx);
            if (!existing) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            await this.assertCanManageSchedule(policy, actorPermissions, existing.professionalId, PERMISSIONS.APPOINTMENTS_DELETE, actorId, 'delete', existing.id);
            const deleted = await this.appointmentsRepository.delete(existing.id, tx);
            if (!deleted) {
                throw new AppError('Agendamento não encontrado.', 404);
            }
            const view = toViewFromRecord(existing);
            if (existing.patientId) {
                await this.timelineRecorder.record(
                    {
                        patientId: existing.patientId,
                        actorId,
                        actorName: actorDisplayName,
                        category: 'appointment',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_DELETED,
                        title: 'Agendamento removido',
                        summary: `${TYPE_LABELS[existing.type]} de ${formatDateBr(view.date)} às ${view.startTime}–${view.endTime} com ${existing.professionalName} foi excluído.`,
                        entityType: 'appointment',
                        entityId: existing.id,
                        metadata: {
                            type: existing.type,
                            status: existing.status,
                        },
                        occurredAt: new Date(),
                    },
                    tx,
                );
            }
            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.APPOINTMENT_DELETED,
                    entityType: 'appointment',
                    entityId: existing.id,
                    subjectId: existing.patientId,
                    metadata: {
                        professionalId: existing.professionalId,
                        type: existing.type,
                        status: existing.status,
                    },
                },
                tx,
            );
            if (existing.patientId) {
                await this.patientActivityTracker.recalculate(existing.patientId, tx);
            }
        });
        this.metricsVersionInvalidator.invalidateAppointments();
    }
}
