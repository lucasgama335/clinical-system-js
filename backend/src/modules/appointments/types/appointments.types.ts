import { appointmentAccessGrants, appointmentGrantAccessLevel, appointments, appointmentStatus, appointmentType } from '@/database/schema';
import type { TransactionClient } from '@/database';
import type { PatientCoverageType } from '@/modules/patients/registration/patients.types';

export type AppointmentStatus = (typeof appointmentStatus.enumValues)[number];
export type AppointmentType = (typeof appointmentType.enumValues)[number];
export type AppointmentGrantAccessLevel = (typeof appointmentGrantAccessLevel.enumValues)[number];
export type AppointmentRecord = typeof appointments.$inferSelect;
export type AppointmentGrantRecord = typeof appointmentAccessGrants.$inferSelect;
export type AppointmentVisibilityScope = 'none' | 'own' | 'all';
export type AppointmentQueuePriority = 'normal' | 'priority' | 'urgent';
export type AppointmentQueueTicketStatus = 'waiting' | 'called' | 'in_service' | 'completed' | 'no_show' | 'cancelled';

export interface AppointmentQueueTicketSummary {
    id: string;
    ticketCode: string;
    priority: AppointmentQueuePriority;
    status: AppointmentQueueTicketStatus;
    callCount: number;
    locationName: string | null;
}

export interface AppointmentQueueSyncInput {
    appointment: AppointmentRecord;
    previousStatus: AppointmentStatus | null;
    nextStatus: AppointmentStatus;
    actorId: string;
    queuePriority?: AppointmentQueuePriority;
}

export interface IAppointmentQueueSync {
    syncAppointmentStatus(input: AppointmentQueueSyncInput, tx: TransactionClient): Promise<AppointmentQueueTicketSummary | null>;
    findActiveTicketSummaries(appointmentIds: string[]): Promise<Map<string, AppointmentQueueTicketSummary>>;
}

export interface AppointmentAccessPolicy {
    actorId: string;
    scope: AppointmentVisibilityScope;
    grantedReadProfessionalIds: readonly string[];
    grantedManageProfessionalIds: readonly string[];
}

export interface AppointmentProfessionalOption {
    id: string;
    name: string;
    subtitle: string | null;
    avatarUrl: string | null;
    accessLevel: AppointmentGrantAccessLevel;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
}

export interface AppointmentAccessSummary {
    canAccess: boolean;
    visibilityScope: AppointmentVisibilityScope;
    hasActiveGrants: boolean;
}

export interface AppointmentGrantUserSummary {
    id: string;
    name: string;
}

export interface AppointmentGrantView {
    id: string;
    grantee: AppointmentGrantUserSummary;
    targetProfessional: AppointmentGrantUserSummary;
    accessLevel: AppointmentGrantAccessLevel;
    expiresAt: Date | null;
    reason: string | null;
    grantedBy: AppointmentGrantUserSummary | null;
    createdAt: Date;
}

export interface ListAppointmentGrantsFilter {
    granteeUserId?: string;
    targetProfessionalId?: string;
    includeExpired: boolean;
    asOf?: Date;
    limit?: number;
}

export type CreateAppointmentGrantPersistenceInput = Omit<AppointmentGrantRecord, 'id' | 'createdAt'>;

export interface AppointmentLinkedPatientSummary {
    id: string;
    displayName: string;
    phone: string;
    cpf: string;
    coverageType: PatientCoverageType;
    insuranceName: string | null;
    insurancePlan: string | null;
    administrativeNotes: string | null;
    avatarUrl: string | null;
}

export interface AppointmentView {
    id: string;
    patientId: string | null;
    patientName: string;
    patientAvatarUrl: string | null;
    professionalId: string | null;
    professionalName: string;
    professionalAvatarUrl: string | null;
    departmentId: string | null;
    departmentName: string | null;
    date: string;
    startTime: string;
    endTime: string;
    startsAt: Date;
    endsAt: Date;
    type: AppointmentType;
    status: AppointmentStatus;
    waitingRoomAt: Date | null;
    inProgressAt: Date | null;
    completedAt: Date | null;
    attendanceDurationSeconds: number | null;
    examDeliveryForecastDate: string | null;
    notes: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: Date;
    updatedAt: Date;
    queueTicket?: AppointmentQueueTicketSummary | null;
}

export interface AppointmentDetailView extends AppointmentView {
    linkedPatient: AppointmentLinkedPatientSummary | null;
}

export interface AppointmentConflictItem {
    id: string;
    patientName: string;
    date: string;
    startTime: string;
    endTime: string;
    startsAt: Date;
    endsAt: Date;
    type: AppointmentType;
    status: AppointmentStatus;
}

export interface AppointmentsListFilters {
    startDate: Date;
    endDate: Date;
    professionalId?: string;
    departmentId?: string;
    patientId?: string;
    status?: AppointmentStatus;
    type?: AppointmentType;
    search?: string;
}

export interface AppointmentsListResponse {
    appointments: AppointmentView[];
    meta: {
        total: number;
        truncated: boolean;
        visibilityScope: AppointmentVisibilityScope;
        hasActiveGrants: boolean;
    };
}

export interface AppointmentsDailySummary {
    totalActive: number;
    scheduledCount: number;
    rescheduledCount: number;
    confirmedCount: number;
    waitingRoomCount: number;
    inProgressCount: number;
    completedCount: number;
    noShowCount: number;
    waitlistCount: number;
    nextPending: AppointmentView | null;
}

export interface AppointmentsSummaryParams {
    startDate: string;
    endDate: string;
    calendarStartDate: string;
    calendarEndDate: string;
    selectedDate: string;
    professionalId?: string;
}

export interface AppointmentsSummaryResponse {
    countByDate: Record<string, number>;
    countByProfessional: Record<string, number>;
    countByStatus: Record<AppointmentStatus | 'all', number>;
    dailySummary: AppointmentsDailySummary;
    meta: {
        visibilityScope: AppointmentVisibilityScope;
        hasActiveGrants: boolean;
    };
}

export interface ActiveAttendanceResponse {
    appointment: AppointmentView | null;
    canComplete: boolean;
}

export interface WaitingQueueResponse {
    items: AppointmentView[];
    isMultiSchedule: boolean;
}

export type CreateAppointmentPersistenceInput = Omit<AppointmentRecord, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateAppointmentPersistenceInput = Partial<Omit<AppointmentRecord, 'id' | 'createdById' | 'createdAt' | 'updatedAt'>>;
