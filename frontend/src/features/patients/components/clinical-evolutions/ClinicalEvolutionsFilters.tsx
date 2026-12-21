import type { EvolutionsFilterState } from '@/features/patients/hooks/usePatientClinicalEvolutionsTab';
import type {
    ApiClinicalEvolutionDepartmentOption,
    PatientConsultationType,
} from '@/features/patients/types';
import { CONSULTATION_TYPE_OPTIONS } from '@/features/patients/utils/clinicalEvolutions';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { cn } from '@/shared/utils/cn';
import { Building2, Filter, RotateCcw } from 'lucide-react';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

interface ClinicalEvolutionsFiltersProps {
    filters: EvolutionsFilterState;
    setFilters: Dispatch<SetStateAction<EvolutionsFilterState>>;
    onReset: () => void;
    hasActiveFilters: boolean;
    showExtendedFilters: boolean;
    filterDepartments: readonly ApiClinicalEvolutionDepartmentOption[];
    showDateFilters: boolean;
    onToggleDateFilters: () => void;
    isDateRangeInvalid: boolean;
}
export function ClinicalEvolutionsFilters({
    filters,
    setFilters,
    onReset,
    hasActiveFilters,
    showExtendedFilters,
    filterDepartments,
    showDateFilters,
    onToggleDateFilters,
    isDateRangeInvalid,
}: ClinicalEvolutionsFiltersProps) {
    const [deptSearch, setDeptSearch] = useState('');

    const selectedDepartmentOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!filters.departmentId) return null;
        const matched = filterDepartments.find((d) => d.id === filters.departmentId);
        if (!matched) return null;
        return { id: matched.id, label: matched.name };
    }, [filterDepartments, filters.departmentId]);

    const filteredDepartmentOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(deptSearch);
        if (!needle) return [];
        return filterDepartments
            .filter((d) => normalizeTextForSearch(d.name).includes(needle))
            .map((d) => ({ id: d.id, label: d.name }));
    }, [deptSearch, filterDepartments]);

    return (
        <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <SearchInput
                    surface="subtle"
                    value={filters.search}
                    maxLength={100}
                    onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                    placeholder="Buscar por queixa, CID-10 ou texto SOAP..."
                    aria-label="Buscar nas evoluções clínicas"
                    containerClassName="flex-1"
                />
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={filters.consultationType}
                        onChange={(e) =>
                            setFilters((prev) => ({
                                ...prev,
                                consultationType: e.target.value as '' | PatientConsultationType,
                            }))
                        }
                        aria-label="Filtrar por tipo de atendimento"
                        className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                        <option value="">Todos os tipos</option>
                        {CONSULTATION_TYPE_OPTIONS.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                    {showExtendedFilters && filterDepartments.length > 0 && (
                        <div className="w-full sm:w-56">
                            <AsyncSearchCombobox
                                ariaLabel="Filtrar por departamento"
                                minSearchLength={1}
                                searchValue={deptSearch}
                                onSearchChange={setDeptSearch}
                                selectedOption={selectedDepartmentOption}
                                onSelect={(option) =>
                                    setFilters((prev) => ({
                                        ...prev,
                                        departmentId: option?.id ?? '',
                                    }))
                                }
                                options={filteredDepartmentOptions}
                                placeholder="Filtrar departamento..."
                                emptyMessage="Nenhum departamento encontrado."
                                icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            />
                        </div>
                    )}
                    {showExtendedFilters && (
                        <button
                            type="button"
                            aria-pressed={filters.onlyMine}
                            onClick={() =>
                                setFilters((prev) => ({ ...prev, onlyMine: !prev.onlyMine }))
                            }
                            className={cn(
                                'min-h-11 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                filters.onlyMine
                                    ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300',
                            )}
                        >
                            Apenas minhas
                        </button>
                    )}
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-expanded={showDateFilters}
                        onClick={onToggleDateFilters}
                        leftIcon={<Filter className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Período
                    </Button>
                    {hasActiveFilters && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setDeptSearch('');
                                onReset();
                            }}
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Limpar
                        </Button>
                    )}
                </div>
            </div>
            {showDateFilters && (
                <div className="grid grid-cols-1 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1">
                        <label
                            htmlFor="evolutions-start-date"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Data inicial
                        </label>
                        <input
                            id="evolutions-start-date"
                            type="date"
                            value={filters.startDate}
                            onChange={(e) =>
                                setFilters((prev) => ({ ...prev, startDate: e.target.value }))
                            }
                            aria-invalid={isDateRangeInvalid || undefined}
                            aria-describedby={
                                isDateRangeInvalid ? 'evolutions-date-range-error' : undefined
                            }
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isDateRangeInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                    </div>
                    <div className="space-y-1">
                        <label
                            htmlFor="evolutions-end-date"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Data final
                        </label>
                        <input
                            id="evolutions-end-date"
                            type="date"
                            value={filters.endDate}
                            onChange={(e) =>
                                setFilters((prev) => ({ ...prev, endDate: e.target.value }))
                            }
                            aria-invalid={isDateRangeInvalid || undefined}
                            aria-describedby={
                                isDateRangeInvalid ? 'evolutions-date-range-error' : undefined
                            }
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isDateRangeInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                        {isDateRangeInvalid && (
                            <p
                                id="evolutions-date-range-error"
                                role="alert"
                                className="text-[11px] text-red-600 dark:text-red-400"
                            >
                                A data final deve ser igual ou posterior à inicial.
                            </p>
                        )}
                    </div>
                </div>
            )}
            {isDateRangeInvalid && !showDateFilters && (
                <p
                    id="evolutions-date-range-error"
                    role="alert"
                    className="text-xs text-red-600 dark:text-red-400"
                >
                    A data final deve ser igual ou posterior à data inicial. Ajuste o período nos
                    filtros para atualizar a listagem.
                </p>
            )}
        </section>
    );
}
