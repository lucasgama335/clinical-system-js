import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Select } from '@/shared/components/ui/FormFields';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { Eye, Loader2, Megaphone, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDeleteNotice, useNoticesList } from '../api/noticesQueries';
import type { ApiNotice } from '../types';
import {
    describeNoticeAudience,
    getNoticeStatus,
    NOTICE_STATUS_LABELS,
    type NoticeStatus,
} from '../utils/notices';

const PAGE_LIMIT = 20;

type StatusFilter = 'all' | 'active' | 'inactive';
type BlockingFilter = 'all' | 'blocking' | 'regular';

const STATUS_BADGE_CLASSES: Record<NoticeStatus, string> = {
    active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    inactive: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    expired: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
};

function NoticeStatusBadge({ notice }: { notice: ApiNotice }) {
    const status = getNoticeStatus(notice);
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                STATUS_BADGE_CLASSES[status],
            )}
        >
            {NOTICE_STATUS_LABELS[status]}
        </span>
    );
}

function NoticeBlockingBadge() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
            Bloqueante
        </span>
    );
}

export function NoticesPage() {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can(PERMISSIONS.NOTICES_SHOW);
    const canManage = can(PERMISSIONS.NOTICES_MANAGE);

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [blockingFilter, setBlockingFilter] = useState<BlockingFilter>('all');
    const [deletingNotice, setDeletingNotice] = useState<ApiNotice | null>(null);
    const debouncedSearch = useDebounce(searchInput.trim(), 300);

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = useNoticesList(
        {
            page,
            limit: PAGE_LIMIT,
            search: debouncedSearch,
            ...(statusFilter === 'all' ? {} : { isActive: statusFilter === 'active' }),
            ...(blockingFilter === 'all' ? {} : { isBlocking: blockingFilter === 'blocking' }),
        },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeleteNotice();

    const notices = data?.notices ?? [];
    const meta = data?.meta;
    const hasFilters =
        debouncedSearch.length > 0 || statusFilter !== 'all' || blockingFilter !== 'all';

    const clearFilters = () => {
        setSearchInput('');
        setStatusFilter('all');
        setBlockingFilter('all');
        setPage(1);
    };

    const handleConfirmDelete = async () => {
        if (!deletingNotice) return;
        try {
            await deleteMutation.mutateAsync(deletingNotice.id);
            if (notices.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Aviso removido',
                description: `${deletingNotice.title} foi excluído.`,
            });
            setDeletingNotice(null);
        } catch (deleteError) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir aviso',
                description: getApiErrorMessage(deleteError),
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
                description="Você não possui a permissão notices:show necessária para visualizar os avisos."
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
                    <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                        Avisos
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Cadastre mensagens para todos os usuários ou para públicos específicos.
                        Avisos bloqueantes impedem o acesso ao sistema até serem confirmados.
                    </p>
                </div>

                {canManage && (
                    <Button
                        onClick={() => navigate(APP_ROUTES.noticesNew)}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Novo aviso
                    </Button>
                )}
            </section>

            <section className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                        <label
                            htmlFor="notices-search"
                            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                        >
                            Buscar
                        </label>
                        <SearchInput
                            id="notices-search"
                            value={searchInput}
                            onChange={(event) => {
                                setSearchInput(event.target.value);
                                setPage(1);
                            }}
                            placeholder="Buscar por título ou mensagem..."
                            aria-label="Buscar avisos por título ou mensagem"
                        />
                    </div>
                    <Select
                        label="Situação"
                        value={statusFilter}
                        onChange={(event) => {
                            setStatusFilter(event.target.value as StatusFilter);
                            setPage(1);
                        }}
                    >
                        <option value="all">Todos</option>
                        <option value="active">Ativos</option>
                        <option value="inactive">Inativos</option>
                    </Select>
                    <Select
                        label="Tipo"
                        value={blockingFilter}
                        onChange={(event) => {
                            setBlockingFilter(event.target.value as BlockingFilter);
                            setPage(1);
                        }}
                    >
                        <option value="all">Todos</option>
                        <option value="blocking">Bloqueantes</option>
                        <option value="regular">Não bloqueantes</option>
                    </Select>
                </div>

                {meta && (
                    <p className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {isFetching && !loadingList && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {meta.total} {meta.total === 1 ? 'aviso' : 'avisos'}
                        </span>
                    </p>
                )}
            </section>

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando avisos...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os avisos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : notices.length === 0 ? (
                <EmptyState
                    icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
                    title={hasFilters ? 'Nenhum aviso encontrado' : 'Nenhum aviso cadastrado'}
                    description={
                        hasFilters
                            ? 'Nenhum aviso corresponde aos filtros aplicados. Ajuste ou limpe os filtros.'
                            : 'Comece cadastrando um aviso para comunicar algo importante aos usuários.'
                    }
                    action={
                        hasFilters ? (
                            <Button variant="secondary" size="sm" onClick={clearFilters}>
                                Limpar filtros
                            </Button>
                        ) : canManage ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate(APP_ROUTES.noticesNew)}
                            >
                                Novo aviso
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:block">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Aviso
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Público
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Visualizações
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Status
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Criado em
                                    </th>
                                    {canManage && (
                                        <th
                                            scope="col"
                                            className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                        >
                                            Ações
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {notices.map((notice) => (
                                    <tr
                                        key={notice.id}
                                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                    >
                                        <td className="px-4 py-3.5 align-middle">
                                            <div className="flex items-start gap-2.5">
                                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                                    <Megaphone
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </span>
                                                <div className="min-w-0 max-w-md">
                                                    <p className="font-medium text-slate-900 dark:text-white">
                                                        {notice.title}
                                                    </p>
                                                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                                        {notice.message}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="max-w-56 px-4 py-3.5 align-middle text-slate-600 dark:text-slate-300">
                                            <p className="line-clamp-2 text-xs">
                                                {describeNoticeAudience(notice)}
                                            </p>
                                            {notice.expiresAt && (
                                                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                                                    Expira em {formatDateTime(notice.expiresAt)}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                                {notice.viewsCount}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <NoticeStatusBadge notice={notice} />
                                                {notice.isBlocking && <NoticeBlockingBadge />}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDateTime(notice.createdAt)}
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigate(
                                                                buildRoute('noticeEdit', {
                                                                    noticeId: notice.id,
                                                                }),
                                                            )
                                                        }
                                                        aria-label={`Editar aviso ${notice.title}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingNotice(notice)}
                                                        aria-label={`Excluir aviso ${notice.title}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                                    >
                                                        <Trash2
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="space-y-3 md:hidden">
                        {notices.map((notice) => (
                            <article
                                key={notice.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex min-w-0 items-start gap-2.5">
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                            <Megaphone className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0">
                                            <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                                                {notice.title}
                                            </h2>
                                            <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                                {notice.message}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                    <NoticeStatusBadge notice={notice} />
                                    {notice.isBlocking && <NoticeBlockingBadge />}
                                </div>

                                <dl className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                                    <div>
                                        <dt className="inline font-medium text-slate-500 dark:text-slate-400">
                                            Público:{' '}
                                        </dt>
                                        <dd className="inline">{describeNoticeAudience(notice)}</dd>
                                    </div>
                                    <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
                                        <span className="inline-flex items-center gap-1">
                                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                            {notice.viewsCount}{' '}
                                            {notice.viewsCount === 1
                                                ? 'visualização'
                                                : 'visualizações'}
                                        </span>
                                        <span>{formatDateTime(notice.createdAt)}</span>
                                    </div>
                                    {notice.expiresAt && (
                                        <div className="text-slate-500 dark:text-slate-400">
                                            Expira em {formatDateTime(notice.expiresAt)}
                                        </div>
                                    )}
                                </dl>

                                {canManage && (
                                    <div className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                navigate(
                                                    buildRoute('noticeEdit', {
                                                        noticeId: notice.id,
                                                    }),
                                                )
                                            }
                                            aria-label={`Editar aviso ${notice.title}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingNotice(notice)}
                                            aria-label={`Excluir aviso ${notice.title}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de avisos"
                        />
                    )}
                </>
            )}

            <ConfirmDialog
                open={Boolean(deletingNotice)}
                onClose={() => setDeletingNotice(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir aviso"
                description="O aviso e o histórico de visualizações serão removidos. Se for bloqueante, os usuários que ainda não confirmaram deixarão de ser bloqueados."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingNotice?.title}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </div>
    );
}
