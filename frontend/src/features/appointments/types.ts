import type { CoverageType } from '@/features/patients/types';

export type AppointmentStatus =
    | 'scheduled'
    | 'rescheduled'
    | 'confirmed'
    | 'waiting_room'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'no_show'
    | 'waitlist';

export type AppointmentType =
    | 'consultation'
    | 'follow_up'
    | 'evaluation'
    | 'procedure'
    | 'exam'
    | 'overbooking'
    | 'authorized_follow_up';

export type AppointmentGrantAccessLevel = 'read' | 'manage';
export type AppointmentVisibilityScope = 'none' | 'own' | 'all';
export type CalendarViewMode = 'day' | 'week' | 'month';

export type AppointmentQueuePriority = 'normal' | 'priority' | 'urgent';
export type AppointmentQueueTicketStatus =
    'waiting' | 'called' | 'in_service' | 'completed' | 'no_show' | 'cancelled';

export interface AppointmentQueueTicketSummary {
    id: string;
    ticketCode: string;
    priority: AppointmentQueuePriority;
    status: AppointmentQueueTicketStatus;
    callCount: number;
    locationName: string | null;
}

export interface AppointmentProfessionalOption {
    id: string;
    name: string;
    avatarUrl: string | null;
    subtitle: string | null;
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

export interface ApiAppointmentGrant {
    id: string;
    grantee: { id: string; name: string };
    targetProfessional: { id: string; name: string };
    accessLevel: AppointmentGrantAccessLevel;
    expiresAt: string | null;
    reason: string | null;
    grantedBy: { id: string; name: string } | null;
    createdAt: string;
}

export interface CreateAppointmentGrantPayload {
    granteeUserId: string;
    targetProfessionalId: string;
    accessLevel: AppointmentGrantAccessLevel;
    expiresAt: string | null;
    reason: string | null;
}

export interface ListAppointmentGrantsParams {
    granteeUserId?: string;
    targetProfessionalId?: string;
    includeExpired?: boolean;
}

export interface AppointmentLinkedPatientSummary {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    phone: string;
    cpf: string;
    coverageType: CoverageType;
    insuranceName: string | null;
    insurancePlan: string | null;
    administrativeNotes: string | null;
}

export interface ApiAppointment {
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
    startsAt: string;
    endsAt: string;
    type: AppointmentType;
    status: AppointmentStatus;
    waitingRoomAt: string | null;
    inProgressAt: string | null;
    completedAt: string | null;
    attendanceDurationSeconds: number | null;
    examDeliveryForecastDate: string | null;
    notes: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
    queueTicket?: AppointmentQueueTicketSummary | null;
}

export interface ApiAppointmentDetail extends ApiAppointment {
    linkedPatient: AppointmentLinkedPatientSummary | null;
}

export interface ApiAppointmentConflict {
    id: string;
    patientName: string;
    date: string;
    startTime: string;
    endTime: string;
    startsAt: string;
    endsAt: string;
    type: AppointmentType;
    status: AppointmentStatus;
}

export interface AppointmentsListParams {
    startDate: string;
    endDate: string;
    professionalId?: string;
    departmentId?: string;
    patientId?: string;
    status?: AppointmentStatus;
    type?: AppointmentType;
    search?: string;
}

export interface AppointmentsListResponse {
    appointments: ApiAppointment[];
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
    nextPending: ApiAppointment | null;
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

export interface AppointmentsConflictsParams {
    professionalId: string;
    startsAt: string;
    endsAt: string;
    excludeId?: string;
}

export interface CreateAppointmentPayload {
    patientId: string | null;
    patientName: string | null;
    professionalId: string;
    departmentId: string | null;
    startsAt: string;
    endsAt: string;
    type: AppointmentType;
    status: AppointmentStatus;
    examDeliveryForecastDate: string | null;
    notes: string | null;
    allowOverbooking: boolean;
}

export interface UpdateAppointmentPayload {
    expectedUpdatedAt: string;
    patientId?: string | null;
    patientName?: string | null;
    professionalId?: string;
    departmentId?: string | null;
    startsAt?: string;
    endsAt?: string;
    type?: AppointmentType;
    status?: AppointmentStatus;
    examDeliveryForecastDate?: string | null;
    notes?: string | null;
    allowOverbooking?: boolean;
}

export interface ActiveAttendanceResponse {
    appointment: ApiAppointment | null;
    canComplete: boolean;
}

export interface WaitingQueueResponse {
    items: ApiAppointment[];
    isMultiSchedule: boolean;
}

export interface UpdateAppointmentStatusPayload {
    status: AppointmentStatus;
    expectedUpdatedAt?: string;
    allowOverbooking?: boolean;
    queuePriority?: AppointmentQueuePriority;
}
