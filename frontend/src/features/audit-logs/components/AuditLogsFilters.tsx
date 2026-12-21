import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { cn } from '@/shared/utils/cn';
import { Filter, Loader2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { AuditLogStatus } from '../types';
import {
    countActiveAdvancedFilters,
    hasInvalidDateRange,
    isInvalidUuidInput,
    type AuditLogsFilterState,
} from '../utils/auditFilters';
import { AUDIT_ENTITY_OPTIONS } from '../utils/auditLabels';

interface AuditLogsFiltersProps {
    filters: AuditLogsFilterState;
    onFilterChange: <K extends keyof AuditLogsFilterState>(
        key: K,
        value: AuditLogsFilterState[K],
    ) => void;
    onClear: () => void;
    hasAnyFilter: boolean;
    loadedCount: number;
    hasNextPage: boolean;
    isInitialLoading: boolean;
    isRefreshing: boolean;
}

export function AuditLogsFilters({
    filters,
    onFilterChange,
    onClear,
    hasAnyFilter,
    loadedCount,
    hasNextPage,
    isInitialLoading,
    isRefreshing,
}: AuditLogsFiltersProps) {
    const [showAdvanced, setShowAdvanced] = useState(false);

    const activeAdvancedCount = countActiveAdvancedFilters(filters);
    const isActorIdInvalid = isInvalidUuidInput(filters.actorId);
    const isSubjectIdInvalid = isInvalidUuidInput(filters.subjectId);
    const isEntityIdInvalid = isInvalidUuidInput(filters.entityId);
    const isDateRangeInvalid = hasInvalidDateRange(filters.startDate, filters.endDate);

    return (
        <section className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                <SearchInput
                    surface="subtle"
                    value={filters.action}
                    onChange={(e) => onFilterChange('action', e.target.value)}
                    placeholder="Filtrar por ação (ex.: user.email_changed, access.denied)..."
                    aria-label="Filtrar logs por ação"
                    containerClassName="flex-1"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                    <select
                        value={filters.entityType}
                        onChange={(e) => onFilterChange('entityType', e.target.value)}
                        aria-label="Filtrar por tipo de entidade"
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-brand-600 focus:bg-white sm:w-auto sm:min-w-44 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                        <option value="">Todas as entidades</option>
                        {AUDIT_ENTITY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>

                    <select
                        value={filters.status}
                        onChange={(e) =>
                            onFilterChange('status', e.target.value as '' | AuditLogStatus)
                        }
                        aria-label="Filtrar por resultado"
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-brand-600 focus:bg-white sm:w-auto sm:min-w-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                        <option value="">Todos os status</option>
                        <option value="success">Sucesso</option>
                        <option value="failure">Falha / Negado</option>
                    </select>

                    <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        onClick={() => setShowAdvanced((prev) => !prev)}
                        aria-expanded={showAdvanced}
                        leftIcon={<Filter className="h-4 w-4" aria-hidden="true" />}
                        className="w-full rounded-xl sm:w-auto"
                    >
                        {activeAdvancedCount > 0 ? `Filtros (${activeAdvancedCount})` : 'Filtros'}
                    </Button>

                    {hasAnyFilter && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="md"
                            onClick={onClear}
                            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                            className="w-full rounded-xl sm:w-auto"
                        >
                            Limpar
                        </Button>
                    )}
                </div>
            </div>

            {showAdvanced && (
                <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="space-y-1">
                        <label
                            htmlFor="audit-start-date"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Data inicial
                        </label>
                        <input
                            id="audit-start-date"
                            type="date"
                            value={filters.startDate}
                            onChange={(e) => onFilterChange('startDate', e.target.value)}
                            aria-invalid={isDateRangeInvalid || undefined}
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
                            htmlFor="audit-end-date"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            Data final
                        </label>
                        <input
                            id="audit-end-date"
                            type="date"
                            value={filters.endDate}
                            onChange={(e) => onFilterChange('endDate', e.target.value)}
                            aria-invalid={isDateRangeInvalid || undefined}
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isDateRangeInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                        {isDateRangeInvalid && (
                            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
                                A data final deve ser igual ou posterior à inicial.
                            </p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="audit-actor-id"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            ID do ator (UUID)
                        </label>
                        <input
                            id="audit-actor-id"
                            type="text"
                            value={filters.actorId}
                            onChange={(e) => onFilterChange('actorId', e.target.value)}
                            placeholder="xxxxxxxx-xxxx-..."
                            aria-invalid={isActorIdInvalid || undefined}
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isActorIdInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                        {isActorIdInvalid && (
                            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
                                Informe um UUID completo válido.
                            </p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="audit-subject-id"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            ID do titular — LGPD (UUID)
                        </label>
                        <input
                            id="audit-subject-id"
                            type="text"
                            value={filters.subjectId}
                            onChange={(e) => onFilterChange('subjectId', e.target.value)}
                            placeholder="xxxxxxxx-xxxx-..."
                            aria-invalid={isSubjectIdInvalid || undefined}
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isSubjectIdInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                        {isSubjectIdInvalid && (
                            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
                                Informe um UUID completo válido.
                            </p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label
                            htmlFor="audit-entity-id"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                        >
                            ID da entidade (UUID)
                        </label>
                        <input
                            id="audit-entity-id"
                            type="text"
                            value={filters.entityId}
                            onChange={(e) => onFilterChange('entityId', e.target.value)}
                            placeholder="xxxxxxxx-xxxx-..."
                            aria-invalid={isEntityIdInvalid || undefined}
                            className={cn(
                                'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                isEntityIdInvalid
                                    ? 'border-red-500 focus:border-red-600'
                                    : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                            )}
                        />
                        {isEntityIdInvalid && (
                            <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
                                Informe um UUID completo válido.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {!isInitialLoading && (
                <div className="flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                    {isRefreshing && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                        {loadedCount} {loadedCount === 1 ? 'registro' : 'registros'} carregado
                        {loadedCount === 1 ? '' : 's'}
                        {hasNextPage ? ' · mais disponíveis' : ''}
                    </span>
                </div>
            )}
        </section>
    );
}
