import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Loader2, Lock, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    useCreatePermissionTemplate,
    usePermissionCatalog,
    usePermissionTemplateDetail,
    useUpdatePermissionTemplate,
} from '../api/permissionsQueries';
import type {
    ApiPermission,
    ApiPermissionTemplate,
    ApiPermissionTemplateSummary,
} from '../types';
import {
    extractPermissionResource,
    groupPermissionsByResource,
} from '../utils/permissionUtils';
import { PermissionCatalogPagination } from './PermissionCatalogPagination';
import { PermissionResourceChips } from './PermissionResourceChips';

const PAGE_LIMIT = 25;

interface PermissionTemplateFormModalProps {
    template: ApiPermissionTemplateSummary | null;
    onClose: () => void;
}

interface TemplateFormContentProps {
    template: ApiPermissionTemplateSummary | null;
    initialPermissions: ApiPermission[];
    onClose: () => void;
}

function TemplateFormContent({
    template,
    initialPermissions,
    onClose,
}: TemplateFormContentProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const createMutation = useCreatePermissionTemplate();
    const updateMutation = useUpdatePermissionTemplate();

    const [name, setName] = useState(template?.name ?? '');
    const [description, setDescription] = useState(template?.description ?? '');
    const [selectedIds, setSelectedIds] = useState<string[]>(() =>
        initialPermissions.map((permission) => permission.id),
    );
    const [knownById, setKnownById] = useState<Map<string, ApiPermission>>(
        () => new Map(initialPermissions.map((permission) => [permission.id, permission])),
    );
    const [errors, setErrors] = useState<{ name?: string; permissions?: string }>({});

    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 250);
    const [resourceFilter, setResourceFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [onlySelected, setOnlySelected] = useState(false);

    const {
        data: catalogData,
        isLoading: loadingCatalog,
        isFetching: fetchingCatalog,
        isError: catalogError,
        error: catalogErrorObj,
        refetch: refetchCatalog,
    } = usePermissionCatalog({
        page,
        limit: PAGE_LIMIT,
        search: debouncedSearch,
        resource: resourceFilter === 'all' ? undefined : resourceFilter,
    });

    const optionPermissions = useMemo(() => catalogData?.permissions ?? [], [catalogData?.permissions]);
    const resources = useMemo(() => catalogData?.resources ?? [], [catalogData?.resources]);
    const meta = catalogData?.meta;

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
    const selectedPermissions = useMemo(
        () =>
            selectedIds
                .map((id) => knownById.get(id))
                .filter((permission): permission is ApiPermission => Boolean(permission))
                .sort((a, b) => a.code.localeCompare(b.code)),
        [knownById, selectedIds],
    );
    const selectedGrouped = useMemo(
        () => groupPermissionsByResource(selectedPermissions),
        [selectedPermissions],
    );
    const catalogGrouped = useMemo(
        () => groupPermissionsByResource(optionPermissions),
        [optionPermissions],
    );

    const selectedCountByResource = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const permission of selectedPermissions) {
            const resource = extractPermissionResource(permission.code);
            counts[resource] = (counts[resource] ?? 0) + 1;
        }
        return counts;
    }, [selectedPermissions]);

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    const registerKnownPermissions = (permissions: readonly ApiPermission[]) => {
        setKnownById((current) => {
            const next = new Map(current);
            for (const permission of permissions) {
                next.set(permission.id, permission);
            }
            return next;
        });
    };

    const togglePermission = (permission: ApiPermission) => {
        registerKnownPermissions([permission]);
        setSelectedIds((current) =>
            current.includes(permission.id)
                ? current.filter((id) => id !== permission.id)
                : [...current, permission.id],
        );
        setErrors((current) => ({ ...current, permissions: undefined }));
    };

    const toggleVisibleGroup = (visible: readonly ApiPermission[]) => {
        const selectable = visible.filter(
            (permission) => can(permission.code) || selectedSet.has(permission.id),
        );
        if (selectable.length === 0) return;
        registerKnownPermissions(visible);
        const allSelected = selectable.every((permission) => selectedSet.has(permission.id));
        setSelectedIds((current) => {
            const next = new Set(current);
            for (const permission of selectable) {
                if (allSelected) {
                    next.delete(permission.id);
                } else {
                    next.add(permission.id);
                }
            }
            return Array.from(next);
        });
        setErrors((current) => ({ ...current, permissions: undefined }));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const nextErrors: { name?: string; permissions?: string } = {};
        const trimmedName = name.trim();
        const trimmedDescription = description.trim();

        if (trimmedName.length < 2) {
            nextErrors.name = 'O nome do modelo deve ter no mínimo 2 caracteres.';
        } else if (trimmedName.length > 100) {
            nextErrors.name = 'O nome do modelo deve ter no máximo 100 caracteres.';
        }
        if (trimmedDescription.length > 500) {
            nextErrors.name = nextErrors.name ?? 'A descrição deve ter no máximo 500 caracteres.';
        }
        if (selectedIds.length === 0) {
            nextErrors.permissions = 'Selecione ao menos uma permissão para o modelo.';
        }
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        const payload = {
            name: trimmedName,
            description: trimmedDescription || null,
            permissionIds: selectedIds,
        };

        try {
            if (template) {
                await updateMutation.mutateAsync({ id: template.id, payload });
                addToast({
                    variant: 'success',
                    title: 'Modelo atualizado',
                    description: `${trimmedName} foi salvo. Alterações não afetam permissões já copiadas.`,
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Modelo criado',
                    description: `${trimmedName} já está disponível para aplicar em departamentos e usuários.`,
                });
            }
            onClose();
        } catch (error) {
            if (isApiErrorStatus(error, 409)) {
                setErrors({ name: getApiErrorMessage(error) });
                return;
            }
            addToast({
                variant: 'error',
                title: template
                    ? 'Não foi possível atualizar o modelo'
                    : 'Não foi possível criar o modelo',
                description: getApiErrorMessage(error),
            });
        }
    };

    const renderPermissionList = (
        grouped: [string, ApiPermission[]][],
        options: { selectedView: boolean },
    ) => (
        <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
            {grouped.map(([resource, perms]) => {
                const selectable = options.selectedView
                    ? perms
                    : perms.filter((permission) => can(permission.code) || selectedSet.has(permission.id));
                const allSelected =
                    selectable.length > 0 &&
                    selectable.every((permission) => selectedSet.has(permission.id));

                return (
                    <div
                        key={resource}
                        className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                            <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                    {resource}
                                </span>
                                <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {perms.filter((permission) => selectedSet.has(permission.id)).length}/
                                    {perms.length}
                                </span>
                            </div>
                            {!options.selectedView && selectable.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => toggleVisibleGroup(perms)}
                                    className="cursor-pointer text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                                >
                                    {allSelected ? 'Desmarcar grupo' : 'Selecionar grupo'}
                                </button>
                            )}
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {perms.map((permission) => {
                                const checked = selectedSet.has(permission.id);
                                const canToggle = can(permission.code) || checked;
                                return (
                                    <div
                                        key={permission.id}
                                        className={cn(
                                            'flex items-center justify-between gap-3 px-3.5 py-2.5',
                                            checked && 'bg-brand-50/40 dark:bg-brand-500/10',
                                        )}
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                    {permission.code}
                                                </code>
                                                {!canToggle && (
                                                    <Lock
                                                        className="h-3 w-3 shrink-0 text-slate-400"
                                                        aria-label="Você não possui esta permissão para incluí-la"
                                                    />
                                                )}
                                            </div>
                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                {permission.description}
                                            </p>
                                        </div>
                                        <Switch
                                            checked={checked}
                                            disabled={!canToggle || isSubmitting}
                                            onChange={() => togglePermission(permission)}
                                            ariaLabel={`Incluir permissão ${permission.code} no modelo`}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );

    return (
        <Modal
            open
            onClose={() => {
                if (!isSubmitting) onClose();
            }}
            dismissible={!isSubmitting}
            title={template ? 'Editar modelo de permissões' : 'Novo modelo de permissões'}
            description="Monte um conjunto nomeado de permissões para reutilizar como base. Aplicar um modelo copia as permissões; não cria herança."
            size="2xl"
        >
            <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Nome do modelo"
                        placeholder="Ex.: Recepção, Financeiro, Dentista"
                        requiredMark
                        maxLength={100}
                        value={name}
                        error={errors.name}
                        onChange={(event) => {
                            setName(event.target.value);
                            setErrors((current) => ({ ...current, name: undefined }));
                        }}
                    />
                    <Textarea
                        label="Descrição (opcional)"
                        placeholder="Explique para que este modelo é usado..."
                        rows={2}
                        maxLength={500}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                Permissões do modelo
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {selectedIds.length}{' '}
                                {selectedIds.length === 1
                                    ? 'permissão selecionada'
                                    : 'permissões selecionadas'}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {selectedIds.length > 0 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={isSubmitting}
                                    onClick={() => setSelectedIds([])}
                                    leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Limpar seleção
                                </Button>
                            )}
                            <button
                                type="button"
                                aria-pressed={onlySelected}
                                onClick={() => setOnlySelected((current) => !current)}
                                className={cn(
                                    'min-h-9 cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                                    onlySelected
                                        ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                {onlySelected ? 'Mostrando selecionadas' : 'Somente selecionadas'}
                            </button>
                        </div>
                    </div>

                    {errors.permissions && (
                        <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                            {errors.permissions}
                        </p>
                    )}

                    {onlySelected ? (
                        selectedGrouped.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhuma permissão selecionada neste modelo.
                            </p>
                        ) : (
                            renderPermissionList(selectedGrouped, { selectedView: true })
                        )
                    ) : (
                        <>
                            <SearchInput
                                surface="subtle"
                                loading={fetchingCatalog && !loadingCatalog}
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setPage(1);
                                }}
                                placeholder="Buscar por código ou descrição..."
                                aria-label="Buscar permissões para o modelo"
                            />
                            <PermissionResourceChips
                                resources={resources}
                                activeResource={resourceFilter}
                                onResourceChange={(resource) => {
                                    setResourceFilter(resource);
                                    setPage(1);
                                }}
                                selectedCountByResource={selectedCountByResource}
                            />

                            {loadingCatalog ? (
                                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    <span>Carregando permissões...</span>
                                </div>
                            ) : catalogError ? (
                                <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                                    <p>{getApiErrorMessage(catalogErrorObj)}</p>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void refetchCatalog()}
                                    >
                                        Tentar novamente
                                    </Button>
                                </div>
                            ) : catalogGrouped.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    Nenhuma permissão corresponde aos filtros informados.
                                </p>
                            ) : (
                                <>
                                    {renderPermissionList(catalogGrouped, { selectedView: false })}
                                    {meta && (
                                        <PermissionCatalogPagination
                                            page={meta.page}
                                            limit={meta.limit}
                                            total={meta.total}
                                            totalPages={meta.totalPages}
                                            onPageChange={setPage}
                                            disabled={fetchingCatalog}
                                        />
                                    )}
                                </>
                            )}
                        </>
                    )}
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:justify-end dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={isSubmitting}
                        onClick={onClose}
                    >
                        Cancelar
                    </Button>
                    <Button type="submit" loading={isSubmitting}>
                        {template ? 'Salvar alterações' : 'Criar modelo'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}

export function PermissionTemplateFormModal({
    template,
    onClose,
}: PermissionTemplateFormModalProps) {
    const detailQuery = usePermissionTemplateDetail(template?.id, Boolean(template));

    if (template && detailQuery.isLoading) {
        return (
            <Modal
                open
                onClose={onClose}
                title="Editar modelo de permissões"
                size="lg"
            >
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando modelo...</span>
                </div>
            </Modal>
        );
    }

    if (template && (detailQuery.isError || !detailQuery.data)) {
        return (
            <Modal open onClose={onClose} title="Editar modelo de permissões" size="lg">
                <div className="space-y-3 py-4">
                    <p className="text-sm text-red-700 dark:text-red-300">
                        Não foi possível carregar este modelo de permissões.
                    </p>
                    <div className="flex gap-2">
                        <Button variant="secondary" size="sm" onClick={onClose}>
                            Fechar
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void detailQuery.refetch()}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                </div>
            </Modal>
        );
    }

    const detail: ApiPermissionTemplate | undefined = detailQuery.data;
    return (
        <TemplateFormContent
            key={template?.id ?? 'new'}
            template={template}
            initialPermissions={detail?.permissions ?? []}
            onClose={onClose}
        />
    );
}
