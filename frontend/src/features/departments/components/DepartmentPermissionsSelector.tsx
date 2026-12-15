import type { ApiPermission } from '@/features/permissions/types';
import { groupPermissionsByResource } from '@/features/permissions/utils/permissionUtils';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { Loader2, Lock } from 'lucide-react';
import { useMemo } from 'react';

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
}: DepartmentPermissionsSelectorProps) {
    const selectedSet = useMemo(() => new Set(selectedPermissionIds), [selectedPermissionIds]);
    const groupedPermissions = useMemo(
        () => groupPermissionsByResource(optionPermissions),
        [optionPermissions],
    );

    return (
        <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        02. Permissões do departamento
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
                    <SearchInput
                        surface="subtle"
                        loading={isFetching && !isLoading}
                        value={searchInput}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder="Buscar por código (ex.: users, departments:create)..."
                        aria-label="Buscar permissões por código"
                    />

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Exibindo até 30 resultados por busca. Digite um prefixo ou código para
                        localizar permissões específicas.
                    </p>

                    {groupedPermissions.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                            {debouncedSearch
                                ? 'Nenhuma permissão corresponde ao código informado.'
                                : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                        </p>
                    ) : (
                        <div className="space-y-4">
                            {groupedPermissions.map(([resource, perms]) => {
                                const manageable = perms.filter((p) => can(p.code));
                                const allManageableSelected =
                                    manageable.length > 0 &&
                                    manageable.every((p) => selectedSet.has(p.id));

                                return (
                                    <div
                                        key={resource}
                                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                                    >
                                        <div className="flex items-center justify-between gap-2 bg-slate-50/90 px-4 py-2.5 border-b border-slate-200 dark:bg-slate-950/60 dark:border-slate-800">
                                            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                {resource}
                                            </span>
                                            {manageable.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => onToggleResourceGroup(perms)}
                                                    className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                                >
                                                    {allManageableSelected
                                                        ? 'Desmarcar grupo'
                                                        : 'Selecionar grupo'}
                                                </button>
                                            )}
                                        </div>

                                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                            {perms.map((perm) => {
                                                const checked = selectedSet.has(perm.id);
                                                const canToggle = can(perm.code);

                                                return (
                                                    <div
                                                        key={perm.id}
                                                        className="flex items-center justify-between gap-4 px-4 py-3"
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
