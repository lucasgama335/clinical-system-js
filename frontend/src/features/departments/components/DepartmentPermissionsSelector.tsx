import type { ApiPermission } from '@/features/permissions/types';
import { groupPermissionsByResource } from '@/features/permissions/utils/permissionUtils';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { cn } from '@/shared/utils/cn';
import { Loader2, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';

interface DepartmentPermissionsSelectorProps {
    canViewPermissions: boolean;
    can: (permissionCode: string) => boolean;
    searchInput: string;
    debouncedSearch: string;
    onSearchChange: (value: string) => void;
    optionPermissions: readonly ApiPermission[];
    isLoading: boolean;
    isFetching: boolean;
    selectedPermissionIds: readonly string[];
    onTogglePermission: (permissionId: string) => void;
    onToggleResourceGroup: (permissions: readonly ApiPermission[]) => void;
    embedded?: boolean;
}

export function DepartmentPermissionsSelector({
    canViewPermissions,
    can,
    searchInput,
    debouncedSearch,
    onSearchChange,
    optionPermissions,
    isLoading,
    isFetching,
    selectedPermissionIds,
    onTogglePermission,
    onToggleResourceGroup,
    embedded = false,
}: DepartmentPermissionsSelectorProps) {
    const [resourceFilter, setResourceFilter] = useState<string>('all');
    const [onlySelected, setOnlySelected] = useState(false);

    const selectedSet = useMemo(() => new Set(selectedPermissionIds), [selectedPermissionIds]);
    const groupedPermissions = useMemo(
        () => groupPermissionsByResource(optionPermissions),
        [optionPermissions],
    );

    const effectiveResourceFilter =
        resourceFilter === 'all' || groupedPermissions.some(([res]) => res === resourceFilter)
            ? resourceFilter
            : 'all';

    const visibleGroups = useMemo(() => {
        return groupedPermissions
            .filter(
                ([resource]) =>
                    effectiveResourceFilter === 'all' || resource === effectiveResourceFilter,
            )
            .map(([resource, perms]) => {
                const visiblePerms = onlySelected
                    ? perms.filter((p) => selectedSet.has(p.id))
                    : perms;
                return { resource, visiblePerms, allPerms: perms };
            })
            .filter((group) => group.visiblePerms.length > 0);
    }, [effectiveResourceFilter, groupedPermissions, onlySelected, selectedSet]);

    return (
        <div
            className={cn(
                'p-5 sm:p-6 space-y-4',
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
                <span className="text-xs font-mono tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                    {selectedPermissionIds.length} selecionada
                    {selectedPermissionIds.length === 1 ? '' : 's'}
                </span>
            </div>

            {!canViewPermissions ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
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
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
                        <div className="flex-1 min-w-0">
                            <SearchInput
                                surface="subtle"
                                loading={isFetching && !isLoading}
                                value={searchInput}
                                onChange={(e) => onSearchChange(e.target.value)}
                                placeholder="Buscar por código (ex.: users, financial, appointments)..."
                                aria-label="Buscar permissões por código"
                            />
                        </div>
                        <button
                            type="button"
                            aria-pressed={onlySelected}
                            onClick={() => setOnlySelected((prev) => !prev)}
                            className={cn(
                                'min-h-10 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                                onlySelected
                                    ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                            )}
                        >
                            {onlySelected ? 'Mostrando selecionadas' : 'Somente selecionadas'}
                        </button>
                    </div>

                    {groupedPermissions.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setResourceFilter('all')}
                                className={cn(
                                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                                    effectiveResourceFilter === 'all'
                                        ? 'border-brand-600 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                Todos ({optionPermissions.length})
                            </button>
                            {groupedPermissions.map(([resource, perms]) => {
                                const selectedInGroup = perms.filter((p) =>
                                    selectedSet.has(p.id),
                                ).length;
                                const isActive = effectiveResourceFilter === resource;
                                return (
                                    <button
                                        key={resource}
                                        type="button"
                                        onClick={() =>
                                            setResourceFilter((prev) =>
                                                prev === resource ? 'all' : resource,
                                            )
                                        }
                                        className={cn(
                                            'rounded-full border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer',
                                            isActive
                                                ? 'border-brand-600 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        {resource}{' '}
                                        <span className="opacity-80">
                                            {selectedInGroup}/{perms.length}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {visibleGroups.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            {onlySelected
                                ? 'Nenhuma permissão selecionada neste filtro.'
                                : debouncedSearch
                                  ? 'Nenhuma permissão corresponde ao código informado.'
                                  : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                        </p>
                    ) : (
                        <div className="space-y-4">
                            {visibleGroups.map(({ resource, visiblePerms, allPerms }) => {
                                const manageable = allPerms.filter((p) => can(p.code));
                                const selectedInGroup = allPerms.filter((p) =>
                                    selectedSet.has(p.id),
                                ).length;
                                const allManageableSelected =
                                    manageable.length > 0 &&
                                    manageable.every((p) => selectedSet.has(p.id));

                                return (
                                    <div
                                        key={resource}
                                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                                    >
                                        <div className="flex items-center justify-between gap-2 bg-slate-50/90 px-4 py-2.5 border-b border-slate-200 dark:bg-slate-950/60 dark:border-slate-800">
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                    {resource}
                                                </span>
                                                <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                    {selectedInGroup}/{allPerms.length}
                                                </span>
                                            </div>
                                            {manageable.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => onToggleResourceGroup(allPerms)}
                                                    className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                                >
                                                    {allManageableSelected
                                                        ? 'Desmarcar grupo'
                                                        : 'Selecionar grupo'}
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
                                                            checked &&
                                                                'bg-brand-50/40 dark:bg-brand-500/10',
                                                        )}
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                                    {perm.code}
                                                                </code>
                                                                {!canToggle && (
                                                                    <Lock
                                                                        className="h-3 w-3 text-slate-400 shrink-0"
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
                                                            onChange={() =>
                                                                onTogglePermission(perm.id)
                                                            }
                                                            ariaLabel={`Vincular permissão ${perm.code}`}
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
