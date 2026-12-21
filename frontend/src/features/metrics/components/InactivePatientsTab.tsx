import { buildRoute } from '@/app/router/routeMeta';
import { useAppointmentProfessionals } from '@/features/appointments/api/appointmentsApi';
import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDate, formatDateTime } from '@/shared/utils/date';
import {
    AlertCircle,
    CalendarDays,
    Check,
    ChevronLeft,
    ChevronRight,
    Clock,
    Copy,
    Download,
    ExternalLink,
    MessageCircle,
    RefreshCw,
    RotateCcw,
    ShieldAlert,
    SlidersHorizontal,
    UserX,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
    downloadInactivePatientsCsv,
    useInactivePatientsList,
    useInactivePatientsSummary,
} from '../api/metricsApi';
import type {
    InactivePatientItem,
    InactivePatientsActivityScope,
    InactivePatientsCoverageType,
    InactivePatientsListParams,
    InactivePatientsPreset,
    InactivePatientsQueryParams,
    InactivePatientsSortBy,
} from '../types';
import {
    buildWhatsAppUrl,
    formatActivityTypeLabel,
    formatCoverageTypeLabel,
    formatDaysInactive,
    formatInteger,
    formatPhoneDisplay,
} from '../utils/metricsFormatters';
import { INACTIVE_PRESET_OPTIONS, getClinicTodayIsoDate } from '../utils/metricsPeriodPresets';

const PAGE_LIMIT = 10;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const SORT_LABELS: Record<InactivePatientsSortBy, string> = {
    lastActivityAsc: 'Mais tempo sem atividade',
    lastActivityDesc: 'Atividade mais recente',
    nameAsc: 'Nome (A–Z)',
};

function parsePreset(raw: string | null): InactivePatientsPreset {
    if (raw === '6m' || raw === '1y' || raw === 'custom') return raw;
    return '3m';
}

function parseInactiveDays(raw: string | null): number | undefined {
    if (!raw) return undefined;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) return undefined;
    return parsed;
}

function parseInactiveSince(raw: string | null): string | undefined {
    if (!raw || !DATE_REGEX.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) {
        return undefined;
    }
    return raw;
}

function parseExcludeFuture(raw: string | null): boolean {
    return raw !== 'false';
}

function parseActivityScope(raw: string | null): InactivePatientsActivityScope {
    if (raw === 'previously_attended' || raw === 'never_attended') return raw;
    return 'all';
}

function parseCoverageType(raw: string | null): InactivePatientsCoverageType {
    if (raw === 'particular' || raw === 'convenio') return raw;
    return 'all';
}

function parseOptionalUuid(raw: string | null): string {
    if (!raw || !UUID_REGEX.test(raw)) return '';
    return raw;
}

function parseSortBy(raw: string | null): InactivePatientsSortBy {
    if (raw === 'lastActivityDesc' || raw === 'nameAsc') return raw;
    return 'lastActivityAsc';
}

function parsePage(raw: string | null): number {
    if (!raw) return 1;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1) return 1;
    return parsed;
}

function validateDaysDraft(value: string): string | null {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
        return 'Informe um número inteiro entre 1 e 3650 dias.';
    }
    return null;
}

function validateSinceDraft(value: string, todayIso: string): string | null {
    if (!value) return null;
    if (!DATE_REGEX.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
        return 'Informe uma data válida.';
    }
    if (value > todayIso) return 'A data de corte não pode ser futura.';
    return null;
}

export interface InactivePatientsTabProps {
    canViewList: boolean;
    canExport: boolean;
}

function InactiveListSkeleton() {
    return (
        <div
            className="space-y-3 p-4 sm:p-5"
            aria-busy="true"
            aria-label="Carregando pacientes inativos"
        >
            {Array.from({ length: 6 }).map((_, index) => (
                <div
                    key={index}
                    className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60"
                />
            ))}
        </div>
    );
}

interface InactiveFilterChip {
    key: string;
    label: string;
    onRemove: () => void;
}

export function InactivePatientsTab({ canViewList, canExport }: InactivePatientsTabProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [searchParams, setSearchParams] = useSearchParams();
    const [refreshRequest, setRefreshRequest] = useState<{
        signature: string;
        nonce: number;
    } | null>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const { isCopied, copy } = useCopyToClipboard(2000);

    const todayIso = getClinicTodayIsoDate();

    const preset = parsePreset(searchParams.get('inactivePreset'));
    const urlInactiveDays = parseInactiveDays(searchParams.get('inactiveDays'));
    const urlInactiveSince = parseInactiveSince(searchParams.get('inactiveSince'));
    const excludeFuture = parseExcludeFuture(searchParams.get('hideFuture'));
    const activityScope = parseActivityScope(searchParams.get('activityScope'));
    const coverageType = parseCoverageType(searchParams.get('coverageType'));
    const lastDepartmentId = parseOptionalUuid(searchParams.get('lastDepartmentId'));
    const lastProfessionalId = parseOptionalUuid(searchParams.get('lastProfessionalId'));
    const urlSearch = (searchParams.get('inactiveSearch') ?? '').trim().slice(0, 120);
    const sortBy = parseSortBy(searchParams.get('inactiveSortBy'));
    const page = parsePage(searchParams.get('inactivePage'));

    const updateInactiveParams = useCallback(
        (mutate: (params: URLSearchParams) => void, options?: { replace?: boolean }) => {
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                mutate(next);
                return next;
            }, options);
        },
        [setSearchParams],
    );

    const [daysDraft, setDaysDraft] = useState(
        preset === 'custom'
            ? urlInactiveSince
                ? ''
                : String(urlInactiveDays ?? 90)
            : '',
    );
    const [sinceDraft, setSinceDraft] = useState(urlInactiveSince ?? '');
    const [searchInput, setSearchInput] = useState(urlSearch);
    const debouncedSearch = useDebounce(searchInput, 350);

    useEffect(() => {
        if (searchInput !== debouncedSearch) return;
        const normalized = debouncedSearch.trim();
        if (normalized === urlSearch) return;
        updateInactiveParams((next) => {
            if (normalized) next.set('inactiveSearch', normalized);
            else next.delete('inactiveSearch');
            next.delete('inactivePage');
        });
    }, [debouncedSearch, searchInput, urlSearch, updateInactiveParams]);

    const daysError = validateDaysDraft(daysDraft);
    const sinceError = validateSinceDraft(sinceDraft, todayIso);

    const baseParams = useMemo<InactivePatientsQueryParams>(() => {
        const customParam =
            preset === 'custom'
                ? urlInactiveSince
                    ? { inactiveSince: urlInactiveSince }
                    : { inactiveDays: urlInactiveDays ?? 90 }
                : {};
        return {
            preset,
            ...customParam,
            excludeWithFutureAppointment: excludeFuture,
            activityScope: canViewList ? activityScope : 'all',
            ...(canViewList && lastDepartmentId ? { lastDepartmentId } : {}),
            ...(canViewList && lastProfessionalId ? { lastProfessionalId } : {}),
            coverageType: canViewList ? coverageType : 'all',
            ...(canViewList && urlSearch ? { search: urlSearch } : {}),
        };
    }, [
        preset,
        urlInactiveSince,
        urlInactiveDays,
        excludeFuture,
        canViewList,
        activityScope,
        lastDepartmentId,
        lastProfessionalId,
        coverageType,
        urlSearch,
    ]);

    const listParams = useMemo<InactivePatientsListParams>(
        () => ({
            ...baseParams,
            sortBy,
            limit: PAGE_LIMIT,
            page,
        }),
        [baseParams, sortBy, page],
    );

    const refreshSignature = JSON.stringify({
        baseParams,
        sortBy,
        page,
        canViewList,
    });
    const refreshToken =
        refreshRequest && refreshRequest.signature === refreshSignature
            ? refreshRequest.nonce
            : 0;

    const summaryQuery = useInactivePatientsSummary(baseParams, true, refreshToken);
    const listQuery = useInactivePatientsList(listParams, canViewList, refreshToken);

    const { data: departments = [] } = useDepartmentOptions('', canViewList);
    const { data: professionals = [] } = useAppointmentProfessionals(canViewList);

    const summaryData = summaryQuery.data;
    const listData = listQuery.data;
    const isFetching = summaryQuery.isFetching || (canViewList && listQuery.isFetching);

    const handleRefresh = () => {
        setRefreshRequest((prev) => ({
            signature: refreshSignature,
            nonce: prev && prev.signature === refreshSignature ? prev.nonce + 1 : 1,
        }));
    };

    const handlePresetSelect = (nextPreset: InactivePatientsPreset) => {
        if (nextPreset === 'custom') {
            if (preset !== 'custom') {
                setDaysDraft('90');
                setSinceDraft('');
            }
        } else {
            setDaysDraft('');
            setSinceDraft('');
        }
        updateInactiveParams((next) => {
            if (nextPreset === '3m') next.delete('inactivePreset');
            else next.set('inactivePreset', nextPreset);
            if (nextPreset === 'custom') {
                if (!next.get('inactiveDays') && !next.get('inactiveSince')) {
                    next.set('inactiveDays', '90');
                }
            } else {
                next.delete('inactiveDays');
                next.delete('inactiveSince');
            }
            next.delete('inactivePage');
        });
    };

    const handleDaysChange = (value: string) => {
        setDaysDraft(value);
        if (validateDaysDraft(value) !== null) return;
        if (value.trim() === '') return;
        const parsed = Number(value);
        setSinceDraft('');
        updateInactiveParams((next) => {
            next.set('inactivePreset', 'custom');
            next.set('inactiveDays', String(parsed));
            next.delete('inactiveSince');
            next.delete('inactivePage');
        });
    };

    const handleSinceChange = (value: string) => {
        setSinceDraft(value);
        if (!value) return;
        if (validateSinceDraft(value, todayIso) !== null) return;
        setDaysDraft('');
        updateInactiveParams((next) => {
            next.set('inactivePreset', 'custom');
            next.set('inactiveSince', value);
            next.delete('inactiveDays');
            next.delete('inactivePage');
        });
    };

    const handleExcludeFutureChange = (checked: boolean) => {
        updateInactiveParams((next) => {
            if (checked) next.delete('hideFuture');
            else next.set('hideFuture', 'false');
            next.delete('inactivePage');
        });
    };

    const handleActivityScopeChange = (value: InactivePatientsActivityScope) => {
        updateInactiveParams((next) => {
            if (value === 'all') next.delete('activityScope');
            else next.set('activityScope', value);
            next.delete('inactivePage');
        });
    };

    const handleCoverageTypeChange = (value: InactivePatientsCoverageType) => {
        updateInactiveParams((next) => {
            if (value === 'all') next.delete('coverageType');
            else next.set('coverageType', value);
            next.delete('inactivePage');
        });
    };

    const handleLastDepartmentChange = (value: string) => {
        updateInactiveParams((next) => {
            if (value) next.set('lastDepartmentId', value);
            else next.delete('lastDepartmentId');
            next.delete('inactivePage');
        });
    };

    const handleLastProfessionalChange = (value: string) => {
        updateInactiveParams((next) => {
            if (value) next.set('lastProfessionalId', value);
            else next.delete('lastProfessionalId');
            next.delete('inactivePage');
        });
    };

    const handleSortByChange = (value: InactivePatientsSortBy) => {
        updateInactiveParams((next) => {
            if (value === 'lastActivityAsc') next.delete('inactiveSortBy');
            else next.set('inactiveSortBy', value);
            next.delete('inactivePage');
        });
    };

    const handlePageChange = (nextPage: number) => {
        updateInactiveParams((next) => {
            if (nextPage <= 1) next.delete('inactivePage');
            else next.set('inactivePage', String(nextPage));
        });
    };

    const handleClearFilters = () => {
        setSearchInput('');
        setDaysDraft('90');
        setSinceDraft('');
        updateInactiveParams((next) => {
            for (const key of [
                'inactivePreset',
                'inactiveDays',
                'inactiveSince',
                'hideFuture',
                'activityScope',
                'lastDepartmentId',
                'lastProfessionalId',
                'coverageType',
                'inactiveSearch',
                'inactiveSortBy',
                'inactivePage',
            ]) {
                next.delete(key);
            }
        });
    };

    const handleExport = async () => {
        if (isExporting) return;
        setIsExporting(true);
        try {
            const filename = await downloadInactivePatientsCsv({ ...baseParams, sortBy });
            addToast({
                variant: 'success',
                title: 'Exportação concluída',
                description: `O arquivo ${filename} foi gerado com os pacientes inativos filtrados.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Erro ao exportar CSV',
                description: getApiErrorMessage(
                    error,
                    'Não foi possível gerar o arquivo CSV. Tente novamente.',
                ),
            });
        } finally {
            setIsExporting(false);
        }
    };

    const handleCopyPhone = async (item: InactivePatientItem) => {
        if (!item.phone) return;
        const ok = await copy(item.phone, item.patientId);
        addToast({
            variant: ok ? 'success' : 'error',
            title: ok ? 'Telefone copiado' : 'Não foi possível copiar',
            description: ok
                ? formatPhoneDisplay(item.phone)
                : 'Selecione o telefone manualmente para copiar.',
        });
    };

    const hasActiveFilters =
        preset !== '3m' ||
        !excludeFuture ||
        activityScope !== 'all' ||
        coverageType !== 'all' ||
        Boolean(lastDepartmentId) ||
        Boolean(lastProfessionalId) ||
        Boolean(urlSearch) ||
        sortBy !== 'lastActivityAsc';

    const departmentMissing =
        Boolean(lastDepartmentId) &&
        !departments.some((department) => department.id === lastDepartmentId);
    const professionalMissing =
        Boolean(lastProfessionalId) &&
        !professionals.some((professional) => professional.id === lastProfessionalId);

    const filterChips: InactiveFilterChip[] = [];
    if (activityScope !== 'all') {
        filterChips.push({
            key: 'activityScope',
            label:
                activityScope === 'previously_attended'
                    ? 'Já atendidos anteriormente'
                    : 'Nunca atendidos',
            onRemove: () => handleActivityScopeChange('all'),
        });
    }
    if (coverageType !== 'all') {
        filterChips.push({
            key: 'coverageType',
            label: `Cobertura: ${formatCoverageTypeLabel(coverageType)}`,
            onRemove: () => handleCoverageTypeChange('all'),
        });
    }
    if (lastDepartmentId) {
        const departmentName = departments.find((item) => item.id === lastDepartmentId)?.name;
        filterChips.push({
            key: 'lastDepartmentId',
            label: `Último departamento: ${departmentName ?? 'Selecionado'}`,
            onRemove: () => handleLastDepartmentChange(''),
        });
    }
    if (lastProfessionalId) {
        const professionalName = professionals.find((item) => item.id === lastProfessionalId)?.name;
        filterChips.push({
            key: 'lastProfessionalId',
            label: `Último profissional: ${professionalName ?? 'Selecionado'}`,
            onRemove: () => handleLastProfessionalChange(''),
        });
    }
    if (sortBy !== 'lastActivityAsc') {
        filterChips.push({
            key: 'sortBy',
            label: `Ordenação: ${SORT_LABELS[sortBy]}`,
            onRemove: () => handleSortByChange('lastActivityAsc'),
        });
    }

    const summaryCount = (count: number | undefined) =>
        summaryQuery.isLoading ? '…' : count !== undefined ? formatInteger(count) : '—';

    return (
        <div className="space-y-4">
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                            Pacientes inativos
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Escolha o tempo sem atividade para acompanhar quem precisa de
                            reativação.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {canExport && canViewList && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="min-h-9 px-3 text-xs"
                                onClick={() => void handleExport()}
                                loading={isExporting}
                                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                            >
                                {isExporting ? 'Exportando...' : 'Exportar CSV'}
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-9 px-2.5 text-xs"
                            onClick={handleRefresh}
                            disabled={isFetching}
                            aria-label="Atualizar pacientes inativos"
                            title="Atualizar pacientes inativos"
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
                </header>

                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-800">
                    {INACTIVE_PRESET_OPTIONS.map((option) => {
                        const active = preset === option.id;
                        const count =
                            option.id === '3m'
                                ? summaryData?.count3m
                                : option.id === '6m'
                                  ? summaryData?.count6m
                                  : option.id === '1y'
                                    ? summaryData?.count1y
                                    : preset === 'custom'
                                      ? summaryData?.totalMatching
                                      : undefined;
                        return (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => handlePresetSelect(option.id)}
                                className={cn(
                                    'flex cursor-pointer flex-col items-start gap-2 bg-white p-4 text-left transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/40',
                                    active &&
                                        'bg-brand-50/70 hover:bg-brand-50/70 dark:bg-brand-500/10 dark:hover:bg-brand-500/10',
                                )}
                            >
                                <span className="flex w-full items-center justify-between gap-2">
                                    <span
                                        className={cn(
                                            'text-xs font-semibold',
                                            active
                                                ? 'text-brand-800 dark:text-brand-200'
                                                : 'text-slate-600 dark:text-slate-300',
                                        )}
                                    >
                                        {option.title}
                                    </span>
                                    {option.id === 'custom' ? (
                                        <CalendarDays
                                            className="h-4 w-4 text-slate-400"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Clock
                                            className="h-4 w-4 text-slate-400"
                                            aria-hidden="true"
                                        />
                                    )}
                                </span>
                                <span
                                    className={cn(
                                        'block font-display text-2xl font-bold leading-none tabular-nums',
                                        active
                                            ? 'text-brand-800 dark:text-brand-100'
                                            : 'text-slate-950 dark:text-white',
                                    )}
                                >
                                    {option.id === 'custom' && !active
                                        ? '—'
                                        : summaryCount(count)}
                                </span>
                                <span className="block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                    {option.description}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {preset === 'custom' && (
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/30">
                        <Input
                            label="Dias sem atividade"
                            type="number"
                            min={1}
                            max={3650}
                            value={daysDraft}
                            error={daysError ?? undefined}
                            helperText="Informe a quantidade de dias (1 a 3650)."
                            onChange={(event) => handleDaysChange(event.target.value)}
                        />
                        <Input
                            label="Ou data de corte (última atividade até)"
                            type="date"
                            value={sinceDraft}
                            max={todayIso}
                            error={sinceError ?? undefined}
                            helperText="Considera pacientes sem atividade desde a data escolhida."
                            onChange={(event) => handleSinceChange(event.target.value)}
                        />
                    </div>
                )}

                <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/70">
                    <div className="flex items-start gap-3">
                        <Switch
                            id="inactive-hide-future"
                            checked={excludeFuture}
                            onChange={handleExcludeFutureChange}
                            ariaLabel="Ocultar pacientes com consulta futura agendada"
                        />
                        <div>
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                Ocultar pacientes com consulta futura agendada
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Evita listar quem já possui retorno agendado, remarcado ou
                                confirmado.
                            </p>
                        </div>
                    </div>
                    {summaryData && (
                        <p className="text-[11px] text-slate-500 tabular-nums sm:text-right dark:text-slate-400">
                            Data de corte:{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                {formatDateTime(summaryData.cutoffDate)}
                            </span>
                        </p>
                    )}
                </div>

                {summaryQuery.isError && !summaryData && (
                    <p
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300"
                    >
                        Não foi possível carregar os contadores de pacientes inativos:{' '}
                        {getApiErrorMessage(summaryQuery.error)}
                    </p>
                )}
            </section>

            {!canViewList ? (
                <section className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-5 text-center sm:px-5 dark:border-slate-800 dark:bg-slate-950/30">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="mt-3 font-display text-sm font-bold text-slate-900 dark:text-white">
                        Listagem nominal restrita
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
                        Os contadores agregados permanecem disponíveis. A listagem com dados de
                        contato para campanhas de reativação exige a permissão{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                            metrics:patients-inactive
                        </span>
                        .
                    </p>
                </section>
            ) : (
                <>
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <header className="space-y-3 border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
                            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                <div>
                                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                        Listagem
                                    </h2>
                                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                        {listData
                                            ? `${formatInteger(listData.pagination.total)} ${
                                                  listData.pagination.total === 1
                                                      ? 'paciente encontrado'
                                                      : 'pacientes encontrados'
                                              }${listData.meta.generatedAt ? ` · Atualizado em ${formatDateTime(listData.meta.generatedAt)}` : ''}`
                                            : 'Carregando pacientes...'}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <SearchInput
                                        surface="subtle"
                                        value={searchInput}
                                        onChange={(event) => setSearchInput(event.target.value)}
                                        placeholder="Buscar nome, telefone ou CPF..."
                                        aria-label="Buscar pacientes inativos por nome, telefone ou CPF"
                                        maxLength={120}
                                        loading={searchInput !== debouncedSearch}
                                        containerClassName="w-full sm:w-80"
                                        className="min-h-9 text-xs sm:text-sm"
                                    />
                                    <Button
                                        type="button"
                                        variant={filterChips.length > 0 ? 'secondary' : 'ghost'}
                                        size="sm"
                                        className="min-h-9 px-2.5 text-xs"
                                        onClick={() => setFiltersOpen(true)}
                                        leftIcon={
                                            <SlidersHorizontal
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        }
                                    >
                                        Filtros
                                        {filterChips.length > 0 ? ` (${filterChips.length})` : ''}
                                    </Button>
                                    {hasActiveFilters && (
                                        <button
                                            type="button"
                                            onClick={handleClearFilters}
                                            className="inline-flex min-h-9 cursor-pointer items-center rounded-lg px-2 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                        >
                                            Limpar filtros
                                        </button>
                                    )}
                                </div>
                            </div>

                            {filterChips.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {filterChips.map((chip) => (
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
                                </div>
                            )}
                        </header>

                        {listQuery.isError && !listData ? (
                            <div
                                role="alert"
                                className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center"
                            >
                                <AlertCircle
                                    className="h-6 w-6 text-red-600 dark:text-red-400"
                                    aria-hidden="true"
                                />
                                <div>
                                    <p className="font-medium text-red-800 dark:text-red-200">
                                        Não foi possível carregar os pacientes inativos.
                                    </p>
                                    <p className="mt-1 text-sm text-red-700 dark:text-red-300">
                                        {getApiErrorMessage(listQuery.error)}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void listQuery.refetch()}
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : listQuery.isLoading ? (
                            <InactiveListSkeleton />
                        ) : !listData || listData.items.length === 0 ? (
                            <div className="p-4 sm:p-5">
                                <EmptyState
                                    icon={
                                        <UserX
                                            className="h-6 w-6 text-slate-500 dark:text-slate-400"
                                            aria-hidden="true"
                                        />
                                    }
                                    title="Nenhum paciente inativo encontrado"
                                    description="Ajuste o período de inatividade, os filtros ou a busca para ampliar os resultados."
                                />
                            </div>
                        ) : (
                            <>
                                {listQuery.isError && (
                                    <p
                                        role="alert"
                                        className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 sm:mx-5"
                                    >
                                        Não foi possível atualizar a listagem agora. Exibindo os
                                        últimos dados disponíveis.
                                    </p>
                                )}
                                <div className="overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 dark:border-slate-800">
                                                <th
                                                    scope="col"
                                                    className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                >
                                                    Paciente
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                >
                                                    Última atividade
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                >
                                                    Inatividade
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                >
                                                    Último vínculo
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                >
                                                    Contato e ações
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {listData.items.map((item) => {
                                                const whatsappUrl = buildWhatsAppUrl(
                                                    item.phone,
                                                    item.socialName || item.fullName,
                                                );
                                                const copied = isCopied(item.patientId);
                                                const hasVinculo =
                                                    Boolean(item.lastDepartmentName) ||
                                                    Boolean(item.lastProfessionalName);
                                                return (
                                                    <tr
                                                        key={item.patientId}
                                                        className="border-b border-slate-100 align-top transition-colors last:border-0 hover:bg-slate-50/60 dark:border-slate-800/60 dark:hover:bg-slate-800/30"
                                                    >
                                                        <td className="px-4 py-3">
                                                            <p className="font-medium text-slate-900 dark:text-white">
                                                                {item.fullName}
                                                            </p>
                                                            {item.socialName && (
                                                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                                    Nome social: {item.socialName}
                                                                </p>
                                                            )}
                                                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                                                {formatCoverageTypeLabel(
                                                                    item.coverageType,
                                                                )}
                                                                {item.coverageType === 'convenio' &&
                                                                item.insuranceName
                                                                    ? ` · ${item.insuranceName}`
                                                                    : ''}
                                                            </p>
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            <p className="whitespace-nowrap text-slate-800 tabular-nums dark:text-slate-200">
                                                                {item.lastActivityAt
                                                                    ? formatDateTime(
                                                                          item.lastActivityAt,
                                                                      )
                                                                    : `Cadastro em ${formatDate(
                                                                          item.createdAt,
                                                                      )}`}
                                                            </p>
                                                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                                {item.lastActivityAt
                                                                    ? formatActivityTypeLabel(
                                                                          item.lastActivityType,
                                                                      )
                                                                    : 'Sem atividade registrada'}
                                                            </p>
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            <p className="whitespace-nowrap font-semibold text-slate-900 tabular-nums dark:text-white">
                                                                {formatDaysInactive(
                                                                    item.daysInactive,
                                                                )}
                                                            </p>
                                                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                                {item.lastCompletedAppointmentAt
                                                                    ? `Último atendimento: ${formatDate(
                                                                          item.lastCompletedAppointmentAt,
                                                                      )}`
                                                                    : 'Sem atendimento concluído'}
                                                            </p>
                                                            {item.hasFutureAppointment && (
                                                                <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                                                    <span
                                                                        className="h-1.5 w-1.5 rounded-full bg-amber-500"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Consulta futura agendada
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            {hasVinculo ? (
                                                                <>
                                                                    <p className="text-xs text-slate-700 dark:text-slate-300">
                                                                        {item.lastDepartmentName ??
                                                                            'Sem departamento'}
                                                                    </p>
                                                                    {item.lastProfessionalName && (
                                                                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                                            {item.lastProfessionalName}
                                                                        </p>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                                                    Sem vínculo registrado
                                                                </p>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            <p className="whitespace-nowrap text-slate-800 tabular-nums dark:text-slate-200">
                                                                {formatPhoneDisplay(item.phone)}
                                                            </p>
                                                            {item.email && (
                                                                <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                                    {item.email}
                                                                </p>
                                                            )}
                                                            <div className="mt-1.5 flex flex-wrap items-center gap-0.5">
                                                                <Link
                                                                    to={buildRoute(
                                                                        'patientRecord',
                                                                        {
                                                                            patientId:
                                                                                item.patientId,
                                                                        },
                                                                    )}
                                                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                                                                    aria-label={`Abrir prontuário de ${item.fullName}`}
                                                                >
                                                                    <ExternalLink
                                                                        className="h-3.5 w-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Prontuário
                                                                </Link>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        void handleCopyPhone(item)
                                                                    }
                                                                    disabled={!item.phone}
                                                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                                                    aria-label={`Copiar telefone de ${item.fullName}`}
                                                                    title="Copiar telefone"
                                                                >
                                                                    {copied ? (
                                                                        <Check
                                                                            className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                                                            aria-hidden="true"
                                                                        />
                                                                    ) : (
                                                                        <Copy
                                                                            className="h-3.5 w-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                    )}
                                                                    {copied ? 'Copiado' : 'Copiar'}
                                                                </button>
                                                                {whatsappUrl && (
                                                                    <a
                                                                        href={whatsappUrl}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-emerald-700 transition-colors hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
                                                                        aria-label={`Abrir WhatsApp de ${item.fullName}`}
                                                                        title="Abrir conversa no WhatsApp"
                                                                    >
                                                                        <MessageCircle
                                                                            className="h-3.5 w-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                        WhatsApp
                                                                    </a>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}

                        {listData && listData.pagination.totalPages > 1 && (
                            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
                                <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                    Página {listData.pagination.page} de{' '}
                                    {listData.pagination.totalPages}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="min-h-8 px-2.5 text-xs"
                                        disabled={isFetching || listData.pagination.page <= 1}
                                        onClick={() =>
                                            handlePageChange(
                                                Math.max(1, listData.pagination.page - 1),
                                            )
                                        }
                                        leftIcon={
                                            <ChevronLeft
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        }
                                    >
                                        Anterior
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="min-h-8 px-2.5 text-xs"
                                        disabled={
                                            isFetching ||
                                            listData.pagination.page >=
                                                listData.pagination.totalPages
                                        }
                                        onClick={() =>
                                            handlePageChange(
                                                Math.min(
                                                    listData.pagination.totalPages,
                                                    listData.pagination.page + 1,
                                                ),
                                            )
                                        }
                                        rightIcon={
                                            <ChevronRight
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        }
                                    >
                                        Próxima
                                    </Button>
                                </div>
                            </div>
                        )}
                    </section>
                </>
            )}

            <Modal
                open={filtersOpen}
                onClose={() => setFiltersOpen(false)}
                title="Filtros da listagem"
                description="Combine os filtros para direcionar a campanha de reativação."
                size="lg"
            >
                <div className="space-y-5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Select
                            label="Abrangência de atividade"
                            value={activityScope}
                            onChange={(event) =>
                                handleActivityScopeChange(
                                    event.target.value as InactivePatientsActivityScope,
                                )
                            }
                        >
                            <option value="all">Todos os pacientes</option>
                            <option value="previously_attended">Já atendidos anteriormente</option>
                            <option value="never_attended">Nunca atendidos</option>
                        </Select>

                        <Select
                            label="Cobertura"
                            value={coverageType}
                            onChange={(event) =>
                                handleCoverageTypeChange(
                                    event.target.value as InactivePatientsCoverageType,
                                )
                            }
                        >
                            <option value="all">Todas</option>
                            <option value="particular">Particular</option>
                            <option value="convenio">Convênio</option>
                        </Select>

                        <Select
                            label="Último departamento"
                            value={lastDepartmentId}
                            onChange={(event) => handleLastDepartmentChange(event.target.value)}
                        >
                            <option value="">Todos os departamentos</option>
                            {departmentMissing && (
                                <option value={lastDepartmentId}>
                                    Departamento selecionado
                                </option>
                            )}
                            {departments.map((department) => (
                                <option key={department.id} value={department.id}>
                                    {department.name}
                                </option>
                            ))}
                        </Select>

                        <Select
                            label="Último profissional"
                            value={lastProfessionalId}
                            onChange={(event) => handleLastProfessionalChange(event.target.value)}
                        >
                            <option value="">Todos os profissionais</option>
                            {professionalMissing && (
                                <option value={lastProfessionalId}>
                                    Profissional selecionado
                                </option>
                            )}
                            {professionals.map((professional) => (
                                <option key={professional.id} value={professional.id}>
                                    {professional.name}
                                </option>
                            ))}
                        </Select>

                        <div className="sm:col-span-2">
                            <Select
                                label="Ordenação"
                                value={sortBy}
                                onChange={(event) =>
                                    handleSortByChange(
                                        event.target.value as InactivePatientsSortBy,
                                    )
                                }
                            >
                                <option value="lastActivityAsc">
                                    Mais tempo sem atividade
                                </option>
                                <option value="lastActivityDesc">
                                    Atividade mais recente
                                </option>
                                <option value="nameAsc">Nome (A–Z)</option>
                            </Select>
                        </div>
                    </div>

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                        <div>
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={handleClearFilters}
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
