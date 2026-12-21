import { useAppointmentProfessionals } from '@/features/appointments/api/appointmentsApi';
import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import {
    AlertCircle,
    CalendarDays,
    RefreshCw,
    RotateCcw,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type {
    MetricsBillingType,
    MetricsFinancialBasis,
    MetricsPeriodPreset,
    MetricsPayoutBasis,
} from '../types';
import { PERIOD_PRESET_OPTIONS } from '../utils/metricsPeriodPresets';

export interface MetricsFilterBarProps {
    periodPreset: MetricsPeriodPreset;
    customStartDate: string;
    customEndDate: string;
    departmentId: string;
    professionalId: string;
    billingType: MetricsBillingType;
    financialBasis: MetricsFinancialBasis;
    payoutBasis: MetricsPayoutBasis;
    comparePrevious: boolean;
    showComparePrevious?: boolean;
    canViewFinancial: boolean;
    periodError: string | null;
    hasActiveFilters?: boolean;
    onPeriodPresetChange: (preset: MetricsPeriodPreset) => void;
    onCustomStartDateChange: (value: string) => void;
    onCustomEndDateChange: (value: string) => void;
    onDepartmentChange: (value: string) => void;
    onProfessionalChange: (value: string) => void;
    onBillingTypeChange: (value: MetricsBillingType) => void;
    onFinancialBasisChange: (value: MetricsFinancialBasis) => void;
    onPayoutBasisChange: (value: MetricsPayoutBasis) => void;
    onComparePreviousChange: (value: boolean) => void;
    onClearFilters?: () => void;
}

export interface MetricsFilterBarQueryState {
    isFetching?: boolean;
    generatedAt?: string | null;
    cached?: boolean;
    onRefresh: () => void;
}

interface MetricsFilterBarComponentProps
    extends MetricsFilterBarProps,
        MetricsFilterBarQueryState {}

interface FilterChip {
    key: string;
    label: string;
    onRemove: () => void;
}

export function MetricsFilterBar({
    periodPreset,
    customStartDate,
    customEndDate,
    departmentId,
    professionalId,
    billingType,
    financialBasis,
    payoutBasis,
    comparePrevious,
    showComparePrevious = false,
    canViewFinancial,
    periodError,
    onPeriodPresetChange,
    onCustomStartDateChange,
    onCustomEndDateChange,
    onDepartmentChange,
    onProfessionalChange,
    onBillingTypeChange,
    onFinancialBasisChange,
    onPayoutBasisChange,
    onComparePreviousChange,
    onClearFilters,
    isFetching = false,
    generatedAt,
    cached = false,
    onRefresh,
}: MetricsFilterBarComponentProps) {
    const [filtersOpen, setFiltersOpen] = useState(false);
    const { data: departments = [] } = useDepartmentOptions('', true);
    const { data: professionals = [] } = useAppointmentProfessionals(true);

    const departmentMissing =
        Boolean(departmentId) && !departments.some((department) => department.id === departmentId);
    const professionalMissing =
        Boolean(professionalId) &&
        !professionals.some((professional) => professional.id === professionalId);

    const chips: FilterChip[] = [];
    if (departmentId) {
        const departmentName = departments.find((item) => item.id === departmentId)?.name;
        chips.push({
            key: 'department',
            label: `Departamento: ${departmentName ?? 'Selecionado'}`,
            onRemove: () => onDepartmentChange(''),
        });
    }
    if (professionalId) {
        const professionalName = professionals.find((item) => item.id === professionalId)?.name;
        chips.push({
            key: 'professional',
            label: `Profissional: ${professionalName ?? 'Selecionado'}`,
            onRemove: () => onProfessionalChange(''),
        });
    }
    if (billingType !== 'all') {
        chips.push({
            key: 'billing',
            label: billingType === 'private' ? 'Cobrança: Particular' : 'Cobrança: Convênio',
            onRemove: () => onBillingTypeChange('all'),
        });
    }
    if (financialBasis !== 'paid') {
        chips.push({
            key: 'financialBasis',
            label: 'Regime: Ativos (exceto canceladas)',
            onRemove: () => onFinancialBasisChange('paid'),
        });
    }
    if (payoutBasis !== 'accrual') {
        chips.push({
            key: 'payoutBasis',
            label: 'Repasses: Caixa',
            onRemove: () => onPayoutBasisChange('accrual'),
        });
    }
    if (showComparePrevious && comparePrevious === false) {
        chips.push({
            key: 'comparePrevious',
            label: 'Sem comparativo',
            onRemove: () => onComparePreviousChange(true),
        });
    }

    const handlePresetClick = (preset: MetricsPeriodPreset) => {
        onPeriodPresetChange(preset);
        if (preset === 'custom') setFiltersOpen(true);
    };

    return (
        <div className="space-y-2">
            <section
                aria-label="Filtros de métricas"
                className="rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-4 dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                    <div
                        className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
                        role="group"
                        aria-label="Período das métricas"
                    >
                        {PERIOD_PRESET_OPTIONS.map((option) => {
                            const active = periodPreset === option.id;
                            return (
                                <button
                                    key={option.id}
                                    type="button"
                                    aria-pressed={active}
                                    title={option.label}
                                    onClick={() => handlePresetClick(option.id)}
                                    className={cn(
                                        'min-h-8 shrink-0 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors',
                                        active
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    {option.shortLabel}
                                </button>
                            );
                        })}
                    </div>

                    {periodPreset === 'custom' && (
                        <button
                            type="button"
                            onClick={() => setFiltersOpen(true)}
                            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            title="Editar período personalizado"
                        >
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="tabular-nums">
                                {customStartDate ? formatDateBr(customStartDate) : 'Início'} –{' '}
                                {customEndDate ? formatDateBr(customEndDate) : 'Fim'}
                            </span>
                        </button>
                    )}

                    <Button
                        type="button"
                        variant={chips.length > 0 ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => setFiltersOpen(true)}
                        leftIcon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
                        className="min-h-8 px-2.5 text-xs"
                    >
                        Filtros
                        {chips.length > 0 ? ` (${chips.length})` : ''}
                    </Button>

                    <div className="ml-auto flex items-center gap-2">
                        {generatedAt && (
                            <span className="hidden text-[11px] text-slate-500 tabular-nums md:inline dark:text-slate-400">
                                Atualizado em {formatDateTime(generatedAt)}
                            </span>
                        )}
                        {generatedAt && cached && (
                            <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline dark:bg-slate-800 dark:text-slate-400">
                                cache
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={onRefresh}
                            disabled={isFetching}
                            aria-label="Atualizar métricas"
                            title="Atualizar métricas"
                            className="min-h-8 px-2.5 text-xs"
                            leftIcon={
                                <RefreshCw
                                    className={cn('h-4 w-4', isFetching && 'animate-spin')}
                                    aria-hidden="true"
                                />
                            }
                        >
                            <span className="hidden sm:inline">
                                {isFetching ? 'Atualizando...' : 'Atualizar'}
                            </span>
                        </Button>
                    </div>
                </div>

                {chips.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {chips.map((chip) => (
                            <button
                                key={chip.key}
                                type="button"
                                onClick={chip.onRemove}
                                title="Remover filtro"
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
                            >
                                <span>{chip.label}</span>
                                <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                        ))}
                        {onClearFilters && (
                            <button
                                type="button"
                                onClick={onClearFilters}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                Limpar
                            </button>
                        )}
                    </div>
                )}

                {periodError && (
                    <p
                        role="alert"
                        className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{periodError}</span>
                    </p>
                )}
            </section>

            <Modal
                open={filtersOpen}
                onClose={() => setFiltersOpen(false)}
                title="Filtros e período"
                description="Refine o recorte das métricas. As alterações são aplicadas automaticamente."
                size="xl"
            >
                <div className="space-y-5">
                    {periodPreset === 'custom' && (
                        <div className="space-y-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Período personalizado
                            </p>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Input
                                    label="Data inicial"
                                    type="date"
                                    value={customStartDate}
                                    max={customEndDate || undefined}
                                    onChange={(event) =>
                                        onCustomStartDateChange(event.target.value)
                                    }
                                />
                                <Input
                                    label="Data final"
                                    type="date"
                                    value={customEndDate}
                                    min={customStartDate || undefined}
                                    onChange={(event) => onCustomEndDateChange(event.target.value)}
                                />
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Select
                            label="Departamento"
                            value={departmentId}
                            onChange={(event) => onDepartmentChange(event.target.value)}
                        >
                            <option value="">Todos os departamentos</option>
                            {departmentMissing && (
                                <option value={departmentId}>Departamento selecionado</option>
                            )}
                            {departments.map((department) => (
                                <option key={department.id} value={department.id}>
                                    {department.name}
                                </option>
                            ))}
                        </Select>

                        <Select
                            label="Profissional"
                            value={professionalId}
                            onChange={(event) => onProfessionalChange(event.target.value)}
                        >
                            <option value="">Todos os profissionais</option>
                            {professionalMissing && (
                                <option value={professionalId}>Profissional selecionado</option>
                            )}
                            {professionals.map((professional) => (
                                <option key={professional.id} value={professional.id}>
                                    {professional.name}
                                </option>
                            ))}
                        </Select>
                    </div>

                    {canViewFinancial && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Select
                                label="Tipo de cobrança"
                                value={billingType}
                                onChange={(event) =>
                                    onBillingTypeChange(event.target.value as MetricsBillingType)
                                }
                            >
                                <option value="all">Particular e convênio</option>
                                <option value="private">Particular</option>
                                <option value="insurance">Convênio</option>
                            </Select>

                            <Select
                                label="Regime financeiro"
                                value={financialBasis}
                                onChange={(event) =>
                                    onFinancialBasisChange(
                                        event.target.value as MetricsFinancialBasis,
                                    )
                                }
                            >
                                <option value="paid">Recebidos (pagas)</option>
                                <option value="all_active">Ativos (não canceladas)</option>
                            </Select>

                            <Select
                                label="Regime de repasses"
                                value={payoutBasis}
                                onChange={(event) =>
                                    onPayoutBasisChange(event.target.value as MetricsPayoutBasis)
                                }
                            >
                                <option value="accrual">Competência (gerados)</option>
                                <option value="cash">Caixa (lotes pagos)</option>
                            </Select>
                        </div>
                    )}

                    {showComparePrevious && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                    Comparar com o período anterior
                                </p>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    Exibe a variação percentual ao lado dos indicadores.
                                </p>
                            </div>
                            <Switch
                                checked={comparePrevious}
                                onChange={onComparePreviousChange}
                                ariaLabel="Comparar com o período anterior"
                            />
                        </div>
                    )}

                    {periodError && (
                        <p
                            role="alert"
                            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{periodError}</span>
                        </p>
                    )}

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                        <div>
                            {chips.length > 0 && onClearFilters && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={onClearFilters}
                                    leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                                >
                                    Limpar filtros
                                </Button>
                            )}
                        </div>
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setFiltersOpen(false)}
                        >
                            Concluir
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
