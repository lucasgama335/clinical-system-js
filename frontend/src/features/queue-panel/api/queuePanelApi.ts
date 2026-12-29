import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    queueTicketMutationResponseSchema,
    queueTicketsResponseSchema,
    serviceLocationMutationResponseSchema,
    serviceLocationMyLinkResponseSchema,
    serviceLocationsListResponseSchema,
    serviceLocationUserOptionsResponseSchema,
    tvDisplayDevicesResponseSchema,
    tvDisplayMutationResponseSchema,
    tvDisplaysListResponseSchema,
} from '../schemas/queuePanelSchemas';
import type {
    IssueQueueTicketPayload,
    QueueTicketPriority,
    QueueTicketStatus,
    SaveServiceLocationPayload,
    SaveTvDisplayPayload,
} from '../types';

export const queuePanelKeys = {
    serviceLocationsAll: () => ['queue-panel', 'service-locations'] as const,
    serviceLocations: (onlyActive?: boolean) =>
        ['queue-panel', 'service-locations', { onlyActive: Boolean(onlyActive) }] as const,
    myServiceLocationLink: () => ['queue-panel', 'service-locations', 'my-link'] as const,
    serviceLocationUserOptions: () => ['queue-panel', 'service-locations', 'user-options'] as const,
    tvDisplays: () => ['queue-panel', 'tv-displays'] as const,
    tvDisplayDevices: (displayId: string) =>
        ['queue-panel', 'tv-displays', displayId, 'devices'] as const,
    queueTicketsAll: () => ['queue-panel', 'queue-tickets'] as const,
    queueTickets: (filters?: {
        status?: QueueTicketStatus;
        departmentId?: string;
        professionalId?: string;
        clinicDate?: string;
    }) => ['queue-panel', 'queue-tickets', filters ?? {}] as const,
};

export function useServiceLocations(onlyActive?: boolean, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.serviceLocations(onlyActive),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/service-locations', {
                params: onlyActive === undefined ? undefined : { onlyActive: String(onlyActive) },
            });
            return serviceLocationsListResponseSchema.parse(data).locations;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateServiceLocation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveServiceLocationPayload) => {
            const { data } = await apiClient.post<unknown>('/service-locations', payload);
            return serviceLocationMutationResponseSchema.parse(data).location;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.serviceLocationsAll() });
        },
    });
}

export function useUpdateServiceLocation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: SaveServiceLocationPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/service-locations/${id}`, payload);
            return serviceLocationMutationResponseSchema.parse(data).location;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.serviceLocationsAll() });
        },
    });
}

export function useDeleteServiceLocation() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/service-locations/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.serviceLocationsAll() });
        },
    });
}

export function useMyLinkedServiceLocationId(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.myServiceLocationLink(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/service-locations/my-link');
            return serviceLocationMyLinkResponseSchema.parse(data).locationId;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
        refetchOnWindowFocus: true,
    });
}

export function useServiceLocationUserOptions(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.serviceLocationUserOptions(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/service-locations/user-options');
            return serviceLocationUserOptionsResponseSchema.parse(data).users;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useSetServiceLocationUserLink() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            userId,
            locationId,
        }: {
            userId: string;
            locationId: string | null;
        }) => {
            await apiClient.put(`/service-locations/users/${userId}`, { locationId });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.serviceLocationsAll() });
        },
    });
}

export function useTvDisplays(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.tvDisplays(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/tv-displays');
            return tvDisplaysListResponseSchema.parse(data).displays;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateTvDisplay() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveTvDisplayPayload) => {
            const { data } = await apiClient.post<unknown>('/tv-displays', payload);
            return tvDisplayMutationResponseSchema.parse(data).display;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.tvDisplays() });
        },
    });
}

export function useUpdateTvDisplay() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: SaveTvDisplayPayload }) => {
            const { data } = await apiClient.patch<unknown>(`/tv-displays/${id}`, payload);
            return tvDisplayMutationResponseSchema.parse(data).display;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.tvDisplays() });
        },
    });
}

export function useDeleteTvDisplay() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/tv-displays/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.tvDisplays() });
        },
    });
}

export function useTvDisplayDevices(displayId: string | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.tvDisplayDevices(displayId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/tv-displays/${displayId}/devices`);
            return tvDisplayDevicesResponseSchema.parse(data).devices;
        },
        enabled: status === 'authenticated' && enabled && Boolean(displayId),
        staleTime: 10 * 1000,
        refetchInterval: 15 * 1000,
    });
}

export function usePairTvDisplay() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            displayId,
            code,
            label,
        }: {
            displayId: string;
            code: string;
            label?: string | null;
        }) => {
            const { data } = await apiClient.post<unknown>(`/tv-displays/${displayId}/pair`, {
                code,
                label: label?.trim() || null,
            });
            return data;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({
                queryKey: queuePanelKeys.tvDisplayDevices(variables.displayId),
            });
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.tvDisplays() });
        },
    });
}

export function useRevokeTvDisplayDevice() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ displayId, deviceId }: { displayId: string; deviceId: string }) => {
            await apiClient.delete(`/tv-displays/${displayId}/devices/${deviceId}`);
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({
                queryKey: queuePanelKeys.tvDisplayDevices(variables.displayId),
            });
            void queryClient.invalidateQueries({ queryKey: queuePanelKeys.tvDisplays() });
        },
    });
}

export function useQueueTickets(
    filters?: {
        status?: QueueTicketStatus;
        departmentId?: string;
        professionalId?: string;
        clinicDate?: string;
    },
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: queuePanelKeys.queueTickets(filters),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/queue/tickets', { params: filters });
            return queueTicketsResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 3 * 1000,
        refetchInterval: 10 * 1000,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
    });
}

function invalidateQueueRelated(queryClient: ReturnType<typeof useQueryClient>) {
    void queryClient.invalidateQueries({ queryKey: queuePanelKeys.queueTicketsAll() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.details() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
}

export function useIssueQueueTicket() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: IssueQueueTicketPayload) => {
            const { data } = await apiClient.post<unknown>('/queue/tickets', payload);
            return queueTicketMutationResponseSchema.parse(data).ticket;
        },
        onSuccess: () => invalidateQueueRelated(queryClient),
    });
}

export function useCallQueueTicket() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, locationId }: { id: string; locationId: string }) => {
            const { data } = await apiClient.post<unknown>(`/queue/tickets/${id}/call`, {
                locationId,
            });
            return queueTicketMutationResponseSchema.parse(data).ticket;
        },
        onSuccess: () => invalidateQueueRelated(queryClient),
    });
}

export function useUpdateQueueTicketStatus() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            status,
            priority,
        }: {
            id: string;
            status?: Exclude<QueueTicketStatus, 'waiting' | 'called'>;
            priority?: QueueTicketPriority;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/queue/tickets/${id}/status`, {
                status,
                priority,
            });
            return queueTicketMutationResponseSchema.parse(data).ticket;
        },
        onSuccess: () => invalidateQueueRelated(queryClient),
    });
}
