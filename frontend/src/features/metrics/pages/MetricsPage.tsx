import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import {
    Building2,
    ChartNoAxesCombined,
    Loader2,
    ShieldAlert,
    UserX,
    Users,
} from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DepartmentsMetricsTab } from '../components/DepartmentsMetricsTab';
import { InactivePatientsTab } from '../components/InactivePatientsTab';
import type { MetricsFilterBarProps } from '../components/MetricsFilterBar';
import { MetricsOverviewTab } from '../components/MetricsOverviewTab';
import { ProfessionalsMetricsTab } from '../components/ProfessionalsMetricsTab';
import type {
    MetricsBillingType,
    MetricsFinancialBasis,
    MetricsPeriodPreset,
    MetricsPayoutBasis,
    MetricsRankingSortBy,
    MetricsTab,
} from '../types';
import {
    PERIOD_PRESET_OPTIONS,
    resolvePeriodRange,
} from '../utils/metricsPeriodPresets';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PERIOD_PRESETS: readonly MetricsPeriodPreset[] = PERIOD_PRESET_OPTIONS.map(
    (option) => option.id,
);

function parsePeriodPreset(raw: string | null): MetricsPeriodPreset {
    if (raw && (VALID_PERIOD_PRESETS as readonly string[]).includes(raw)) {
        return raw as MetricsPeriodPreset;
    }
    return '30d';
}

function parseBillingType(raw: string | null): MetricsBillingType {
    if (raw === 'private' || raw === 'insurance') return raw;
    return 'all';
}

function parseFinancialBasis(raw: string | null): MetricsFinancialBasis {
    if (raw === 'all_active') return raw;
    return 'paid';
}

function parsePayoutBasis(raw: string | null): MetricsPayoutBasis {
    if (raw === 'cash') return raw;
    return 'accrual';
}

function parseOptionalUuid(raw: string | null): string {
    if (!raw || !UUID_REGEX.test(raw)) return '';
    return raw;
}

export function MetricsPage() {
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const [searchParams, setSearchParams] = useSearchParams();

    const canShow = can(PERMISSIONS.METRICS_SHOW);
    const canFinancial = can(PERMISSIONS.METRICS_FINANCIAL);
    const canInactive = can(PERMISSIONS.METRICS_PATIENTS_INACTIVE);
    const canExport = can(PERMISSIONS.METRICS_EXPORT);

    const updateParams = useCallback(
        (mutate: (params: URLSearchParams) => void, options?: { replace?: boolean }) => {
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                mutate(next);
                return next;
            }, options);
        },
        [setSearchParams],
    );

    const periodPreset = parsePeriodPreset(searchParams.get('preset'));
    const customStartDate = searchParams.get('startDate') ?? '';
    const customEndDate = searchParams.get('endDate') ?? '';
    const departmentId = parseOptionalUuid(searchParams.get('departmentId'));
    const professionalId = parseOptionalUuid(searchParams.get('professionalId'));
    const billingType = parseBillingType(searchParams.get('billingType'));
    const financialBasis = parseFinancialBasis(searchParams.get('financialBasis'));
    const payoutBasis = parsePayoutBasis(searchParams.get('payoutBasis'));
    const comparePrevious = searchParams.get('comparePrevious') !== 'false';

    const resolvedPeriod = useMemo(
        () => resolvePeriodRange(periodPreset, customStartDate, customEndDate),
        [periodPreset, customStartDate, customEndDate],
    );
    const periodRange = useMemo(
        () => ({
            startDate: resolvedPeriod.startDate,
            endDate: resolvedPeriod.endDate,
        }),
        [resolvedPeriod.startDate, resolvedPeriod.endDate],
    );
    const periodValid = !resolvedPeriod.error;

    const requestedTab = searchParams.get('tab');
    let activeTab: MetricsTab;
    if (requestedTab === 'inactive') {
        activeTab = 'inactive';
    } else if (
        canShow &&
        (requestedTab === 'professionals' || requestedTab === 'departments')
    ) {
        activeTab = requestedTab;
    } else {
        activeTab = canShow ? 'overview' : 'inactive';
    }

    const updateFilterParams = useCallback(
        (mutate: (params: URLSearchParams) => void) => {
            updateParams((next) => {
                next.delete('page');
                mutate(next);
            });
        },
        [updateParams],
    );

    const handleTabChange = (
        tab: MetricsTab,
        options?: { sortBy?: MetricsRankingSortBy },
    ) => {
        updateParams((next) => {
            next.set('tab', tab);
            if (options?.sortBy) {
                if (options.sortBy === 'appointments') next.delete('sortBy');
                else next.set('sortBy', options.sortBy);
                next.delete('minAppointments');
                next.delete('page');
            }
        });
    };

    const handlePeriodPresetChange = (nextPreset: MetricsPeriodPreset) => {
        updateFilterParams((next) => {
            if (nextPreset === 'custom') {
                if (!next.get('startDate') || !next.get('endDate')) {
                    const defaults = resolvePeriodRange('30d', '', '');
                    next.set('startDate', defaults.startDate);
                    next.set('endDate', defaults.endDate);
                }
            } else {
                next.delete('startDate');
                next.delete('endDate');
            }
            if (nextPreset === '30d') next.delete('preset');
            else next.set('preset', nextPreset);
        });
    };

    const handleCustomStartDateChange = (value: string) => {
        updateFilterParams((next) => {
            if (value) next.set('startDate', value);
            else next.delete('startDate');
        });
    };

    const handleCustomEndDateChange = (value: string) => {
        updateFilterParams((next) => {
            if (value) next.set('endDate', value);
            else next.delete('endDate');
        });
    };

    const handleDepartmentChange = (value: string) => {
        updateFilterParams((next) => {
            if (value) next.set('departmentId', value);
            else next.delete('departmentId');
        });
    };

    const handleProfessionalChange = (value: string) => {
        updateFilterParams((next) => {
            if (value) next.set('professionalId', value);
            else next.delete('professionalId');
        });
    };

    const handleBillingTypeChange = (value: MetricsBillingType) => {
        updateFilterParams((next) => {
            if (value === 'all') next.delete('billingType');
            else next.set('billingType', value);
        });
    };

    const handleFinancialBasisChange = (value: MetricsFinancialBasis) => {
        updateFilterParams((next) => {
            if (value === 'paid') next.delete('financialBasis');
            else next.set('financialBasis', value);
        });
    };

    const handlePayoutBasisChange = (value: MetricsPayoutBasis) => {
        updateFilterParams((next) => {
            if (value === 'accrual') next.delete('payoutBasis');
            else next.set('payoutBasis', value);
        });
    };

    const handleComparePreviousChange = (value: boolean) => {
        updateFilterParams((next) => {
            if (value) next.delete('comparePrevious');
            else next.set('comparePrevious', 'false');
        });
    };

    const handleClearFilters = () => {
        updateFilterParams((next) => {
            next.delete('departmentId');
            next.delete('professionalId');
            next.delete('billingType');
            next.delete('financialBasis');
            next.delete('payoutBasis');
            next.delete('comparePrevious');
        });
    };

    const filterBarProps: MetricsFilterBarProps = {
        periodPreset,
        customStartDate,
        customEndDate,
        departmentId,
        professionalId,
        billingType,
        financialBasis,
        payoutBasis,
        comparePrevious,
        showComparePrevious: activeTab === 'overview',
        canViewFinancial: canFinancial,
        periodError: resolvedPeriod.error,
        onPeriodPresetChange: handlePeriodPresetChange,
        onCustomStartDateChange: handleCustomStartDateChange,
        onCustomEndDateChange: handleCustomEndDateChange,
        onDepartmentChange: handleDepartmentChange,
        onProfessionalChange: handleProfessionalChange,
        onBillingTypeChange: handleBillingTypeChange,
        onFinancialBasisChange: handleFinancialBasisChange,
        onPayoutBasisChange: handlePayoutBasisChange,
        onComparePreviousChange: handleComparePreviousChange,
        onClearFilters: handleClearFilters,
    };

    if (loadingPermissions) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Verificando permissões de acesso...</span>
            </div>
        );
    }

    if (!canShow && !canInactive) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui permissão para acessar a área de métricas."
                action={
                    <Link to={APP_ROUTES.home}>
                        <Button variant="secondary" size="sm">
                            Voltar ao início
                        </Button>
                    </Link>
                }
            />
        );
    }

    const tabs: readonly { id: MetricsTab; label: string; icon: typeof ChartNoAxesCombined }[] = [
        ...(canShow
            ? [
                  { id: 'overview' as const, label: 'Visão Geral', icon: ChartNoAxesCombined },
                  { id: 'professionals' as const, label: 'Profissionais', icon: Users },
                  { id: 'departments' as const, label: 'Departamentos', icon: Building2 },
              ]
            : []),
        { id: 'inactive' as const, label: 'Pacientes Inativos', icon: UserX },
    ];

    return (
        <div className="space-y-6">
            <header className="rounded-2xl border border-slate-200 bg-white px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/30">
                            <ChartNoAxesCombined className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div>
                            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white leading-tight">
                                Métricas
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                                Visão gerencial de agendamentos, receita e retenção de pacientes.
                            </p>
                        </div>
                    </div>

                    <nav
                        aria-label="Navegação do módulo de métricas"
                        className="inline-flex flex-wrap items-center gap-1 self-start lg:self-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                        {tabs.map((tab) => {
                            const TabIcon = tab.icon;
                            const active = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => handleTabChange(tab.id)}
                                    className={cn(
                                        'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                                        active
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    <TabIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </nav>
                </div>
            </header>

            {activeTab === 'overview' && canShow && (
                <MetricsOverviewTab
                    filterBarProps={filterBarProps}
                    periodRange={periodRange}
                    periodValid={periodValid}
                    enabled={activeTab === 'overview'}
                    canViewFinancial={canFinancial}
                    canViewInactive
                    onNavigateTab={handleTabChange}
                />
            )}

            {activeTab === 'professionals' && canShow && (
                <ProfessionalsMetricsTab
                    filterBarProps={filterBarProps}
                    periodRange={periodRange}
                    periodValid={periodValid}
                    enabled={activeTab === 'professionals'}
                    canViewFinancial={canFinancial}
                />
            )}

            {activeTab === 'departments' && canShow && (
                <DepartmentsMetricsTab
                    filterBarProps={filterBarProps}
                    periodRange={periodRange}
                    periodValid={periodValid}
                    enabled={activeTab === 'departments'}
                    canViewFinancial={canFinancial}
                />
            )}

            {activeTab === 'inactive' && (
                <InactivePatientsTab canViewList={canInactive} canExport={canExport} />
            )}
        </div>
    );
}
