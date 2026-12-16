import { permissionKeys } from '@/features/permissions/api/permissionKeys';
import { usePermissionOptions } from '@/features/permissions/api/permissionsQueries';
import type { ApiPermission } from '@/features/permissions/types';
import { groupPermissionsByResource } from '@/features/permissions/utils/permissionUtils';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, RotateCcw, Save, ShieldOff } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    useSetUserDeniedPermissions,
    useSetUserDirectPermissions,
} from '@/features/users/api/usersQueries';
import type { UserAccessOverview } from '@/features/users/types';
import { stringSetsAreEqual } from '@/features/users/utils/userHelpers';

type PermissionOverrideMode = 'inherit' | 'grant' | 'deny';

const OVERRIDE_OPTIONS: readonly { id: PermissionOverrideMode; label: string }[] = [
    { id: 'inherit', label: 'Padrão' },
    { id: 'grant', label: 'Permitir' },
    { id: 'deny', label: 'Bloquear' },
];

interface UserPermissionOverridesCardProps {
    userId: string;
    access: UserAccessOverview;
    canManageTarget: boolean;
    canViewPermissions: boolean;
    isTargetSuperAdmin: boolean;
    can: (permissionCode: string) => boolean;
}

export function UserPermissionOverridesCard({
    userId,
    access,
    canManageTarget,
    canViewPermissions,
    isTargetSuperAdmin,
    can,
}: UserPermissionOverridesCardProps) {
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);

    const setDirectMutation = useSetUserDirectPermissions();
    const setDeniedMutation = useSetUserDeniedPermissions();

    const [permSearch, setPermSearch] = useState('');
    const debouncedPermSearch = useDebounce(permSearch.trim(), 250);
    const [draftOverrides, setDraftOverrides] = useState<{
        direct: string[];
        denied: string[];
    } | null>(null);

    const {
        data: optionPermissions = [],
        isLoading: loadingPermissions,
        isFetching: fetchingPermissions,
    } = usePermissionOptions(debouncedPermSearch, canViewPermissions);

    const serverDirectIds = useMemo(
        () => access.directPermissions.map((p) => p.id),
        [access.directPermissions],
    );
    const serverDeniedIds = useMemo(
        () => access.deniedPermissions.map((p) => p.id),
        [access.deniedPermissions],
    );
    const departmentPermissionIdSet = useMemo(
        () => new Set(access.departmentPermissions.map((p) => p.id)),
        [access.departmentPermissions],
    );

    const selectedDirectIds = draftOverrides?.direct ?? serverDirectIds;
    const selectedDeniedIds = draftOverrides?.denied ?? serverDeniedIds;

    const selectedDirectSet = useMemo(() => new Set(selectedDirectIds), [selectedDirectIds]);
    const selectedDeniedSet = useMemo(() => new Set(selectedDeniedIds), [selectedDeniedIds]);

    const isDirty =
        draftOverrides !== null &&
        (!stringSetsAreEqual(draftOverrides.direct, serverDirectIds) ||
            !stringSetsAreEqual(draftOverrides.denied, serverDeniedIds));

    // Preserva permissões já vinculadas ou com override recém-aplicado durante buscas filtradas
    const displayPermissions = useMemo(() => {
        const byId = new Map<string, ApiPermission>();
        const cachedQueries = queryClient.getQueriesData<ApiPermission[]>({
            queryKey: [...permissionKeys.all, 'options'],
        });

        for (const [, cachedList] of cachedQueries) {
            for (const perm of cachedList ?? []) {
                if (selectedDirectSet.has(perm.id) || selectedDeniedSet.has(perm.id)) {
                    byId.set(perm.id, perm);
                }
            }
        }
        for (const p of access.directPermissions) byId.set(p.id, p);
        for (const p of access.departmentPermissions) byId.set(p.id, p);
        for (const p of access.deniedPermissions) byId.set(p.id, p);
        for (const p of access.effectivePermissions) byId.set(p.id, p);
        for (const p of optionPermissions) byId.set(p.id, p);

        const query = debouncedPermSearch.toLowerCase();
        const list = Array.from(byId.values()).filter((perm) => {
            if (selectedDirectSet.has(perm.id) || selectedDeniedSet.has(perm.id)) return true;
            if (!query) return true;
            return (
                perm.code.toLowerCase().includes(query) ||
                perm.description.toLowerCase().includes(query)
            );
        });

        return list.sort((a, b) => a.code.localeCompare(b.code));
    }, [
        queryClient,
        access,
        optionPermissions,
        debouncedPermSearch,
        selectedDirectSet,
        selectedDeniedSet,
    ]);

    const groupedPermissions = useMemo(
        () => groupPermissionsByResource(displayPermissions),
        [displayPermissions],
    );

    const setPermissionMode = (permId: string, mode: PermissionOverrideMode) => {
        const nextDirect = new Set(selectedDirectIds);
        const nextDenied = new Set(selectedDeniedIds);

        if (mode === 'grant') {
            nextDirect.add(permId);
            nextDenied.delete(permId);
        } else if (mode === 'deny') {
            nextDenied.add(permId);
            nextDirect.delete(permId);
        } else {
            nextDirect.delete(permId);
            nextDenied.delete(permId);
        }

        setDraftOverrides({
            direct: Array.from(nextDirect),
            denied: Array.from(nextDenied),
        });
    };

    const handleSave = async () => {
        const directChanged = !stringSetsAreEqual(selectedDirectIds, serverDirectIds);
        const deniedChanged = !stringSetsAreEqual(selectedDeniedIds, serverDeniedIds);

        try {
            if (directChanged) {
                await setDirectMutation.mutateAsync({
                    id: userId,
                    permissions: selectedDirectIds,
                });
            }
            if (deniedChanged) {
                await setDeniedMutation.mutateAsync({
                    id: userId,
                    permissions: selectedDeniedIds,
                });
            }
            setDraftOverrides(null);
            addToast({
                variant: 'success',
                title: 'Exceções de permissão salvas',
                description: 'O cache de permissões efetivas do usuário foi atualizado.',
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar as permissões',
                description: getApiErrorMessage(err),
            });
        }
    };

    const isSaving = setDirectMutation.isPending || setDeniedMutation.isPending;

    return (
        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            03. Permissões individuais e exceções
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Use <strong>Padrão</strong> para seguir a herança dos departamentos,{' '}
                            <strong>Permitir</strong> para conceder acesso extra ou{' '}
                            <strong>Bloquear</strong> para negar explicitamente.
                        </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                        {access.effectivePermissions.length} efetiva
                        {access.effectivePermissions.length === 1 ? '' : 's'}
                    </span>
                </div>

                {loadingPermissions && canViewPermissions ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando permissões...</span>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <SearchInput
                            surface="subtle"
                            loading={fetchingPermissions && !loadingPermissions}
                            value={permSearch}
                            onChange={(e) => setPermSearch(e.target.value)}
                            placeholder="Buscar por código (ex.: users, departments:create)..."
                            aria-label="Buscar permissões do usuário"
                        />

                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Exibindo até 30 resultados por busca. Itens já vinculados ou com exceção
                            ativa permanecem visíveis.
                        </p>

                        {groupedPermissions.length === 0 ? (
                            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                Nenhuma permissão corresponde à busca informada.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                {groupedPermissions.map(([resource, perms]) => (
                                    <div
                                        key={resource}
                                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                                    >
                                        <div className="bg-slate-50/90 px-4 py-2 border-b border-slate-200 dark:bg-slate-950/60 dark:border-slate-800">
                                            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                {resource}
                                            </span>
                                        </div>

                                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                            {perms.map((perm) => {
                                                const isDenied = selectedDeniedSet.has(perm.id);
                                                const isDirect =
                                                    !isDenied && selectedDirectSet.has(perm.id);
                                                const isInherited = departmentPermissionIdSet.has(
                                                    perm.id,
                                                );

                                                const currentMode: PermissionOverrideMode = isDenied
                                                    ? 'deny'
                                                    : isDirect
                                                      ? 'grant'
                                                      : 'inherit';

                                                const effectiveActive =
                                                    isTargetSuperAdmin ||
                                                    (!isDenied && (isDirect || isInherited));

                                                const canTogglePerm =
                                                    canManageTarget && can(perm.code) && !isSaving;

                                                return (
                                                    <div
                                                        key={perm.id}
                                                        className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                                    {perm.code}
                                                                </code>
                                                                {isInherited && (
                                                                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                                        Depto
                                                                    </span>
                                                                )}
                                                                {effectiveActive ? (
                                                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                                                        <CheckCircle2
                                                                            className="h-3 w-3 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        Ativa
                                                                    </span>
                                                                ) : isDenied ? (
                                                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                                                                        <ShieldOff
                                                                            className="h-3 w-3 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        Bloqueada
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                                {perm.description}
                                                            </p>
                                                        </div>

                                                        <div
                                                            role="group"
                                                            aria-label={`Regra para ${perm.code}`}
                                                            className="inline-flex self-start sm:self-auto shrink-0 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
                                                        >
                                                            {OVERRIDE_OPTIONS.map((opt) => {
                                                                const selected =
                                                                    currentMode === opt.id;
                                                                return (
                                                                    <button
                                                                        key={opt.id}
                                                                        type="button"
                                                                        disabled={!canTogglePerm}
                                                                        aria-pressed={selected}
                                                                        onClick={() =>
                                                                            setPermissionMode(
                                                                                perm.id,
                                                                                opt.id,
                                                                            )
                                                                        }
                                                                        className={cn(
                                                                            'min-h-8 rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
                                                                            selected
                                                                                ? opt.id === 'deny'
                                                                                    ? 'bg-red-600 text-white shadow-xs'
                                                                                    : opt.id ===
                                                                                        'grant'
                                                                                      ? 'bg-brand-700 text-brand-fg shadow-xs dark:bg-brand-600'
                                                                                      : 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                                                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                                                        )}
                                                                    >
                                                                        {opt.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {canManageTarget && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isDirty
                            ? 'Existem alterações de exceções não salvas.'
                            : 'Exceções sincronizadas com o servidor.'}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!isDirty || isSaving}
                            onClick={() => setDraftOverrides(null)}
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Descartar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={!isDirty}
                            loading={isSaving}
                            onClick={() => void handleSave()}
                            leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Salvar permissões
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
