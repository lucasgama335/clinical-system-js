import { patientKeys } from '@/features/patients/api/patientKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    appointmentFinancialSummaryResponseSchema,
    appointmentServicesResponseSchema,
    checkoutContextResponseSchema,
    clinicalServiceResponseSchema,
    clinicalServicesListResponseSchema,
    financialOrderResponseSchema,
    financialOrdersListResponseSchema,
    linkableProfessionalsResponseSchema,
    paymentMethodResponseSchema,
    paymentMethodsListResponseSchema,
    payoutStatementResponseSchema,
    professionalCommissionResponseSchema,
    professionalCommissionsListResponseSchema,
    professionalPayoutDetailResponseSchema,
    professionalPayoutsListResponseSchema,
    serviceDepartmentsResponseSchema,
} from '../schemas/financialSchemas';
import type {
    AddFinancialOrderPaymentsPayload,
    ClinicalServiceOptionsQueryParams,
    ClinicalServicesListQueryParams,
    CreateClinicalServicePayload,
    CreateFinancialOrderPayload,
    CreatePaymentMethodPayload,
    CreateProfessionalPayoutPayload,
    FinancialOrdersListQueryParams,
    PaymentMethodsListQueryParams,
    PayoutStatementQueryParams,
    ProfessionalCommissionsListQueryParams,
    ProfessionalPayoutsListQueryParams,
    ReopenProfessionalPayoutPayload,
    SetAppointmentServiceItemPayload,
    UpdateClinicalServicePayload,
    UpdateFinancialOrderPayload,
    UpdatePaymentMethodPayload,
    UpsertProfessionalCommissionPayload,
} from '../types';
import { financialKeys } from './financialKeys';

const FINANCIAL_STALE_TIME_MS = 30 * 1000;

function serializeDepartmentFilter<T extends { departmentIds?: string[] }>(params: T): Record<string, unknown> {
    const { departmentIds, ...rest } = params;
    if (!departmentIds || departmentIds.length === 0) {
        return rest;
    }
    return { ...rest, departmentIds: departmentIds.join(',') };
}

export function useClinicalServicesList(
    params: ClinicalServicesListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.servicesList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/services', { params });
            return clinicalServicesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: FINANCIAL_STALE_TIME_MS,
    });
}

export function useClinicalServiceOptions(
    params: ClinicalServiceOptionsQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.serviceOptions(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/services/options', {
                params,
            });
            return clinicalServicesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: FINANCIAL_STALE_TIME_MS,
    });
}

export function useFinancialServiceDepartments(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.serviceDepartments(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/services/departments');
            return serviceDepartmentsResponseSchema.parse(data).departments;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useFinancialLinkableProfessionals(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.linkableProfessionals(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/services/professionals');
            return linkableProfessionalsResponseSchema.parse(data).professionals;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useCreateClinicalService() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateClinicalServicePayload) => {
            const { data } = await apiClient.post<unknown>('/financial/services', payload);
            return clinicalServiceResponseSchema.parse(data).service;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.services() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.commissions() });
        },
    });
}

export function useUpdateClinicalService() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            serviceId,
            payload,
        }: {
            serviceId: string;
            payload: UpdateClinicalServicePayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/financial/services/${serviceId}`,
                payload,
            );
            return clinicalServiceResponseSchema.parse(data).service;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.services() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.commissions() });
        },
    });
}

export function useDeleteClinicalService() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (serviceId: string) => {
            await apiClient.delete(`/financial/services/${serviceId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.services() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.commissions() });
        },
    });
}

export function usePaymentMethodsList(
    params?: boolean | PaymentMethodsListQueryParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const resolvedParams: PaymentMethodsListQueryParams | undefined =
        typeof params === 'boolean' ? { isActive: params } : params;
    return useQuery({
        queryKey: financialKeys.paymentMethodsList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/payment-methods', {
                params: resolvedParams,
            });
            return paymentMethodsListResponseSchema.parse(data).paymentMethods;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: FINANCIAL_STALE_TIME_MS,
    });
}

export function useCreatePaymentMethod() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreatePaymentMethodPayload) => {
            const { data } = await apiClient.post<unknown>('/financial/payment-methods', payload);
            return paymentMethodResponseSchema.parse(data).paymentMethod;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.paymentMethods() });
        },
    });
}

export function useUpdatePaymentMethod() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            paymentMethodId,
            payload,
        }: {
            paymentMethodId: string;
            payload: UpdatePaymentMethodPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/financial/payment-methods/${paymentMethodId}`,
                payload,
            );
            return paymentMethodResponseSchema.parse(data).paymentMethod;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.paymentMethods() });
        },
    });
}

export function useDeletePaymentMethod() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (paymentMethodId: string) => {
            await apiClient.delete(`/financial/payment-methods/${paymentMethodId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.paymentMethods() });
        },
    });
}

export function useProfessionalCommissionsList(
    params: ProfessionalCommissionsListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.commissionsList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/commissions', { params });
            return professionalCommissionsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: FINANCIAL_STALE_TIME_MS,
    });
}

export function useUpsertProfessionalCommission() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            professionalId,
            payload,
        }: {
            professionalId: string;
            payload: UpsertProfessionalCommissionPayload;
        }) => {
            const { data } = await apiClient.put<unknown>(
                `/financial/commissions/${professionalId}`,
                payload,
            );
            return professionalCommissionResponseSchema.parse(data).commission;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.commissions() });
        },
    });
}

export function useFinancialCheckoutContext(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.checkoutContext(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/checkout-context');
            return checkoutContextResponseSchema.parse(data).professionals;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: FINANCIAL_STALE_TIME_MS,
    });
}

export function useFinancialOrder(orderId: string | null | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.orderDetail(orderId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/financial/orders/${orderId}`);
            return financialOrderResponseSchema.parse(data).order;
        },
        enabled: status === 'authenticated' && Boolean(orderId) && enabled,
        staleTime: 5 * 1000,
    });
}

export function useFinancialOrdersList(
    params: FinancialOrdersListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.ordersList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/orders', {
                params: serializeDepartmentFilter(params),
            });
            return financialOrdersListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useAppointmentFinancialSummary(
    appointmentId: string | null | undefined,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.appointmentSummary(appointmentId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/financial/appointments/${appointmentId}/summary`,
            );
            return appointmentFinancialSummaryResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(appointmentId) && enabled,
        staleTime: 10 * 1000,
    });
}

export function useSetAppointmentServices() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            appointmentId,
            services,
        }: {
            appointmentId: string;
            services: SetAppointmentServiceItemPayload[];
        }) => {
            const { data } = await apiClient.put<unknown>(
                `/financial/appointments/${appointmentId}/services`,
                { services },
            );
            return appointmentServicesResponseSchema.parse(data).services;
        },
        onSuccess: (_data, variables) => {
            void queryClient.invalidateQueries({
                queryKey: financialKeys.appointmentSummary(variables.appointmentId),
            });
        },
    });
}

export function useCreateFinancialOrder() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateFinancialOrderPayload) => {
            const { data } = await apiClient.post<unknown>('/financial/orders', payload);
            return financialOrderResponseSchema.parse(data).order;
        },
        onSuccess: (created) => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            if (created.appointmentId) {
                void queryClient.invalidateQueries({
                    queryKey: financialKeys.appointmentSummary(created.appointmentId),
                });
            }
            if (created.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(created.patientId),
                });
            }
        },
    });
}

export function useAddFinancialOrderPayments() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            orderId,
            payload,
        }: {
            orderId: string;
            payload: AddFinancialOrderPaymentsPayload;
        }) => {
            const { data } = await apiClient.post<unknown>(
                `/financial/orders/${orderId}/payments`,
                payload,
            );
            return financialOrderResponseSchema.parse(data).order;
        },
        onSuccess: (updated) => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            if (updated.appointmentId) {
                void queryClient.invalidateQueries({
                    queryKey: financialKeys.appointmentSummary(updated.appointmentId),
                });
            }
            if (updated.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(updated.patientId),
                });
            }
        },
    });
}

export function useUpdateFinancialOrder() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            orderId,
            payload,
        }: {
            orderId: string;
            payload: UpdateFinancialOrderPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/financial/orders/${orderId}`,
                payload,
            );
            return financialOrderResponseSchema.parse(data).order;
        },
        onSuccess: (updated) => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            if (updated.appointmentId) {
                void queryClient.invalidateQueries({
                    queryKey: financialKeys.appointmentSummary(updated.appointmentId),
                });
            }
            if (updated.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(updated.patientId),
                });
            }
        },
    });
}

export function useDeleteFinancialOrder() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            orderId,
        }: {
            orderId: string;
            appointmentId?: string | null;
            patientId?: string | null;
        }) => {
            await apiClient.delete(`/financial/orders/${orderId}`);
        },
        onSuccess: (_data, variables) => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            if (variables.appointmentId) {
                void queryClient.invalidateQueries({
                    queryKey: financialKeys.appointmentSummary(variables.appointmentId),
                });
            }
            if (variables.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(variables.patientId),
                });
            }
        },
    });
}

export function usePayoutStatement(params: PayoutStatementQueryParams = {}, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.payoutStatement(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/payouts/statement', {
                params: serializeDepartmentFilter(params),
            });
            return payoutStatementResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useProfessionalPayoutsList(
    params: ProfessionalPayoutsListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: financialKeys.payoutsList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/payouts', {
                params: serializeDepartmentFilter(params),
            });
            return professionalPayoutsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export async function fetchProfessionalPayoutDetail(payoutId: string) {
    const { data } = await apiClient.get<unknown>(`/financial/payouts/${payoutId}`);
    return professionalPayoutDetailResponseSchema.parse(data).payout;
}

export function useCreateProfessionalPayout() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateProfessionalPayoutPayload) => {
            const { data } = await apiClient.post<unknown>('/financial/payouts', payload);
            return professionalPayoutDetailResponseSchema.parse(data).payout;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({
                queryKey: financialKeys.appointmentSummaries(),
            });
        },
    });
}

export function useReopenProfessionalPayout() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            payoutId,
            payload,
        }: {
            payoutId: string;
            payload: ReopenProfessionalPayoutPayload;
        }) => {
            const { data } = await apiClient.post<unknown>(
                `/financial/payouts/${payoutId}/reopen`,
                payload,
            );
            return professionalPayoutDetailResponseSchema.parse(data).payout;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: financialKeys.payouts() });
            void queryClient.invalidateQueries({ queryKey: financialKeys.orders() });
            void queryClient.invalidateQueries({
                queryKey: financialKeys.appointmentSummaries(),
            });
        },
    });
}
