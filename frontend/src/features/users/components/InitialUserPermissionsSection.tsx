import { PermissionCatalogPagination } from '@/features/permissions/components/PermissionCatalogPagination';
import { PermissionResourceChips } from '@/features/permissions/components/PermissionResourceChips';
import { PermissionTemplateApplyModal } from '@/features/permissions/components/PermissionTemplateApplyModal';
import { usePermissionCatalog } from '@/features/permissions/api/permissionsQueries';
import type { ApiPermission } from '@/features/permissions/types';
import {
    extractPermissionResource,
    groupPermissionsByResource,
} from '@/features/permissions/utils/permissionUtils';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { ListChecks, Loader2, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useController, type Control } from 'react-hook-form';
import type { CreateUserFormValues } from '../schemas/userSchemas';

const PAGE_LIMIT = 25;

interface InitialUserPermissionsSectionProps {
    control: Control<CreateUserFormValues>;
    can: (code: string) => boolean;
    canViewPermissions: boolean;
}

export function InitialUserPermissionsSection({
    control,
    can,
    canViewPermissions,
}: InitialUserPermissionsSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { field } = useController({ control, name: 'permissions' });
    const selectedIds = useMemo(() => field.value ?? [], [field.value]);
    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

    const [knownById, setKnownById] = useState<Map<string, ApiPermission>>(() => new Map());
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 250);
    const [resourceFilter, setResourceFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [onlySelected, setOnlySelected] = useState(false);
    const [templateModalOpen, setTemplateModalOpen] = useState(false);

    const {
        data: catalogData,
        isLoading,
        isFetching,
        isError,
        refetch,
    } = usePermissionCatalog(
        {
            page,
            limit: PAGE_LIMIT,
            search: debouncedSearch,
            resource: resourceFilter === 'all' ? undefined : resourceFilter,
        },
        canViewPermissions,
    );

    const optionPermissions = useMemo(() => catalogData?.permissions ?? [], [catalogData?.permissions]);
    const resources = useMemo(() => catalogData?.resources ?? [], [catalogData?.resources]);
    const meta = catalogData?.meta;

    const mergedKnownById = useMemo(() => {
        const map = new Map(knownById);
        for (const permission of optionPermissions) {
            map.set(permission.id, permission);
        }
        return map;
    }, [knownById, optionPermissions]);

    const selectedPermissions = useMemo(
        () =>
            selectedIds
                .map((id) => mergedKnownById.get(id))
                .filter((permission): permission is ApiPermission => Boolean(permission))
                .sort((a, b) => a.code.localeCompare(b.code)),
        [mergedKnownById, selectedIds],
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

    const registerKnown = (permissions: readonly ApiPermission[]) => {
        setKnownById((current) => {
            const next = new Map(current);
            for (const permission of permissions) {
                next.set(permission.id, permission);
            }
            return next;
        });
    };

    const togglePermission = (permission: ApiPermission) => {
        registerKnown([permission]);
        const next = new Set(selectedIds);
        if (next.has(permission.id)) {
            next.delete(permission.id);
        } else {
            next.add(permission.id);
        }
        field.onChange(Array.from(next));
    };

    const toggleGroup = (visible: readonly ApiPermission[]) => {
        const selectable = visible.filter((permission) => can(permission.code) || selectedSet.has(permission.id));
        if (selectable.length === 0) return;
        registerKnown(visible);
        const next = new Set(selectedIds);
        const allSelected = selectable.every((permission) => next.has(permission.id));
        for (const permission of selectable) {
            if (allSelected) {
                next.delete(permission.id);
            } else {
                next.add(permission.id);
            }
        }
        field.onChange(Array.from(next));
    };

    const renderList = (
        grouped: [string, ApiPermission[]][],
        options: { selectedView: boolean },
    ) => (
        <div className="space-y-4">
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
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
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
                                    onClick={() => toggleGroup(perms)}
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
                                            'flex items-center justify-between gap-4 px-4 py-3 transition-colors',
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
                                                        aria-label="Você não possui esta permissão para concedê-la"
                                                    />
                                                )}
                                            </div>
                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                {permission.description}
                                            </p>
                                        </div>
                                        <Switch
                                            checked={checked}
                                            disabled={!canToggle}
                                            onChange={() => togglePermission(permission)}
                                            ariaLabel={`Conceder permissão ${permission.code}`}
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
        <div className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Permissões iniciais
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Opcional. Selecione permissões diretas para o novo usuário ou copie as
                        permissões de um modelo. Isso não altera as permissões herdadas dos
                        departamentos.
                    </p>
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300">
                    {selectedIds.length} selecionada{selectedIds.length === 1 ? '' : 's'}
                </span>
            </div>

            {!canViewPermissions ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                        Você não possui a permissão{' '}
                        <code className="font-mono">permissions:show</code> para listar o catálogo
                        de permissões. O usuário será criado sem permissões diretas iniciais.
                    </span>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                            {onlySelected ? (
                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Exibindo todas as permissões diretas já selecionadas.
                                </p>
                            ) : (
                                <SearchInput
                                    surface="subtle"
                                    loading={isFetching && !isLoading}
                                    value={search}
                                    onChange={(event) => {
                                        setSearch(event.target.value);
                                        setPage(1);
                                    }}
                                    placeholder="Buscar por código ou descrição..."
                                    aria-label="Buscar permissões iniciais"
                                />
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setTemplateModalOpen(true)}
                                className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-200 bg-white px-3 text-xs font-medium text-brand-800 transition-colors hover:bg-brand-50 dark:border-brand-500/40 dark:bg-slate-900 dark:text-brand-200 dark:hover:bg-brand-500/15"
                            >
                                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                                Aplicar modelo
                            </button>
                            <button
                                type="button"
                                aria-pressed={onlySelected}
                                onClick={() => setOnlySelected((current) => !current)}
                                className={cn(
                                    'min-h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                                    onlySelected
                                        ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                {onlySelected ? 'Mostrando selecionadas' : 'Somente selecionadas'}
                            </button>
                        </div>
                    </div>

                    {onlySelected ? (
                        selectedGrouped.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhuma permissão direta selecionada.
                            </p>
                        ) : (
                            renderList(selectedGrouped, { selectedView: true })
                        )
                    ) : isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando permissões...</span>
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-6 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                            <p>Não foi possível carregar as permissões.</p>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void refetch()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    ) : catalogGrouped.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            {search.trim() || resourceFilter !== 'all'
                                ? 'Nenhuma permissão corresponde aos filtros informados.'
                                : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                        </p>
                    ) : (
                        <>
                            <PermissionResourceChips
                                resources={resources}
                                activeResource={resourceFilter}
                                onResourceChange={(resource) => {
                                    setResourceFilter(resource);
                                    setPage(1);
                                }}
                                selectedCountByResource={selectedCountByResource}
                            />
                            {renderList(catalogGrouped, { selectedView: false })}
                            {meta && (
                                <PermissionCatalogPagination
                                    page={meta.page}
                                    limit={meta.limit}
                                    total={meta.total}
                                    totalPages={meta.totalPages}
                                    onPageChange={setPage}
                                    disabled={isFetching}
                                />
                            )}
                        </>
                    )}
                </div>
            )}

            {templateModalOpen && (
                <PermissionTemplateApplyModal
                    open
                    mode="user"
                    canManagePermission={can}
                    onClose={() => setTemplateModalOpen(false)}
                    onApply={(permissions) => {
                        registerKnown(permissions);
                        field.onChange(permissions.map((permission) => permission.id));
                        addToast({
                            variant: 'success',
                            title: 'Modelo aplicado',
                            description: `${permissions.length} ${permissions.length === 1 ? 'permissão copiada' : 'permissões copiadas'} para as permissões iniciais.`,
                        });
                    }}
                />
            )}
        </div>
    );
}
