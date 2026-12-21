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

export type InactivePatientsPreset = '3m' | '6m' | '1y' | 'custom';
export type InactivePatientsActivityScope = 'all' | 'previously_attended' | 'never_attended';
export type InactivePatientsCoverageType = 'all' | 'particular' | 'convenio';
export type InactivePatientsSortBy = 'lastActivityAsc' | 'lastActivityDesc' | 'nameAsc';

export interface MetricsPeriodFilters {
    startDate: Date;
    endDate: Date;
    departmentId?: string;
    professionalId?: string;
    billingType: MetricsBillingType;
    financialBasis: MetricsFinancialBasis;
    payoutBasis: MetricsPayoutBasis;
}

export interface MetricsAppointmentAggregate {
    totalAppointments: number;
    completedCount: number;
    noShowCount: number;
    cancelledCount: number;
    avgAttendanceDurationSeconds: number | null;
    avgWaitSeconds: number | null;
}

export interface MetricsFinancialAggregate {
    ordersCount: number;
    grossRevenueCents: number;
    netRevenueCents: number;
    clinicRevenueCents: number;
    payoutsGeneratedCents: number;
    payoutsPaidCents: number;
}

export interface MetricsRankingItem {
    id: string;
    name: string;
    isUnassigned: boolean;
    appointmentsCount: number;
    completedCount: number;
    attendanceRatePct: number;
    noShowCount: number;
    cancelledCount: number;
    evasionCount: number;
    evasionRatePct: number;
    avgAttendanceDurationSeconds: number | null;
    avgWaitSeconds: number | null;
    financial: {
        grossRevenueCents: number;
        netRevenueCents: number;
        clinicRevenueCents: number;
        payoutsGeneratedCents: number;
        payoutsSettledCents: number;
        payoutsPendingCents: number;
        payoutsPaidInPeriodCents: number;
        avgTicketCents: number;
    } | null;
}

export interface MetricsRankingTotals {
    appointmentsCount: number;
    completedCount: number;
    noShowCount: number;
    cancelledCount: number;
    evasionCount: number;
    grossRevenueCents: number;
    netRevenueCents: number;
    clinicRevenueCents: number;
    payoutsGeneratedCents: number;
    payoutsSettledCents: number;
    payoutsPendingCents: number;
    payoutsPaidInPeriodCents: number;
}

export interface InactivePatientsFilters {
    cutoffDate: Date;
    excludeWithFutureAppointment: boolean;
    activityScope: InactivePatientsActivityScope;
    lastDepartmentId?: string;
    lastProfessionalId?: string;
    coverageType: InactivePatientsCoverageType;
    search?: string;
    sortBy: InactivePatientsSortBy;
}

export interface InactivePatientItem {
    patientId: string;
    fullName: string;
    socialName: string | null;
    phone: string;
    email: string | null;
    coverageType: 'particular' | 'convenio';
    insuranceName: string | null;
    createdAt: string;
    lastActivityAt: string | null;
    lastActivityType: string | null;
    lastCompletedAppointmentAt: string | null;
    daysInactive: number;
    lastDepartmentName: string | null;
    lastProfessionalName: string | null;
    hasFutureAppointment: boolean;
}
