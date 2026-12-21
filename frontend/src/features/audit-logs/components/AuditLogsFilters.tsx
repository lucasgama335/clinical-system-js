import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { Filter, Loader2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { AuditLogStatus } from '../types';
import {
    countActiveTechnicalFilters,
    hasInvalidDateRange,
    isInvalidUuidInput,
    type AuditLogsFilterState,
} from '../utils/auditFilters';
import { AUDIT_ACTION_GROUPED_OPTIONS, AUDIT_ENTITY_OPTIONS } from '../utils/auditLabels';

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

const FIELD_SELECT_CLASS =
    'block min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

const FIELD_INPUT_CLASS =
    'block min-h-10 w-full rounded-xl border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100';

const FIELD_LABEL_CLASS =
    'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400';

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

    const activeTechnicalCount = countActiveTechnicalFilters(filters);
    const isActorIdInvalid = isInvalidUuidInput(filters.actorId);
    const isSubjectIdInvalid = isInvalidUuidInput(filters.subjectId);
    const isEntityIdInvalid = isInvalidUuidInput(filters.entityId);
    const isDateRangeInvalid = hasInvalidDateRange(filters.startDate, filters.endDate);

    const dateInputClass = (invalid: boolean) =>
        cn(
            FIELD_INPUT_CLASS,
            invalid
                ? 'border-red-500 focus:border-red-600'
                : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
        );

    const uuidInputClass = (invalid: boolean) =>
        cn(
            FIELD_INPUT_CLASS,
            'font-mono placeholder:text-slate-400',
            invalid
                ? 'border-red-500 focus:border-red-600'
                : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
        );

    return (
        <section
            aria-label="Filtros de auditoria"
            className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
                <div className="sm:col-span-2 xl:col-span-4">
                    <label htmlFor="audit-action" className={FIELD_LABEL_CLASS}>
                        O que aconteceu?
                    </label>
                    <select
                        id="audit-action"
                        value={filters.action}
                        onChange={(event) => onFilterChange('action', event.target.value)}
                        className={FIELD_SELECT_CLASS}
                    >
                        <option value="">Todos os eventos</option>
                        {AUDIT_ACTION_GROUPED_OPTIONS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                                {group.options.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </div>

                <div className="xl:col-span-2">
                    <label htmlFor="audit-entity-type" className={FIELD_LABEL_CLASS}>
                        Tipo de registro
                    </label>
                    <select
                        id="audit-entity-type"
                        value={filters.entityType}
                        onChange={(event) => onFilterChange('entityType', event.target.value)}
                        className={FIELD_SELECT_CLASS}
                    >
                        <option value="">Todos os tipos</option>
                        {AUDIT_ENTITY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="xl:col-span-2">
                    <label htmlFor="audit-start-date" className={FIELD_LABEL_CLASS}>
                        Data inicial
                    </label>
                    <input
                        id="audit-start-date"
                        type="date"
                        value={filters.startDate}
                        onChange={(event) => onFilterChange('startDate', event.target.value)}
                        aria-invalid={isDateRangeInvalid || undefined}
                        className={dateInputClass(isDateRangeInvalid)}
                    />
                </div>

                <div className="xl:col-span-2">
                    <label htmlFor="audit-end-date" className={FIELD_LABEL_CLASS}>
                        Data final
                    </label>
                    <input
                        id="audit-end-date"
                        type="date"
                        value={filters.endDate}
                        onChange={(event) => onFilterChange('endDate', event.target.value)}
                        aria-invalid={isDateRangeInvalid || undefined}
                        className={dateInputClass(isDateRangeInvalid)}
                    />
                    {isDateRangeInvalid && (
                        <p role="alert" className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                            A data final deve ser igual ou posterior à inicial.
                        </p>
                    )}
                </div>

                <div className="xl:col-span-2">
                    <label htmlFor="audit-status" className={FIELD_LABEL_CLASS}>
                        Resultado
                    </label>
                    <select
                        id="audit-status"
                        value={filters.status}
                        onChange={(event) =>
                            onFilterChange('status', event.target.value as '' | AuditLogStatus)
                        }
                        className={FIELD_SELECT_CLASS}
                    >
                        <option value="">Todos os resultados</option>
                        <option value="success">Concluído com sucesso</option>
                        <option value="failure">Falha ou acesso negado</option>
                    </select>
                </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-9 rounded-xl px-3 text-xs"
                        onClick={() => setShowAdvanced((prev) => !prev)}
                        aria-expanded={showAdvanced}
                        leftIcon={<Filter className="h-4 w-4" aria-hidden="true" />}
                    >
                        Busca por código
                        {activeTechnicalCount > 0 ? ` (${activeTechnicalCount})` : ''}
                    </Button>

                    {hasAnyFilter && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-9 rounded-xl px-2.5 text-xs"
                            onClick={onClear}
                            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                        >
                            Limpar filtros
                        </Button>
                    )}
                </div>

                {!isInitialLoading && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {isRefreshing && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {loadedCount} {loadedCount === 1 ? 'evento carregado' : 'eventos carregados'}
                            {hasNextPage ? ' · há mais eventos disponíveis' : ''}
                        </span>
                    </div>
                )}
            </div>

            {showAdvanced && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/30">
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Use estes campos apenas se precisar localizar um evento por código técnico,
                        por exemplo com o apoio da equipe de suporte.
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                            <label htmlFor="audit-actor-id" className={FIELD_LABEL_CLASS}>
                                Código do usuário responsável
                            </label>
                            <input
                                id="audit-actor-id"
                                type="text"
                                value={filters.actorId}
                                onChange={(event) =>
                                    onFilterChange('actorId', event.target.value)
                                }
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                aria-invalid={isActorIdInvalid || undefined}
                                className={uuidInputClass(isActorIdInvalid)}
                            />
                            {isActorIdInvalid && (
                                <p
                                    role="alert"
                                    className="text-[11px] text-red-600 dark:text-red-400"
                                >
                                    Informe um código UUID completo.
                                </p>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label htmlFor="audit-subject-id" className={FIELD_LABEL_CLASS}>
                                Código do paciente ou titular (LGPD)
                            </label>
                            <input
                                id="audit-subject-id"
                                type="text"
                                value={filters.subjectId}
                                onChange={(event) =>
                                    onFilterChange('subjectId', event.target.value)
                                }
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                aria-invalid={isSubjectIdInvalid || undefined}
                                className={uuidInputClass(isSubjectIdInvalid)}
                            />
                            {isSubjectIdInvalid && (
                                <p
                                    role="alert"
                                    className="text-[11px] text-red-600 dark:text-red-400"
                                >
                                    Informe um código UUID completo.
                                </p>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label htmlFor="audit-entity-id" className={FIELD_LABEL_CLASS}>
                                Código do registro afetado
                            </label>
                            <input
                                id="audit-entity-id"
                                type="text"
                                value={filters.entityId}
                                onChange={(event) =>
                                    onFilterChange('entityId', event.target.value)
                                }
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                aria-invalid={isEntityIdInvalid || undefined}
                                className={uuidInputClass(isEntityIdInvalid)}
                            />
                            {isEntityIdInvalid && (
                                <p
                                    role="alert"
                                    className="text-[11px] text-red-600 dark:text-red-400"
                                >
                                    Informe um código UUID completo.
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
