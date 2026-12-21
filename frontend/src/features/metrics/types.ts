export type {
    InactivePatientItem,
    InactivePatientsListResponse,
    InactivePatientsSummaryResponse,
    MetricsOverviewResponse,
    MetricsRankingItem,
    MetricsRankingResponse,
    MetricsRankingTotals,
} from './schemas/metricsResponseSchemas';

export type MetricsTab = 'overview' | 'professionals' | 'departments' | 'inactive';

export type MetricsPeriodPreset = '7d' | '30d' | '90d' | '6m' | '1y' | 'custom';

export type MetricsBillingType = 'all' | 'private' | 'insurance';
export type MetricsFinancialBasis = 'paid' | 'all_active';
export type MetricsPayoutBasis = 'accrual' | 'cash';
export type MetricsGranularity = 'day' | 'week' | 'month';

export type MetricsRankingSortBy =
    | 'appointments'
    | 'completed'
    | 'evasionCount'
    | 'evasionRate'
    | 'clinicRevenue'
    | 'grossRevenue'
    | 'payoutsGenerated'
    | 'payoutsPaid';

export type MetricsSortDir = 'desc' | 'asc';

export interface MetricsPeriodParams {
    startDate?: string;
    endDate?: string;
    departmentId?: string;
    professionalId?: string;
    billingType?: MetricsBillingType;
    financialBasis?: MetricsFinancialBasis;
    payoutBasis?: MetricsPayoutBasis;
}

export interface MetricsOverviewParams extends MetricsPeriodParams {
    comparePrevious?: boolean;
}

export interface MetricsRankingParams extends MetricsPeriodParams {
    sortBy?: MetricsRankingSortBy;
    sortDir?: MetricsSortDir;
    minAppointments?: number;
    limit?: number;
    page?: number;
}

export type InactivePatientsPreset = '3m' | '6m' | '1y' | 'custom';
export type InactivePatientsActivityScope = 'all' | 'previously_attended' | 'never_attended';
export type InactivePatientsCoverageType = 'all' | 'particular' | 'convenio';
export type InactivePatientsSortBy = 'lastActivityAsc' | 'lastActivityDesc' | 'nameAsc';

export interface InactivePatientsQueryParams {
    preset: InactivePatientsPreset;
    inactiveDays?: number;
    inactiveSince?: string;
    excludeWithFutureAppointment?: boolean;
    activityScope?: InactivePatientsActivityScope;
    lastDepartmentId?: string;
    lastProfessionalId?: string;
    coverageType?: InactivePatientsCoverageType;
    search?: string;
}

export interface InactivePatientsListParams extends InactivePatientsQueryParams {
    sortBy?: InactivePatientsSortBy;
    limit?: number;
    page?: number;
}

export interface MetricsGlobalFiltersState {
    periodPreset: MetricsPeriodPreset;
    customStartDate: string;
    customEndDate: string;
    departmentId: string;
    professionalId: string;
    billingType: MetricsBillingType;
    financialBasis: MetricsFinancialBasis;
    payoutBasis: MetricsPayoutBasis;
    comparePrevious: boolean;
}
