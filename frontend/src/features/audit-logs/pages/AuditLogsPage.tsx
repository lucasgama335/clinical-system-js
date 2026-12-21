import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { formatDateTime } from '@/shared/utils/date';
import { ChevronDown, Eye, Loader2, RefreshCw, ScrollText, ShieldAlert } from 'lucide-react';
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
        <div className="space-y-6">
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Auditoria
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Trilha imutável de ações críticas, alterações de acesso e eventos de
                        conformidade LGPD (sem dados pessoais sensíveis em texto claro).
                    </p>
                </div>

                <Button
                    variant="secondary"
                    size="sm"
                    loading={isFetching && !loadingList && !isFetchingNextPage}
                    onClick={() => void refetch()}
                    leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                    className="self-start sm:self-auto"
                >
                    Atualizar
                </Button>
            </section>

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
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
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
                    {/* Tabela Desktop */}
                    <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Data / Hora
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Evento
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Status
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Entidade
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Ator / IP
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Detalhes
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {logs.map((log) => (
                                    <tr
                                        key={log.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                            {formatDateTime(log.createdAt, { withSeconds: true })}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <p className="font-medium text-slate-900 dark:text-white">
                                                {getAuditActionLabel(log.action)}
                                            </p>
                                            <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                                {log.action}
                                            </code>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <AuditStatusText status={log.status} />
                                        </td>
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                                                {getAuditEntityLabel(log.entityType)}
                                            </p>
                                            <p
                                                title={log.entityId ?? undefined}
                                                className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
                                            >
                                                {shortenUuid(log.entityId)}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <p
                                                title={log.actorId ?? 'Sistema'}
                                                className="font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums"
                                            >
                                                {log.actorId ? shortenUuid(log.actorId) : 'Sistema'}
                                            </p>
                                            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                                {log.ipAddress || '—'}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-right">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedLog(log)}
                                                aria-label={`Ver detalhes do evento ${log.action}`}
                                                className="inline-flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                            >
                                                <Eye className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Cards Mobile */}
                    <div className="space-y-3 md:hidden">
                        {logs.map((log) => (
                            <article
                                key={log.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                            {getAuditActionLabel(log.action)}
                                        </h2>
                                        <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                                            {log.action}
                                        </code>
                                    </div>
                                    <AuditStatusText status={log.status} />
                                </div>

                                <dl className="grid grid-cols-2 gap-2 text-xs">
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">
                                            Entidade
                                        </dt>
                                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                                            {getAuditEntityLabel(log.entityType)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">
                                            Data / Hora
                                        </dt>
                                        <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                            {formatDateTime(log.createdAt, { withSeconds: true })}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">Ator</dt>
                                        <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                            {log.actorId ? shortenUuid(log.actorId) : 'Sistema'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">IP</dt>
                                        <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                            {log.ipAddress || '—'}
                                        </dd>
                                    </div>
                                </dl>

                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => setSelectedLog(log)}
                                        leftIcon={
                                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                    >
                                        Ver detalhes
                                    </Button>
                                </div>
                            </article>
                        ))}
                    </div>

                    {/* Paginação por Cursor */}
                    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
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
