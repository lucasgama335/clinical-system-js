import { patientKeys } from '@/features/patients/api/patientKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    activeAttendanceResponseSchema,
    appointmentAccessResponseSchema,
    appointmentConflictsResponseSchema,
    appointmentDetailResponseSchema,
    appointmentGrantResponseSchema,
    appointmentGrantsListResponseSchema,
    appointmentMutationResponseSchema,
    appointmentProfessionalsResponseSchema,
    appointmentsListResponseSchema,
    appointmentsSummaryResponseSchema,
    appointmentWhatsappConfirmationPreviewResponseSchema,
    appointmentWhatsappConfirmationSendResponseSchema,
    waitingQueueResponseSchema,
} from '../schemas/appointmentResponseSchemas';
import type {
    AppointmentsConflictsParams,
    AppointmentsListParams,
    AppointmentsSummaryParams,
    CreateAppointmentGrantPayload,
    CreateAppointmentPayload,
    ListAppointmentGrantsParams,
    UpdateAppointmentPayload,
    UpdateAppointmentStatusPayload,
} from '../types';
import { appointmentKeys } from './appointmentKeys';

export { appointmentKeys };

function normalizeGrantsParams(params: ListAppointmentGrantsParams): ListAppointmentGrantsParams {
    const granteeUserId = params.granteeUserId?.trim() || undefined;
    const targetProfessionalId = params.targetProfessionalId?.trim() || undefined;
    const includeExpired = params.includeExpired ? true : undefined;
    return {
        ...(granteeUserId ? { granteeUserId } : {}),
        ...(targetProfessionalId ? { targetProfessionalId } : {}),
        ...(includeExpired ? { includeExpired } : {}),
    };
}

export function useAppointmentAccess(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.access(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/access');
            return appointmentAccessResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 60 * 1000,
    });
}

export function useActiveAttendance(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.activeAttendance(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/in-progress');
            return activeAttendanceResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 10 * 1000,
        refetchInterval: 30 * 1000,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
    });
}

export function useWaitingQueue(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.waitingQueue(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/waiting-queue');
            return waitingQueueResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 10 * 1000,
        refetchInterval: 30 * 1000,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
    });
}

export function useAppointmentGrants(params: ListAppointmentGrantsParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeGrantsParams(params);
    return useQuery({
        queryKey: appointmentKeys.grants(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/grants', {
                params: {
                    ...normalized,
                    ...(normalized.includeExpired ? { includeExpired: 'true' } : {}),
                },
            });
            return appointmentGrantsListResponseSchema.parse(data).grants;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateAppointmentGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateAppointmentGrantPayload) => {
            const { data } = await apiClient.post<unknown>('/appointments/grants', payload);
            return appointmentGrantResponseSchema.parse(data).grant;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.access() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.grantsAll() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.professionals() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
        },
    });
}

export function useRevokeAppointmentGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (grantId: string) => {
            await apiClient.delete(`/appointments/grants/${grantId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.access() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.grantsAll() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.professionals() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
        },
    });
}

export function useAppointmentsList(params: AppointmentsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const search = params.search?.trim() || undefined;
    const normalized: AppointmentsListParams = {
        startDate: params.startDate,
        endDate: params.endDate,
        ...(params.professionalId ? { professionalId: params.professionalId } : {}),
        ...(params.departmentId ? { departmentId: params.departmentId } : {}),
        ...(params.patientId ? { patientId: params.patientId } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.type ? { type: params.type } : {}),
        ...(search ? { search } : {}),
    };

    return useQuery({
        queryKey: appointmentKeys.list(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments', {
                params: normalized,
            });
            return appointmentsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 15 * 1000,
    });
}

export function useAppointmentsSummary(params: AppointmentsSummaryParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const normalized: AppointmentsSummaryParams = {
        startDate: params.startDate,
        endDate: params.endDate,
        calendarStartDate: params.calendarStartDate,
        calendarEndDate: params.calendarEndDate,
        selectedDate: params.selectedDate,
        ...(params.professionalId ? { professionalId: params.professionalId } : {}),
    };

    return useQuery({
        queryKey: appointmentKeys.summary(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/summary', {
                params: normalized,
            });
            return appointmentsSummaryResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 0,
        refetchOnMount: 'always',
    });
}

export function useAppointmentProfessionals(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.professionals(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/professionals');
            return appointmentProfessionalsResponseSchema.parse(data).professionals;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 60 * 1000,
    });
}

export function useAppointmentConflicts(
    params: AppointmentsConflictsParams | null,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.conflicts(
            params ?? { professionalId: '', startsAt: '', endsAt: '' },
        ),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/appointments/conflicts', {
                params,
            });
            return appointmentConflictsResponseSchema.parse(data).conflicts;
        },
        enabled:
            status === 'authenticated' &&
            enabled &&
            Boolean(params?.professionalId && params?.startsAt && params?.endsAt),
        staleTime: 5 * 1000,
    });
}

export function useAppointmentDetail(id: string | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: appointmentKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/appointments/${id}`);
            return appointmentDetailResponseSchema.parse(data).appointment;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateAppointment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateAppointmentPayload) => {
            const { data } = await apiClient.post<unknown>('/appointments', payload);
            return appointmentMutationResponseSchema.parse(data).appointment;
        },
        onSuccess: (created) => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
            if (created.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(created.patientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutionAttendanceStatus(created.patientId),
                });
            }
        },
    });
}

export function useUpdateAppointment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateAppointmentPayload;
            previousPatientId?: string | null;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/appointments/${id}`, payload);
            return appointmentMutationResponseSchema.parse(data).appointment;
        },
        onSuccess: (updated, variables) => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.detail(variables.id) });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
            if (updated.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(updated.patientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutionAttendanceStatus(updated.patientId),
                });
            }
            if (variables.previousPatientId && variables.previousPatientId !== updated.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(variables.previousPatientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutionAttendanceStatus(variables.previousPatientId),
                });
            }
        },
    });
}

export function useUpdateAppointmentStatus() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateAppointmentStatusPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/appointments/${id}/status`, payload);
            return appointmentMutationResponseSchema.parse(data).appointment;
        },
        onSuccess: (updated, variables) => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({
                queryKey: appointmentKeys.summaries(),
                refetchType: 'active',
            });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.detail(variables.id) });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
            if (updated.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(updated.patientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutionAttendanceStatus(updated.patientId),
                });
            }
        },
    });
}

export function useAppointmentWhatsappConfirmationPreview(id: string | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: [...appointmentKeys.detail(id ?? ''), 'whatsapp-confirmation-preview'] as const,
        queryFn: async () => {
            const { data } = await apiClient.post<unknown>(
                `/appointments/${id}/whatsapp-confirmation/preview`,
                {},
            );
            return appointmentWhatsappConfirmationPreviewResponseSchema.parse(data).preview;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
    });
}

export function useSendAppointmentWhatsappConfirmation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
        }: {
            id: string;
            patientId?: string | null;
        }): Promise<{
            id: string;
            status: string;
            scheduledFor: string;
            link: string;
            expiresAt: string;
        }> => {
            const { data } = await apiClient.post<unknown>(
                `/appointments/${id}/whatsapp-confirmation/send`,
                {},
            );
            return appointmentWhatsappConfirmationSendResponseSchema.parse(data).message;
        },
        onSuccess: (_message, variables) => {
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({
                queryKey: appointmentKeys.summaries(),
                refetchType: 'active',
            });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.detail(variables.id) });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
            if (variables.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(variables.patientId),
                });
            }
        },
    });
}

export function useDeleteAppointment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id }: { id: string; patientId?: string | null }) => {
            await apiClient.delete(`/appointments/${id}`);
        },
        onSuccess: (_, variables) => {
            queryClient.removeQueries({ queryKey: appointmentKeys.detail(variables.id) });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
            void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
            if (variables.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(variables.patientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutionAttendanceStatus(variables.patientId),
                });
            }
        },
    });
}
