import type { ApiPermission, PermissionResourceCount } from '@/features/permissions/types';
import {
    extractPermissionResource,
    groupPermissionsByResource,
} from '@/features/permissions/utils/permissionUtils';
import { PermissionCatalogPagination } from '@/features/permissions/components/PermissionCatalogPagination';
import { PermissionResourceChips } from '@/features/permissions/components/PermissionResourceChips';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import type { PaginationMeta } from '@/shared/types/pagination';
import { cn } from '@/shared/utils/cn';
import { ListChecks, Loader2, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';

interface DepartmentPermissionsSelectorProps {
    canViewPermissions: boolean;
    can: (permissionCode: string) => boolean;
    searchInput: string;
    onSearchChange: (value: string) => void;
    optionPermissions: readonly ApiPermission[];
    meta?: PaginationMeta;
    resources: readonly PermissionResourceCount[];
    resourceFilter: string;
    onResourceFilterChange: (resource: string) => void;
    onPageChange: (page: number) => void;
    isLoading: boolean;
    isFetching: boolean;
    isError?: boolean;
    errorMessage?: string;
    onRetry?: () => void;
    selectedPermissionIds: readonly string[];
    selectedPermissions: readonly ApiPermission[];
    onTogglePermission: (permissionId: string) => void;
    onToggleResourceGroup: (permissions: readonly ApiPermission[]) => void;
    onApplyTemplate?: () => void;
    embedded?: boolean;
}

export function DepartmentPermissionsSelector({
    canViewPermissions,
    can,
    searchInput,
    onSearchChange,
    optionPermissions,
    meta,
    resources,
    resourceFilter,
    onResourceFilterChange,
    onPageChange,
    isLoading,
    isFetching,
    isError = false,
    errorMessage,
    onRetry,
    selectedPermissionIds,
    selectedPermissions,
    onTogglePermission,
    onToggleResourceGroup,
    onApplyTemplate,
    embedded = false,
}: DepartmentPermissionsSelectorProps) {
    const [onlySelected, setOnlySelected] = useState(false);

    const selectedSet = useMemo(() => new Set(selectedPermissionIds), [selectedPermissionIds]);
    const groupedPermissions = useMemo(
        () => groupPermissionsByResource(optionPermissions),
        [optionPermissions],
    );
    const selectedGroupedPermissions = useMemo(
        () => groupPermissionsByResource(selectedPermissions),
        [selectedPermissions],
    );
    const selectedCountByResource = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const permission of selectedPermissions) {
            const resource = extractPermissionResource(permission.code);
            counts[resource] = (counts[resource] ?? 0) + 1;
        }
        return counts;
    }, [selectedPermissions]);
    const resourceTotals = useMemo(() => {
        const totals: Record<string, number> = {};
        for (const item of resources) {
            totals[item.resource] = item.total;
        }
        return totals;
    }, [resources]);

    const renderGroup = (
        resource: string,
        visiblePerms: readonly ApiPermission[],
        options: { selectedView: boolean },
    ) => {
        const totalInResource = options.selectedView
            ? visiblePerms.length
            : (resourceTotals[resource] ?? visiblePerms.length);
        const selectedInGroup = options.selectedView
            ? visiblePerms.length
            : (selectedCountByResource[resource] ??
              visiblePerms.filter((p) => selectedSet.has(p.id)).length);
        const manageable = visiblePerms.filter((p) => can(p.code));
        const allManageableSelected =
            manageable.length > 0 && manageable.every((p) => selectedSet.has(p.id));
        const pageHasAllResource = visiblePerms.length >= totalInResource;
        const fullySelected = options.selectedView
            ? true
            : allManageableSelected && pageHasAllResource;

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
                            {selectedInGroup}/{totalInResource}
                        </span>
                    </div>
                    {manageable.length > 0 && (
                        <button
                            type="button"
                            onClick={() => onToggleResourceGroup(visiblePerms)}
                            title={
                                pageHasAllResource
                                    ? undefined
                                    : 'Aplica a ação somente às permissões exibidas nesta página.'
                            }
                            className="cursor-pointer text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                        >
                            {fullySelected
                                ? pageHasAllResource
                                    ? 'Desmarcar grupo'
                                    : 'Desmarcar exibidas'
                                : pageHasAllResource
                                  ? 'Selecionar grupo'
                                  : 'Selecionar exibidas'}
                        </button>
                    )}
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {visiblePerms.map((perm) => {
                        const checked = selectedSet.has(perm.id);
                        const canToggle = can(perm.code);

                        return (
                            <div
                                key={perm.id}
                                className={cn(
                                    'flex items-center justify-between gap-4 px-4 py-3 transition-colors',
                                    checked && 'bg-brand-50/40 dark:bg-brand-500/10',
                                )}
                            >
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                            {perm.code}
                                        </code>
                                        {!canToggle && (
                                            <Lock
                                                className="h-3 w-3 shrink-0 text-slate-400"
                                                aria-label="Você não possui esta permissão para alterá-la"
                                            />
                                        )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                        {perm.description}
                                    </p>
                                </div>

                                <Switch
                                    checked={checked}
                                    disabled={!canToggle}
                                    onChange={() => onTogglePermission(perm.id)}
                                    ariaLabel={`Vincular permissão ${perm.code}`}
                                />
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div
            className={cn(
                'space-y-4 p-5 sm:p-6',
                !embedded && 'border-t border-slate-200 dark:border-slate-800',
            )}
        >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {embedded ? 'Permissões do departamento' : '02. Permissões do departamento'}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Usuários vinculados a este departamento herdam automaticamente as permissões
                        selecionadas.
                    </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {onApplyTemplate && (
                        <button
                            type="button"
                            onClick={onApplyTemplate}
                            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-2.5 text-xs font-medium text-brand-800 transition-colors hover:bg-brand-50 dark:border-brand-500/40 dark:bg-slate-900 dark:text-brand-200 dark:hover:bg-brand-500/15"
                        >
                            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                            Aplicar modelo
                        </button>
                    )}
                    <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300">
                        {selectedPermissionIds.length} selecionada
                        {selectedPermissionIds.length === 1 ? '' : 's'}
                    </span>
                </div>
            </div>

            {!canViewPermissions ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                        Você não possui a permissão{' '}
                        <code className="font-mono">permissions:show</code> para listar o catálogo.
                        Ao salvar, as permissões já vinculadas a este departamento serão preservadas
                        intactas.
                    </span>
                </div>
            ) : isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando permissões...</span>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                            {onlySelected ? (
                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Exibindo todas as permissões já selecionadas, inclusive as que
                                    não estão na página ou no filtro atual.
                                </p>
                            ) : (
                                <SearchInput
                                    surface="subtle"
                                    loading={isFetching && !isLoading}
                                    value={searchInput}
                                    onChange={(e) => onSearchChange(e.target.value)}
                                    placeholder="Buscar por código ou descrição..."
                                    aria-label="Buscar permissões por código ou descrição"
                                />
                            )}
                        </div>
                        <button
                            type="button"
                            aria-pressed={onlySelected}
                            onClick={() => setOnlySelected((prev) => !prev)}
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

                    {onlySelected ? (
                        selectedGroupedPermissions.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhuma permissão selecionada neste departamento.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                {selectedGroupedPermissions.map(([resource, perms]) =>
                                    renderGroup(resource, perms, { selectedView: true }),
                                )}
                            </div>
                        )
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-6 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                            <p>{errorMessage || 'Não foi possível carregar as permissões.'}</p>
                            {onRetry && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={onRetry}
                                >
                                    Tentar novamente
                                </Button>
                            )}
                        </div>
                    ) : (
                        <>
                            <PermissionResourceChips
                                resources={resources}
                                activeResource={resourceFilter}
                                onResourceChange={onResourceFilterChange}
                                selectedCountByResource={selectedCountByResource}
                            />

                            {groupedPermissions.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    {searchInput.trim() || resourceFilter !== 'all'
                                        ? 'Nenhuma permissão corresponde aos filtros informados.'
                                        : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                                </p>
                            ) : (
                                <div className="space-y-4">
                                    {groupedPermissions.map(([resource, visiblePerms]) =>
                                        renderGroup(resource, visiblePerms, { selectedView: false }),
                                    )}
                                </div>
                            )}

                            {meta && (
                                <PermissionCatalogPagination
                                    page={meta.page}
                                    limit={meta.limit}
                                    total={meta.total}
                                    totalPages={meta.totalPages}
                                    onPageChange={onPageChange}
                                    disabled={isFetching}
                                />
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
