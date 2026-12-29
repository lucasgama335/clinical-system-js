import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Select } from '@/shared/components/ui/FormFields';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    Building2,
    Loader2,
    Pencil,
    Plus,
    ShieldAlert,
    Trash2,
    UserRound,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { useDeleteFinancialPartner, useFinancialPartnersList } from '../api/expensesApi';
import type { ApiFinancialPartner, FinancialPartnerKind } from '../types';
import { formatDocument, formatPhone, PARTNER_KIND_LABELS } from '../utils/expenses';
import { PartnerFormModal } from './PartnerFormModal';

interface FinancialPartnersSectionProps {
    canManage: boolean;
}

const PAGE_LIMIT = 20;

const KIND_BADGE_CLASSES: Record<FinancialPartnerKind, string> = {
    client: 'bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
    supplier: 'bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-200',
    both: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
};

export function FinancialPartnersSection({ canManage }: FinancialPartnersSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [kindFilter, setKindFilter] = useState<'' | FinancialPartnerKind>('');
    const [activeFilter, setActiveFilter] = useState<'' | 'active' | 'inactive'>('');
    const [formOpen, setFormOpen] = useState(false);
    const [editingPartner, setEditingPartner] = useState<ApiFinancialPartner | null>(null);
    const [deletingPartner, setDeletingPartner] = useState<ApiFinancialPartner | null>(null);
    const search = useDebounce(searchInput.trim(), 300);

    const { data, isLoading, isFetching, isError, error, refetch } = useFinancialPartnersList({
        page,
        limit: PAGE_LIMIT,
        search,
        ...(kindFilter ? { kind: kindFilter } : {}),
        ...(activeFilter ? { isActive: activeFilter === 'active' } : {}),
    });
    const deleteMutation = useDeleteFinancialPartner();

    const partners = data?.partners ?? [];
    const meta = data?.meta;
    const hasFilters = Boolean(search || kindFilter || activeFilter);

    const openCreate = () => {
        setEditingPartner(null);
        setFormOpen(true);
    };

    const openEdit = (partner: ApiFinancialPartner) => {
        setEditingPartner(partner);
        setFormOpen(true);
    };

    const handleConfirmDelete = async () => {
        if (!deletingPartner) return;
        try {
            await deleteMutation.mutateAsync(deletingPartner.id);
            if (partners.length === 1 && page > 1) setPage((prev) => prev - 1);
            addToast({
                variant: 'info',
                title: 'Parceiro removido',
                description: `${deletingPartner.name} foi excluído.`,
            });
            setDeletingPartner(null);
        } catch (deleteError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o parceiro',
                description: getApiErrorMessage(deleteError),
            });
        }
    };

    return (
        <section className="space-y-4" aria-label="Clientes e fornecedores">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Clientes e Fornecedores
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Parceiros vinculados às despesas (fornecedores) e disponíveis para futuras
                        receitas (clientes).
                    </p>
                </div>
                {canManage && (
                    <Button
                        size="sm"
                        onClick={openCreate}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                        Novo parceiro
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2">
                    <label
                        htmlFor="partners-search"
                        className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                    >
                        Buscar
                    </label>
                    <SearchInput
                        id="partners-search"
                        value={searchInput}
                        onChange={(event) => {
                            setSearchInput(event.target.value);
                            setPage(1);
                        }}
                        placeholder="Buscar por nome, documento ou e-mail..."
                        aria-label="Buscar clientes e fornecedores"
                    />
                </div>
                <Select
                    label="Tipo"
                    value={kindFilter}
                    onChange={(event) => {
                        setKindFilter(event.target.value as '' | FinancialPartnerKind);
                        setPage(1);
                    }}
                >
                    <option value="">Todos</option>
                    <option value="supplier">Fornecedores</option>
                    <option value="client">Clientes</option>
                    <option value="both">Cliente e Fornecedor</option>
                </Select>
                <Select
                    label="Status"
                    value={activeFilter}
                    onChange={(event) => {
                        setActiveFilter(event.target.value as '' | 'active' | 'inactive');
                        setPage(1);
                    }}
                >
                    <option value="">Todos</option>
                    <option value="active">Ativos</option>
                    <option value="inactive">Inativos</option>
                </Select>
            </div>

            <div className="flex items-center justify-between gap-2">
                <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {isFetching && !isLoading && (
                        <Loader2
                            className="mr-1 inline h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                        />
                    )}
                    {meta
                        ? `${meta.total} ${meta.total === 1 ? 'parceiro' : 'parceiros'}`
                        : 'Carregando...'}
                </p>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando parceiros...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os parceiros"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : partners.length === 0 ? (
                <EmptyState
                    icon={<Users className="h-6 w-6" aria-hidden="true" />}
                    title={hasFilters ? 'Nenhum parceiro encontrado' : 'Nenhum parceiro cadastrado'}
                    description={
                        hasFilters
                            ? 'Ajuste ou limpe os filtros para encontrar outros parceiros.'
                            : 'Cadastre fornecedores para vincular às despesas da clínica e clientes para futuras receitas.'
                    }
                    action={
                        hasFilters ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchInput('');
                                    setKindFilter('');
                                    setActiveFilter('');
                                    setPage(1);
                                }}
                            >
                                Limpar filtros
                            </Button>
                        ) : canManage ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={openCreate}
                            >
                                Novo parceiro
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
                                        Parceiro
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Documento
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Contato
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Status
                                    </th>
                                    {canManage && (
                                        <th
                                            scope="col"
                                            className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400"
                                        >
                                            Ações
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {partners.map((partner) => (
                                    <tr
                                        key={partner.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                    >
                                        <td className="px-4 py-3.5 align-middle">
                                            <div className="flex items-center gap-2.5">
                                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                    {partner.personType === 'company' ? (
                                                        <Building2
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    ) : (
                                                        <UserRound
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="truncate font-medium text-slate-900 dark:text-white">
                                                        {partner.name}
                                                    </p>
                                                    <span
                                                        className={cn(
                                                            'mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                                            KIND_BADGE_CLASSES[partner.kind],
                                                        )}
                                                    >
                                                        {PARTNER_KIND_LABELS[partner.kind]}
                                                    </span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs text-slate-600 dark:text-slate-300">
                                            {formatDocument(partner.document)}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                            <p>{partner.email || '—'}</p>
                                            <p className="text-slate-500 dark:text-slate-400">
                                                {formatPhone(partner.phone)}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <span
                                                className={cn(
                                                    'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    partner.isActive
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                                )}
                                            >
                                                {partner.isActive ? 'Ativo' : 'Inativo'}
                                            </span>
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(partner)}
                                                        aria-label={`Editar parceiro ${partner.name}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingPartner(partner)}
                                                        aria-label={`Excluir parceiro ${partner.name}`}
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
                        {partners.map((partner) => (
                            <article
                                key={partner.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                                            {partner.name}
                                        </p>
                                        <span
                                            className={cn(
                                                'mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                                KIND_BADGE_CLASSES[partner.kind],
                                            )}
                                        >
                                            {PARTNER_KIND_LABELS[partner.kind]}
                                        </span>
                                    </div>
                                    <span
                                        className={cn(
                                            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                            partner.isActive
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                        )}
                                    >
                                        {partner.isActive ? 'Ativo' : 'Inativo'}
                                    </span>
                                </div>
                                <dl className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                                    <div>Documento: {formatDocument(partner.document)}</div>
                                    <div>E-mail: {partner.email || '—'}</div>
                                    <div>Telefone: {formatPhone(partner.phone)}</div>
                                </dl>
                                {canManage && (
                                    <div className="mt-3 flex justify-end gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => openEdit(partner)}
                                            aria-label={`Editar parceiro ${partner.name}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingPartner(partner)}
                                            aria-label={`Excluir parceiro ${partner.name}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    {meta && meta.totalPages > 1 && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de clientes e fornecedores"
                        />
                    )}
                </>
            )}

            <PartnerFormModal
                open={formOpen}
                partner={editingPartner}
                onClose={() => {
                    setFormOpen(false);
                    setEditingPartner(null);
                }}
            />

            <ConfirmDialog
                open={Boolean(deletingPartner)}
                onClose={() => setDeletingPartner(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir parceiro"
                description="Parceiros vinculados a despesas ou despesas recorrentes não podem ser excluídos; nesse caso, inative o cadastro."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingPartner?.name}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </section>
    );
}
