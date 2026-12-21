import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Building2,
    CheckCircle2,
    ChevronDown,
    Clock,
    Eye,
    Loader2,
    RefreshCw,
    ScrollText,
    ShieldAlert,
    User,
    Wifi,
    XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAuditLogsInfinite } from '../api/auditLogsQueries';
import { AuditLogDetailModal } from '../components/AuditLogDetailModal';
import { AuditLogsFilters } from '../components/AuditLogsFilters';
import { AuditStatusText } from '../components/AuditStatusText';
import type { ApiAuditLog } from '../types';
import {
    buildAuditLogsQueryParams,
    hasActiveAuditFilters,
    INITIAL_AUDIT_FILTERS,
    type AuditLogsFilterState,
} from '../utils/auditFilters';
import { getAuditActionLabel, getAuditEntityLabel, shortenUuid } from '../utils/auditLabels';

const PAGE_LIMIT = 20;

export function AuditLogsPage() {
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can(PERMISSIONS.AUDIT_LOGS_SHOW);
    const canViewUsers =
        can(PERMISSIONS.USERS_SHOW) &&
        (can(PERMISSIONS.USERS_UPDATE) || can(PERMISSIONS.USER_ACCESS_SHOW));

    const [filters, setFilters] = useState<AuditLogsFilterState>(INITIAL_AUDIT_FILTERS);
    const debouncedAction = useDebounce(filters.action.trim(), 300);
    const [selectedLog, setSelectedLog] = useState<ApiAuditLog | null>(null);

    const queryParams = useMemo(
        () => buildAuditLogsQueryParams(filters, debouncedAction, PAGE_LIMIT),
        [filters, debouncedAction],
    );

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isFetchingNextPage,
        hasNextPage,
        fetchNextPage,
        isError,
        error,
        refetch,
    } = useAuditLogsInfinite(queryParams, !loadingMyPermissions && canView);

    const logs = useMemo(() => {
        const seenIds = new Set<string>();
        const merged: ApiAuditLog[] = [];
        for (const pageData of data?.pages ?? []) {
            for (const entry of pageData.logs) {
                if (!seenIds.has(entry.id)) {
                    seenIds.add(entry.id);
                    merged.push(entry);
                }
            }
        }
        return merged;
    }, [data?.pages]);

    const hasAnyFilter = hasActiveAuditFilters(filters, debouncedAction);

    const handleFilterChange = <K extends keyof AuditLogsFilterState>(
        key: K,
        value: AuditLogsFilterState[K],
    ) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
    };

    const handleClearFilters = () => {
        setFilters(INITIAL_AUDIT_FILTERS);
    };

    if (loadingMyPermissions) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Verificando permissões de acesso...</span>
            </div>
        );
    }

    if (!canView) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui a permissão audit-logs:show necessária para consultar a trilha de auditoria."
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

    return (
        <div className="space-y-5">
            <header className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-linear-to-r from-brand-50/90 via-sky-50/50 to-transparent dark:from-brand-500/10 dark:via-sky-500/5"
                />
                <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                        <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm dark:bg-brand-500"
                            aria-hidden="true"
                        >
                            <ScrollText className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                                Auditoria
                            </h1>
                            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                                Trilha imutável de ações críticas, alterações de acesso e eventos de
                                conformidade LGPD (sem dados pessoais sensíveis em texto claro).
                            </p>
                        </div>
                    </div>

                    <Button
                        variant="secondary"
                        size="sm"
                        loading={isFetching && !loadingList && !isFetchingNextPage}
                        onClick={() => void refetch()}
                        leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        className="shrink-0 self-start rounded-xl sm:self-auto"
                    >
                        Atualizar
                    </Button>
                </div>
            </header>

            <AuditLogsFilters
                filters={filters}
                onFilterChange={handleFilterChange}
                onClear={handleClearFilters}
                hasAnyFilter={hasAnyFilter}
                loadedCount={logs.length}
                hasNextPage={Boolean(hasNextPage)}
                isInitialLoading={loadingList}
                isRefreshing={isFetching && !loadingList && !isFetchingNextPage}
            />

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200/80 bg-white py-16 text-sm text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando trilha de auditoria...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os registros de auditoria"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : logs.length === 0 ? (
                <EmptyState
                    icon={<ScrollText className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasAnyFilter
                            ? 'Nenhum registro encontrado com os filtros atuais'
                            : 'Nenhum evento de auditoria registrado'
                    }
                    description={
                        hasAnyFilter
                            ? 'Ajuste ou limpe os filtros para visualizar outros eventos da trilha.'
                            : 'Ações críticas realizadas no sistema aparecerão automaticamente aqui.'
                    }
                    action={
                        hasAnyFilter ? (
                            <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                                Limpar filtros
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="space-y-3">
                        {logs.map((log) => {
                            const isSuccess = log.status === 'success';
                            const occurredAt = formatDateTime(log.createdAt, {
                                withSeconds: true,
                            });
                            return (
                                <article
                                    key={log.id}
                                    className={cn(
                                        'rounded-3xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors sm:p-5 dark:bg-slate-900',
                                        isSuccess
                                            ? 'border-slate-200/80 hover:border-slate-300/90 dark:border-slate-800 dark:hover:border-slate-700'
                                            : 'border-red-200/80 hover:border-red-300 dark:border-red-900/60 dark:hover:border-red-800',
                                    )}
                                >
                                    <div className="flex items-start gap-3.5">
                                        <span
                                            className={cn(
                                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                                                isSuccess
                                                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                    : 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300',
                                            )}
                                            aria-hidden="true"
                                        >
                                            {isSuccess ? (
                                                <CheckCircle2 className="h-5 w-5" />
                                            ) : (
                                                <XCircle className="h-5 w-5" />
                                            )}
                                        </span>

                                        <div className="min-w-0 flex-1 space-y-3">
                                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white sm:text-[15px]">
                                                            {getAuditActionLabel(log.action)}
                                                        </h2>
                                                        <AuditStatusText
                                                            status={log.status}
                                                            variant="badge"
                                                        />
                                                    </div>
                                                    <code className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 break-all dark:bg-slate-800 dark:text-slate-300">
                                                        {log.action}
                                                    </code>
                                                </div>

                                                <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:justify-end">
                                                    <time
                                                        dateTime={log.createdAt}
                                                        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums text-slate-500 whitespace-nowrap dark:text-slate-400"
                                                    >
                                                        <Clock
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        {occurredAt}
                                                    </time>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedLog(log)}
                                                        aria-label={`Ver detalhes do evento ${log.action}`}
                                                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Eye
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Detalhes</span>
                                                    </button>
                                                </div>
                                            </div>

                                            <dl className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/60 px-3.5 py-3 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/30">
                                                <div className="flex min-w-0 items-start gap-2">
                                                    <Building2
                                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                                                        aria-hidden="true"
                                                    />
                                                    <div className="min-w-0">
                                                        <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                                            Entidade
                                                        </dt>
                                                        <dd
                                                            className="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200"
                                                            title={log.entityId ?? undefined}
                                                        >
                                                            {getAuditEntityLabel(log.entityType)}
                                                        </dd>
                                                        <dd className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                                            {shortenUuid(log.entityId)}
                                                        </dd>
                                                    </div>
                                                </div>

                                                <div className="flex min-w-0 items-start gap-2">
                                                    <User
                                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                                                        aria-hidden="true"
                                                    />
                                                    <div className="min-w-0">
                                                        <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                                            Ator
                                                        </dt>
                                                        <dd
                                                            className="mt-0.5 truncate font-mono text-[11px] text-slate-700 dark:text-slate-300"
                                                            title={log.actorId ?? 'Sistema'}
                                                        >
                                                            {log.actorId
                                                                ? shortenUuid(log.actorId)
                                                                : 'Sistema'}
                                                        </dd>
                                                    </div>
                                                </div>

                                                <div className="flex min-w-0 items-start gap-2">
                                                    <Wifi
                                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                                                        aria-hidden="true"
                                                    />
                                                    <div className="min-w-0">
                                                        <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                                            Endereço IP
                                                        </dt>
                                                        <dd className="mt-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                                            {log.ipAddress || '—'}
                                                        </dd>
                                                    </div>
                                                </div>
                                            </dl>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {/* Paginação por Cursor */}
                    <div className="flex flex-col items-center justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row dark:border-slate-800 dark:bg-slate-900">
                        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {hasNextPage
                                ? `Exibindo ${logs.length} registros. Há mais eventos anteriores disponíveis.`
                                : `Exibindo todos os ${logs.length} ${logs.length === 1 ? 'registro encontrado' : 'registros encontrados'}.`}
                        </p>

                        {hasNextPage && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isFetchingNextPage}
                                onClick={() => void fetchNextPage()}
                                rightIcon={<ChevronDown className="h-4 w-4" aria-hidden="true" />}
                            >
                                Carregar mais eventos
                            </Button>
                        )}
                    </div>
                </>
            )}

            <AuditLogDetailModal
                log={selectedLog}
                canViewUsers={canViewUsers}
                onClose={() => setSelectedLog(null)}
            />
        </div>
    );
}
