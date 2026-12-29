import {
    fetchBudgetContractTemplate,
    useBudgetContractTemplates,
    useDeleteBudgetContractTemplate,
} from '@/features/patients/api/budgetContractTemplatesApi';
import type {
    BudgetContractTemplate,
    BudgetContractTemplateSummary,
} from '@/features/patients/types/budgets';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Modal } from '@/shared/components/ui/Modal';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { FileText, Loader2, Pencil, Plus, ShieldAlert, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ContractTemplateFormModal } from './ContractTemplateFormModal';

const PAGE_LIMIT = 10;

interface ContractTemplatesManagerModalProps {
    open: boolean;
    onClose: () => void;
    canManage: boolean;
}

function ContractTemplatesManagerContent({
    onClose,
    canManage,
}: Omit<ContractTemplatesManagerModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 300);
    const [formOpen, setFormOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<BudgetContractTemplate | null>(null);
    const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);
    const [deletingTemplate, setDeletingTemplate] =
        useState<BudgetContractTemplateSummary | null>(null);
    const deleteMutation = useDeleteBudgetContractTemplate();

    const { data, isLoading, isFetching, isError, error, refetch } = useBudgetContractTemplates(
        { page, limit: PAGE_LIMIT, search: debouncedSearch || undefined },
        true,
    );
    const templates = data?.templates ?? [];
    const meta = data?.meta;

    const handleOpenEdit = async (templateId: string) => {
        setLoadingTemplateId(templateId);
        try {
            const detail = await fetchBudgetContractTemplate(templateId);
            setEditingTemplate(detail);
            setFormOpen(true);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível carregar o modelo',
                description: getApiErrorMessage(err),
            });
        } finally {
            setLoadingTemplateId(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingTemplate) return;
        try {
            await deleteMutation.mutateAsync(deletingTemplate.id);
            addToast({
                variant: 'success',
                title: 'Modelo excluído',
                description: `O modelo "${deletingTemplate.name}" foi removido. Contratos já gerados não foram alterados.`,
            });
            if (templates.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            setDeletingTemplate(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir modelo',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="w-full max-w-md">
                    <SearchInput
                        surface="subtle"
                        placeholder="Buscar modelo por nome ou título..."
                        loading={isFetching && !isLoading}
                        value={search}
                        onChange={(event) => {
                            setSearch(event.target.value);
                            setPage(1);
                        }}
                    />
                </div>
                {canManage && (
                    <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => {
                            setEditingTemplate(null);
                            setFormOpen(true);
                        }}
                    >
                        Novo modelo
                    </Button>
                )}
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando modelos de contrato...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar os modelos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : templates.length === 0 ? (
                <EmptyState
                    icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum modelo de contrato encontrado"
                    description={
                        debouncedSearch
                            ? 'Ajuste a busca para encontrar o modelo desejado.'
                            : canManage
                              ? 'Crie um modelo para reutilizar o texto em futuros orçamentos.'
                              : 'Nenhum modelo foi cadastrado pela clínica ainda.'
                    }
                />
            ) : (
                <div className="space-y-2">
                    {templates.map((template) => (
                        <article
                            key={template.id}
                            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                        {template.name}
                                    </h3>
                                    {template.isDefault && (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-800 dark:border-brand-800/70 dark:bg-brand-950/40 dark:text-brand-200">
                                            <Star className="h-3 w-3" aria-hidden="true" />
                                            Padrão
                                        </span>
                                    )}
                                </div>
                                <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                                    {template.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Atualizado em{' '}
                                    {formatDateTime(template.updatedAt, { withSeconds: false })}
                                    {' · '}
                                    {template.allowPatientSignature
                                        ? 'Assinatura paciente ativa'
                                        : 'Sem assinatura paciente'}
                                    {' · '}
                                    {template.allowProfessionalSignature
                                        ? 'Assinatura profissional ativa'
                                        : 'Sem assinatura profissional'}
                                </p>
                            </div>
                            {canManage && (
                                <div className="flex shrink-0 items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        loading={loadingTemplateId === template.id}
                                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                                        onClick={() => void handleOpenEdit(template.id)}
                                    >
                                        Editar
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="text-red-600 dark:text-red-400"
                                        leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                        onClick={() => setDeletingTemplate(template)}
                                    >
                                        Excluir
                                    </Button>
                                </div>
                            )}
                        </article>
                    ))}
                </div>
            )}

            {meta && meta.totalPages > 1 && (
                <Pagination
                    page={meta.page}
                    totalPages={meta.totalPages}
                    onPageChange={setPage}
                    disabled={isFetching}
                    ariaLabel="Paginação dos modelos de contrato"
                />
            )}

            <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={onClose}>
                    Fechar
                </Button>
            </div>

            <ContractTemplateFormModal
                open={formOpen}
                onClose={() => {
                    setFormOpen(false);
                    setEditingTemplate(null);
                }}
                template={editingTemplate}
            />

            <ConfirmDialog
                open={deletingTemplate !== null}
                onClose={() => setDeletingTemplate(null)}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir modelo de contrato?"
                description={
                    deletingTemplate
                        ? `O modelo "${deletingTemplate.name}" será excluído definitivamente. Contratos já gerados ou assinados permanecem intactos.`
                        : undefined
                }
                confirmLabel="Excluir modelo"
                loading={deleteMutation.isPending}
                variant="danger"
            />
        </div>
    );
}

export function ContractTemplatesManagerModal({
    open,
    onClose,
    canManage,
}: ContractTemplatesManagerModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Modelos de contrato"
            description="Gerencie os modelos globais disponíveis na geração de contratos dos orçamentos."
            size="xl"
        >
            {open && <ContractTemplatesManagerContent onClose={onClose} canManage={canManage} />}
        </Modal>
    );
}
