import { useMyPermissions } from '@/hooks/useAuthQueries';
import {
    useCreatePermission,
    useDeletePermission,
    usePermissionsList,
    useUpdatePermission,
    type ApiPermission,
} from '@/hooks/usePermissionsQueries';
import { getApiErrorMessage } from '@/lib/api';
import { permissionSchema, type PermissionFormValues } from '@/lib/validation';
import { useAppStore } from '@/store/useAppStore';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
    ChevronLeft,
    ChevronRight,
    Loader2,
    Lock,
    Pencil,
    Plus,
    Search,
    ShieldAlert,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Textarea } from '../../components/ui/FormFields';
import { Modal } from '../../components/ui/Modal';

const PAGE_LIMIT = 20;

function extractResource(code: string): string {
    const [resource] = code.split(':');
    return resource || 'geral';
}

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

export function PermissionsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can('permissions:show');
    const canManage = Boolean(myPermissions?.isSuperUser || can('*'));

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [debouncedCode, setDebouncedCode] = useState('');

    const [formModalOpen, setFormModalOpen] = useState(false);
    const [editingPermission, setEditingPermission] = useState<ApiPermission | null>(null);
    const [deletingPermission, setDeletingPermission] = useState<ApiPermission | null>(null);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedCode(searchInput.trim());
        }, 300);
        return () => window.clearTimeout(timer);
    }, [searchInput]);

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = usePermissionsList(
        { page, limit: PAGE_LIMIT, code: debouncedCode },
        !loadingMyPermissions && canView,
    );

    const createMutation = useCreatePermission();
    const updateMutation = useUpdatePermission();
    const deleteMutation = useDeletePermission();

    const form = useForm<PermissionFormValues>({
        resolver: zodResolver(permissionSchema),
        defaultValues: { code: '', description: '' },
    });

    const permissions = data?.permissions ?? [];
    const meta = data?.meta;
    const hasSearch = debouncedCode.length > 0;
    const isSubmittingForm = createMutation.isPending || updateMutation.isPending;

    const openCreateModal = () => {
        setEditingPermission(null);
        form.reset({ code: '', description: '' });
        setFormModalOpen(true);
    };

    const openEditModal = (permission: ApiPermission) => {
        setEditingPermission(permission);
        form.reset({
            code: permission.code,
            description: permission.description,
        });
        setFormModalOpen(true);
    };

    const closeFormModal = () => {
        setFormModalOpen(false);
        setEditingPermission(null);
        form.reset({ code: '', description: '' });
    };

    const handleFormSubmit = async (values: PermissionFormValues) => {
        try {
            if (editingPermission) {
                await updateMutation.mutateAsync({
                    id: editingPermission.id,
                    payload: {
                        code: values.code,
                        description: values.description,
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Permissão atualizada',
                    description: `O código ${values.code} foi salvo com sucesso.`,
                });
            } else {
                await createMutation.mutateAsync({
                    code: values.code,
                    description: values.description,
                });
                setPage(1);
                addToast({
                    variant: 'success',
                    title: 'Permissão criada',
                    description: `${values.code} já está disponível para vinculação em departamentos e usuários.`,
                });
            }
            closeFormModal();
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (axios.isAxiosError(err) && err.response?.status === 409) {
                form.setError('code', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: editingPermission
                    ? 'Não foi possível atualizar a permissão'
                    : 'Não foi possível criar a permissão',
                description: message,
            });
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingPermission) return;
        try {
            await deleteMutation.mutateAsync(deletingPermission.id);
            if (permissions.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Permissão removida',
                description: `${deletingPermission.code} foi excluída do catálogo.`,
            });
            setDeletingPermission(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir permissão',
                description: getApiErrorMessage(err),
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
                description="Você não possui a permissão permissions:show necessária para visualizar o catálogo de permissões."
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
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Permissões
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Catálogo de códigos granulares (
                        <span className="font-mono">recurso:ação</span>) atribuídos a departamentos
                        e exceções de usuários.
                    </p>
                </div>

                {canManage && (
                    <Button
                        onClick={openCreateModal}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Nova permissão
                    </Button>
                )}
            </section>

            {!canManage && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                    <span>
                        Visualização somente leitura. Apenas Super Administradores podem criar,
                        alterar ou remover itens do catálogo de permissões.
                    </span>
                </div>
            )}

            {/* Toolbar: Search */}
            <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-md">
                    <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            setPage(1);
                        }}
                        placeholder="Buscar por código (ex.: users:create, departments)..."
                        aria-label="Buscar permissões por código"
                        className="block w-full min-h-11 rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                    />
                </div>

                {meta && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-2">
                        {isFetching && !loadingList && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {meta.total} {meta.total === 1 ? 'permissão' : 'permissões'} no catálogo
                        </span>
                    </p>
                )}
            </section>

            {/* Content States */}
            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando permissões...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar as permissões"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : permissions.length === 0 ? (
                <EmptyState
                    icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasSearch ? 'Nenhuma permissão encontrada' : 'Nenhuma permissão cadastrada'
                    }
                    description={
                        hasSearch
                            ? 'Nenhum código corresponde ao filtro informado. Ajuste ou limpe a busca.'
                            : 'Cadastre os códigos de permissão que serão vinculados aos departamentos.'
                    }
                    action={
                        hasSearch ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchInput('');
                                    setDebouncedCode('');
                                    setPage(1);
                                }}
                            >
                                Limpar busca
                            </Button>
                        ) : canManage ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={openCreateModal}
                            >
                                Nova permissão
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
                                        Código
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Recurso
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Descrição
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Atualizado em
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
                                {permissions.map((perm) => (
                                    <tr
                                        key={perm.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <code className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                                                {perm.code}
                                            </code>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <span className="font-mono text-xs text-brand-700 dark:text-brand-300">
                                                {extractResource(perm.code)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-slate-700 dark:text-slate-300">
                                            {perm.description}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDate(perm.updatedAt)}
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(perm)}
                                                        aria-label={`Editar permissão ${perm.code}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingPermission(perm)}
                                                        aria-label={`Excluir permissão ${perm.code}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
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

                    {/* Mobile Cards */}
                    <div className="space-y-3 md:hidden">
                        {permissions.map((perm) => (
                            <article
                                key={perm.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <code className="inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                                            {perm.code}
                                        </code>
                                        <p className="mt-1 text-xs font-mono text-brand-700 dark:text-brand-300">
                                            Recurso: {extractResource(perm.code)}
                                        </p>
                                    </div>
                                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                        {formatDate(perm.updatedAt)}
                                    </span>
                                </div>

                                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                                    {perm.description}
                                </p>

                                {canManage && (
                                    <div className="mt-3 flex items-center justify-end gap-1 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => openEditModal(perm)}
                                            aria-label={`Editar permissão ${perm.code}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingPermission(perm)}
                                            aria-label={`Excluir permissão ${perm.code}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    {/* Pagination Controls */}
                    {meta && meta.totalPages > 1 && (
                        <nav
                            aria-label="Paginação de permissões"
                            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
                        >
                            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                                Página{' '}
                                <strong className="text-slate-900 dark:text-white">
                                    {meta.page}
                                </strong>{' '}
                                de{' '}
                                <strong className="text-slate-900 dark:text-white">
                                    {meta.totalPages}
                                </strong>
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={page <= 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    leftIcon={
                                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                                    }
                                >
                                    Anterior
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={page >= meta.totalPages}
                                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                                    rightIcon={
                                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                    }
                                >
                                    Próxima
                                </Button>
                            </div>
                        </nav>
                    )}
                </>
            )}

            {/* Create / Edit Permission Modal */}
            <Modal
                open={formModalOpen}
                onClose={closeFormModal}
                title={editingPermission ? 'Editar permissão' : 'Nova permissão'}
                description={
                    editingPermission
                        ? 'Atualize o código ou a descrição da permissão. Alterar o código invalida o cache dos usuários afetados.'
                        : 'Cadastre um código no formato recurso:ação para controlar acessos no sistema.'
                }
            >
                <form
                    onSubmit={form.handleSubmit(handleFormSubmit)}
                    noValidate
                    className="space-y-4"
                >
                    <Input
                        label="Código"
                        placeholder="ex.: departments:create"
                        requiredMark
                        className="font-mono lowercase"
                        helperText="Apenas letras minúsculas, números e hífen no formato recurso:ação."
                        error={form.formState.errors.code?.message}
                        {...form.register('code')}
                    />
                    <Textarea
                        label="Descrição"
                        placeholder="Descreva claramente qual ação esta permissão autoriza..."
                        rows={3}
                        requiredMark
                        error={form.formState.errors.description?.message}
                        {...form.register('description')}
                    />

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={closeFormModal}>
                            Cancelar
                        </Button>
                        <Button type="submit" loading={isSubmittingForm}>
                            {editingPermission ? 'Salvar alterações' : 'Criar permissão'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal
                open={Boolean(deletingPermission)}
                onClose={() => setDeletingPermission(null)}
                title="Excluir permissão"
                description="Esta ação remove a permissão do catálogo e revoga seus vínculos em departamentos e usuários."
                size="sm"
            >
                <div className="space-y-5">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Tem certeza que deseja excluir{' '}
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-white">
                            {deletingPermission?.code}
                        </code>
                        ?
                    </p>
                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setDeletingPermission(null)}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            loading={deleteMutation.isPending}
                            onClick={handleConfirmDelete}
                        >
                            Confirmar exclusão
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
