import type {
    AppointmentsConflictsParams,
    AppointmentsListParams,
    AppointmentsSummaryParams,
    ListAppointmentGrantsParams,
} from '../types';

export const appointmentKeys = {
    all: ['appointments'] as const,
    access: () => [...appointmentKeys.all, 'access'] as const,
    activeAttendance: () => [...appointmentKeys.all, 'active-attendance'] as const,
    waitingQueue: () => [...appointmentKeys.all, 'waiting-queue'] as const,
    grantsAll: () => [...appointmentKeys.all, 'grants'] as const,
    grants: (params: ListAppointmentGrantsParams) =>
        [...appointmentKeys.grantsAll(), params] as const,
    lists: () => [...appointmentKeys.all, 'list'] as const,
    list: (params: AppointmentsListParams) => [...appointmentKeys.lists(), params] as const,
    summaries: () => [...appointmentKeys.all, 'summary'] as const,
    summary: (params: AppointmentsSummaryParams) =>
        [...appointmentKeys.summaries(), params] as const,
    professionals: () => [...appointmentKeys.all, 'professionals'] as const,
    conflicts: (params: AppointmentsConflictsParams) =>
        [...appointmentKeys.all, 'conflicts', params] as const,
    details: () => [...appointmentKeys.all, 'detail'] as const,
    detail: (id: string) => [...appointmentKeys.details(), id] as const,
};
