import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { getTodayIsoDate } from '@/shared/utils/date';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
    inactivePatientsListResponseSchema,
    inactivePatientsSummaryResponseSchema,
    metricsOverviewResponseSchema,
    metricsRankingResponseSchema,
} from '../schemas/metricsResponseSchemas';
import type {
    InactivePatientsListParams,
    InactivePatientsQueryParams,
    MetricsOverviewParams,
    MetricsPeriodParams,
    MetricsRankingParams,
} from '../types';
import { metricsKeys } from './metricsKeys';

export { metricsKeys };

type RequestParamValue = string | number | boolean;

function normalizePeriodParams(params: MetricsPeriodParams): Record<string, RequestParamValue> {
    const normalized: Record<string, RequestParamValue> = {};
    if (params.startDate) normalized.startDate = params.startDate;
    if (params.endDate) normalized.endDate = params.endDate;
    if (params.departmentId) normalized.departmentId = params.departmentId;
    if (params.professionalId) normalized.professionalId = params.professionalId;
    if (params.billingType && params.billingType !== 'all')
        normalized.billingType = params.billingType;
    if (params.financialBasis && params.financialBasis !== 'paid') {
        normalized.financialBasis = params.financialBasis;
    }
    if (params.payoutBasis && params.payoutBasis !== 'accrual') {
        normalized.payoutBasis = params.payoutBasis;
    }
    return normalized;
}

function normalizeOverviewParams(params: MetricsOverviewParams): Record<string, RequestParamValue> {
    const normalized = normalizePeriodParams(params);
    if (params.comparePrevious === false) normalized.comparePrevious = false;
    return normalized;
}

function normalizeRankingParams(params: MetricsRankingParams): Record<string, RequestParamValue> {
    const normalized = normalizePeriodParams(params);
    if (params.sortBy) normalized.sortBy = params.sortBy;
    if (params.sortDir) normalized.sortDir = params.sortDir;
    if (params.minAppointments !== undefined) normalized.minAppointments = params.minAppointments;
    if (params.limit !== undefined) normalized.limit = params.limit;
    if (params.page !== undefined) normalized.page = params.page;
    return normalized;
}

function normalizeInactiveBaseParams(
    params: InactivePatientsQueryParams,
): Record<string, RequestParamValue> {
    const normalized: Record<string, RequestParamValue> = { preset: params.preset };
    if (params.inactiveDays !== undefined) normalized.inactiveDays = params.inactiveDays;
    if (params.inactiveSince) normalized.inactiveSince = params.inactiveSince;
    if (params.excludeWithFutureAppointment !== undefined) {
        normalized.excludeWithFutureAppointment = params.excludeWithFutureAppointment;
    }
    if (params.activityScope) normalized.activityScope = params.activityScope;
    if (params.lastDepartmentId) normalized.lastDepartmentId = params.lastDepartmentId;
    if (params.lastProfessionalId) normalized.lastProfessionalId = params.lastProfessionalId;
    if (params.coverageType && params.coverageType !== 'all')
        normalized.coverageType = params.coverageType;
    const search = params.search?.trim();
    if (search) normalized.search = search;
    return normalized;
}

function normalizeInactiveListParams(
    params: InactivePatientsListParams,
): Record<string, RequestParamValue> {
    const normalized = normalizeInactiveBaseParams(params);
    if (params.sortBy) normalized.sortBy = params.sortBy;
    if (params.limit !== undefined) normalized.limit = params.limit;
    if (params.page !== undefined) normalized.page = params.page;
    return normalized;
}

function withRefresh(
    params: Record<string, RequestParamValue>,
    refresh: boolean,
): Record<string, RequestParamValue> {
    return refresh ? { ...params, refresh: true } : params;
}

export function useMetricsOverview(
    params: MetricsOverviewParams,
    enabled = true,
    refreshToken = 0,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeOverviewParams(params);
    return useQuery({
        queryKey: [...metricsKeys.overview(normalized), refreshToken],
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/metrics/overview', {
                params: withRefresh(normalized, refreshToken > 0),
            });
            return metricsOverviewResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function useMetricsRanking(
    kind: 'professionals' | 'departments',
    params: MetricsRankingParams,
    enabled = true,
    refreshToken = 0,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeRankingParams(params);
    return useQuery({
        queryKey: [...metricsKeys.ranking(kind, normalized), refreshToken],
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/metrics/${kind}`, {
                params: withRefresh(normalized, refreshToken > 0),
            });
            return metricsRankingResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function useMetricsProfessionals(
    params: MetricsRankingParams,
    enabled = true,
    refreshToken = 0,
) {
    return useMetricsRanking('professionals', params, enabled, refreshToken);
}

export function useMetricsDepartments(
    params: MetricsRankingParams,
    enabled = true,
    refreshToken = 0,
) {
    return useMetricsRanking('departments', params, enabled, refreshToken);
}

export function useInactivePatientsSummary(
    params: InactivePatientsQueryParams,
    enabled = true,
    refreshToken = 0,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeInactiveBaseParams(params);
    return useQuery({
        queryKey: [...metricsKeys.inactiveSummary(normalized), refreshToken],
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/metrics/inactive-patients/summary', {
                params: withRefresh(normalized, refreshToken > 0),
            });
            return inactivePatientsSummaryResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function useInactivePatientsList(
    params: InactivePatientsListParams,
    enabled = true,
    refreshToken = 0,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeInactiveListParams(params);
    return useQuery({
        queryKey: [...metricsKeys.inactiveList(normalized), refreshToken],
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/metrics/inactive-patients', {
                params: withRefresh(normalized, refreshToken > 0),
            });
            return inactivePatientsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 15 * 1000,
    });
}

export async function downloadInactivePatientsCsv(
    params: InactivePatientsListParams,
): Promise<string> {
    const normalized = normalizeInactiveBaseParams(params);
    if (params.sortBy) normalized.sortBy = params.sortBy;
    const response = await apiClient.get<Blob>('/metrics/inactive-patients/export', {
        params: normalized,
        responseType: 'blob',
        timeout: 60_000,
    });
    const dispositionHeader = response.headers['content-disposition'];
    const disposition = typeof dispositionHeader === 'string' ? dispositionHeader : undefined;
    const match = disposition ? /filename="?([^";]+)"?/i.exec(disposition) : null;
    const filename = match?.[1] ?? `pacientes-inativos-${params.preset}-${getTodayIsoDate()}.csv`;
    const blob =
        response.data instanceof Blob
            ? response.data
            : new Blob([response.data], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
}
