import {
    useAuditLogsInfinite,
    type ApiAuditLog,
    type AuditLogStatus,
} from '@/hooks/useAuditLogsQueries';
import { useMyPermissions } from '@/hooks/useAuthQueries';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/useAppStore';
import {
    AUDIT_ENTITY_OPTIONS,
    getAuditActionLabel,
    getAuditEntityLabel,
    shortenUuid,
} from '@/utils/auditLabels';
import {
    Check,
    CheckCircle2,
    ChevronDown,
    Copy,
    ExternalLink,
    Eye,
    Filter,
    Loader2,
    RefreshCw,
    RotateCcw,
    ScrollText,
    Search,
    ShieldAlert,
    XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';

const PAGE_LIMIT = 20;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

function toLocalDayBoundaryIso(dateValue: string, boundary: 'start' | 'end'): string | undefined {
    if (!dateValue) return undefined;
    const suffix = boundary === 'start' ? 'T00:00:00.000' : 'T23:59:59.999';
    const parsed = new Date(`${dateValue}${suffix}`);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function AuditStatusText({ status }: { status: AuditLogStatus }) {
    if (status === 'success') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sucesso
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
            <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Falha
        </span>
    );
}

export function AuditLogsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can('audit-logs:show');
    const canViewUsers = can('users:show') && (can('users:update') || can('user-access:show'));

    const [actionInput, setActionInput] = useState('');
    const [debouncedAction, setDebouncedAction] = useState('');
    const [entityType, setEntityType] = useState('');
    const [statusFilter, setStatusFilter] = useState<'' | AuditLogStatus>('');

    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [startDateInput, setStartDateInput] = useState('');
    const [endDateInput, setEndDateInput] = useState('');
    const [actorIdInput, setActorIdInput] = useState('');
    const [subjectIdInput, setSubjectIdInput] = useState('');
    const [entityIdInput, setEntityIdInput] = useState('');

    const [selectedLog, setSelectedLog] = useState<ApiAuditLog | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedAction(actionInput.trim());
        }, 300);
        return () => window.clearTimeout(timer);
    }, [actionInput]);

    const trimmedActorId = actorIdInput.trim();
    const trimmedSubjectId = subjectIdInput.trim();
    const trimmedEntityId = entityIdInput.trim();

    const isActorIdInvalid = trimmedActorId.length > 0 && !UUID_REGEX.test(trimmedActorId);
    const isSubjectIdInvalid = trimmedSubjectId.length > 0 && !UUID_REGEX.test(trimmedSubjectId);
    const isEntityIdInvalid = trimmedEntityId.length > 0 && !UUID_REGEX.test(trimmedEntityId);

    const validActorId = !isActorIdInvalid && trimmedActorId ? trimmedActorId : undefined;
    const validSubjectId = !isSubjectIdInvalid && trimmedSubjectId ? trimmedSubjectId : undefined;
    const validEntityId = !isEntityIdInvalid && trimmedEntityId ? trimmedEntityId : undefined;

    const startDateIso = toLocalDayBoundaryIso(startDateInput, 'start');
    const endDateIso = toLocalDayBoundaryIso(endDateInput, 'end');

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
    } = useAuditLogsInfinite(
        {
            limit: PAGE_LIMIT,
            action: debouncedAction || undefined,
            entityType: entityType || undefined,
            status: statusFilter || undefined,
            actorId: validActorId,
            subjectId: validSubjectId,
            entityId: validEntityId,
            startDate: startDateIso,
            endDate: endDateIso,
        },
        !loadingMyPermissions && canView,
    );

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

    const activeAdvancedCount = [
        startDateInput,
        endDateInput,
        validActorId,
        validSubjectId,
        validEntityId,
    ].filter(Boolean).length;

    const hasAnyFilter = Boolean(
        debouncedAction ||
        entityType ||
        statusFilter ||
        startDateInput ||
        endDateInput ||
        trimmedActorId ||
        trimmedSubjectId ||
        trimmedEntityId,
    );

    const handleClearFilters = () => {
        setActionInput('');
        setDebouncedAction('');
        setEntityType('');
        setStatusFilter('');
        setStartDateInput('');
        setEndDateInput('');
        setActorIdInput('');
        setSubjectIdInput('');
        setEntityIdInput('');
    };

    const handleCopy = async (key: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedKey(key);
            window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
        } catch {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar',
                description: 'Selecione o valor manualmente para copiar.',
            });
        }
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
                    <Link to="/app">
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
            {/* Header */}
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

            {/* Primary Filters Toolbar */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <div className="relative flex-1">
                        <Search
                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={actionInput}
                            onChange={(e) => setActionInput(e.target.value)}
                            placeholder="Filtrar por ação (ex.: user.email_changed, access.denied)..."
                            aria-label="Filtrar logs por ação"
                            className="block w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:items-center">
                        <select
                            value={entityType}
                            onChange={(e) => setEntityType(e.target.value)}
                            aria-label="Filtrar por tipo de entidade"
                            className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                            <option value="">Todas as entidades</option>
                            {AUDIT_ENTITY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as '' | AuditLogStatus)}
                            aria-label="Filtrar por resultado"
                            className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                            <option value="">Todos os status</option>
                            <option value="success">Sucesso</option>
                            <option value="failure">Falha / Negado</option>
                        </select>

                        <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={() => setShowAdvancedFilters((prev) => !prev)}
                            aria-expanded={showAdvancedFilters}
                            leftIcon={<Filter className="h-4 w-4" aria-hidden="true" />}
                        >
                            {activeAdvancedCount > 0
                                ? `Filtros (${activeAdvancedCount})`
                                : 'Filtros'}
                        </Button>

                        {hasAnyFilter && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="md"
                                onClick={handleClearFilters}
                                leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                            >
                                Limpar
                            </Button>
                        )}
                    </div>
                </div>

                {/* Collapsible Advanced LGPD Filters */}
                {showAdvancedFilters && (
                    <div className="grid grid-cols-1 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-5">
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
                                value={startDateInput}
                                onChange={(e) => setStartDateInput(e.target.value)}
                                className="block w-full min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                                value={endDateInput}
                                onChange={(e) => setEndDateInput(e.target.value)}
                                className="block w-full min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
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
                                value={actorIdInput}
                                onChange={(e) => setActorIdInput(e.target.value)}
                                placeholder="xxxxxxxx-xxxx-..."
                                className={cn(
                                    'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                    isActorIdInvalid
                                        ? 'border-red-500 focus:border-red-600'
                                        : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                                )}
                            />
                            {isActorIdInvalid && (
                                <p className="text-[11px] text-red-600 dark:text-red-400">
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
                                value={subjectIdInput}
                                onChange={(e) => setSubjectIdInput(e.target.value)}
                                placeholder="xxxxxxxx-xxxx-..."
                                className={cn(
                                    'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                    isSubjectIdInvalid
                                        ? 'border-red-500 focus:border-red-600'
                                        : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                                )}
                            />
                            {isSubjectIdInvalid && (
                                <p className="text-[11px] text-red-600 dark:text-red-400">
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
                                value={entityIdInput}
                                onChange={(e) => setEntityIdInput(e.target.value)}
                                placeholder="xxxxxxxx-xxxx-..."
                                className={cn(
                                    'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                    isEntityIdInvalid
                                        ? 'border-red-500 focus:border-red-600'
                                        : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                                )}
                            />
                            {isEntityIdInvalid && (
                                <p className="text-[11px] text-red-600 dark:text-red-400">
                                    Informe um UUID completo válido.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {!loadingList && (
                    <div className="flex items-center justify-between pt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="flex items-center gap-2">
                            {isFetching && !isFetchingNextPage && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            )}
                            <span>
                                {logs.length} {logs.length === 1 ? 'registro' : 'registros'}{' '}
                                carregado{logs.length === 1 ? '' : 's'}
                                {hasNextPage ? ' · mais disponíveis' : ''}
                            </span>
                        </span>
                    </div>
                )}
            </section>

            {/* Content States */}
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
                    {/* Desktop Table */}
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
                                            {formatDateTime(log.createdAt)}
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

                    {/* Mobile Cards */}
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
                                            {formatDateTime(log.createdAt)}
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

                    {/* Cursor Pagination Load More */}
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

            {/* Modal de Inspeção Completa do Registro */}
            <Modal
                open={Boolean(selectedLog)}
                onClose={() => setSelectedLog(null)}
                title={selectedLog ? getAuditActionLabel(selectedLog.action) : 'Detalhes do evento'}
                description={
                    selectedLog
                        ? `Registrado em ${formatDateTime(selectedLog.createdAt)}`
                        : undefined
                }
                size="lg"
            >
                {selectedLog && (
                    <div className="space-y-5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">
                                    Código da ação
                                </span>
                                <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                    {selectedLog.action}
                                </p>
                            </div>
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">Status</span>
                                <div className="mt-0.5">
                                    <AuditStatusText status={selectedLog.status} />
                                </div>
                            </div>
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">
                                    Tipo de entidade
                                </span>
                                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {getAuditEntityLabel(selectedLog.entityType)} (
                                    <code className="font-mono">{selectedLog.entityType}</code>)
                                </p>
                            </div>
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">
                                    Endereço IP
                                </span>
                                <p className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                    {selectedLog.ipAddress || '—'}
                                </p>
                            </div>
                        </div>

                        {/* Identificadores (Ator, Entidade, Titular e Request ID) */}
                        <dl className="space-y-2.5 text-xs">
                            {(
                                [
                                    {
                                        key: 'actorId',
                                        label: 'ID do ator',
                                        value: selectedLog.actorId,
                                        userLink: selectedLog.actorId,
                                    },
                                    {
                                        key: 'subjectId',
                                        label: 'ID do titular (LGPD)',
                                        value: selectedLog.subjectId,
                                        userLink: selectedLog.subjectId,
                                    },
                                    {
                                        key: 'entityId',
                                        label: 'ID da entidade',
                                        value: selectedLog.entityId,
                                        userLink:
                                            selectedLog.entityType === 'user'
                                                ? selectedLog.entityId
                                                : null,
                                    },
                                    {
                                        key: 'requestId',
                                        label: 'Request ID (correlação de logs)',
                                        value: selectedLog.requestId,
                                        userLink: null,
                                    },
                                ] as const
                            ).map((row) => (
                                <div
                                    key={row.key}
                                    className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
                                >
                                    <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                                        {row.label}
                                    </dt>
                                    <dd className="flex items-center gap-2 min-w-0">
                                        <code className="font-mono text-slate-900 dark:text-slate-100 break-all">
                                            {row.value || '—'}
                                        </code>
                                        {row.value && (
                                            <button
                                                type="button"
                                                onClick={() => void handleCopy(row.key, row.value!)}
                                                aria-label={`Copiar ${row.label}`}
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                            >
                                                {copiedKey === row.key ? (
                                                    <Check
                                                        className="h-3.5 w-3.5 text-emerald-600"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Copy
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </button>
                                        )}
                                        {canViewUsers && row.userLink && (
                                            <Link
                                                to={`/app/usuarios/${row.userLink}/editar`}
                                                onClick={() => setSelectedLog(null)}
                                                title="Abrir cadastro do usuário"
                                                aria-label="Abrir cadastro do usuário"
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/20"
                                            >
                                                <ExternalLink
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            </Link>
                                        )}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        {selectedLog.userAgent && (
                            <div className="space-y-1 text-xs">
                                <p className="font-medium text-slate-600 dark:text-slate-400">
                                    User-Agent
                                </p>
                                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 break-all dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                                    {selectedLog.userAgent}
                                </p>
                            </div>
                        )}

                        <div className="space-y-1.5 text-xs">
                            <p className="font-medium text-slate-600 dark:text-slate-400">
                                Metadados sanitizados
                            </p>
                            {selectedLog.metadata ? (
                                <pre className="max-h-60 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800">
                                    {JSON.stringify(selectedLog.metadata, null, 2)}
                                </pre>
                            ) : (
                                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    Nenhum metadado adicional registrado neste evento.
                                </p>
                            )}
                        </div>

                        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setSelectedLog(null)}
                            >
                                Fechar
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
