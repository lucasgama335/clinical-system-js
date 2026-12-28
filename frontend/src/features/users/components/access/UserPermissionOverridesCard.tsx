import {
    permissionKeys,
    usePermissionCatalog,
} from '@/features/permissions/api/permissionsQueries';
import { PermissionCatalogPagination } from '@/features/permissions/components/PermissionCatalogPagination';
import { PermissionResourceChips } from '@/features/permissions/components/PermissionResourceChips';
import { PermissionTemplateApplyModal } from '@/features/permissions/components/PermissionTemplateApplyModal';
import type { ApiPermission, PaginatedPermissionsCatalogResponse } from '@/features/permissions/types';
import {
    extractPermissionResource,
    groupPermissionsByResource,
} from '@/features/permissions/utils/permissionUtils';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ListChecks, Loader2, RotateCcw, Save, ShieldOff } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    useSetUserDeniedPermissions,
    useSetUserDirectPermissions,
} from '@/features/users/api/usersQueries';
import type { UserAccessOverview } from '@/features/users/types';
import { stringSetsAreEqual } from '@/features/users/utils/userHelpers';

type PermissionOverrideMode = 'inherit' | 'grant' | 'deny';
type PermissionViewMode = 'catalog' | 'configured';

const OVERRIDE_OPTIONS: readonly { id: PermissionOverrideMode; label: string }[] = [
    { id: 'inherit', label: 'Padrão' },
    { id: 'grant', label: 'Permitir' },
    { id: 'deny', label: 'Bloquear' },
];

const CATALOG_PAGE_LIMIT = 25;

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
    const addToast = useAppStore((s) => s.addToast);
    const queryClient = useQueryClient();

    const setDirectMutation = useSetUserDirectPermissions();
    const setDeniedMutation = useSetUserDeniedPermissions();

    const [permSearch, setPermSearch] = useState('');
    const debouncedPermSearch = useDebounce(permSearch.trim(), 250);
    const [resourceFilter, setResourceFilter] = useState('all');
    const [catalogPage, setCatalogPage] = useState(1);
    const [viewMode, setViewMode] = useState<PermissionViewMode>('catalog');
    const [draftOverrides, setDraftOverrides] = useState<{
        direct: string[];
        denied: string[];
    } | null>(null);
    const [extraKnownPermissions, setExtraKnownPermissions] = useState<ApiPermission[]>([]);
    const [templateModalOpen, setTemplateModalOpen] = useState(false);

    const effectiveViewMode: PermissionViewMode = canViewPermissions ? viewMode : 'configured';

    const {
        data: catalogData,
        isLoading: loadingPermissions,
        isFetching: fetchingPermissions,
        isError: catalogError,
        error: catalogErrorObj,
        refetch: refetchCatalog,
    } = usePermissionCatalog(
        {
            page: catalogPage,
            limit: CATALOG_PAGE_LIMIT,
            search: debouncedPermSearch,
            resource: resourceFilter === 'all' ? undefined : resourceFilter,
        },
        canViewPermissions && effectiveViewMode === 'catalog',
    );
    const optionPermissions = useMemo(
        () => catalogData?.permissions ?? [],
        [catalogData?.permissions],
    );
    const catalogMeta = catalogData?.meta;
    const catalogResources = useMemo(
        () => catalogData?.resources ?? [],
        [catalogData?.resources],
    );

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

    const knownPermissionsById = useMemo(() => {
        const byId = new Map<string, ApiPermission>();
        const cachedCatalogQueries = queryClient.getQueriesData<PaginatedPermissionsCatalogResponse>({
            queryKey: permissionKeys.catalogAll(),
        });

        for (const [, pageData] of cachedCatalogQueries) {
            for (const permission of pageData?.permissions ?? []) {
                byId.set(permission.id, permission);
            }
        }
        for (const list of [
            optionPermissions,
            extraKnownPermissions,
            access.directPermissions,
            access.departmentPermissions,
            access.deniedPermissions,
            access.effectivePermissions,
        ]) {
            for (const permission of list) {
                byId.set(permission.id, permission);
            }
        }
        return byId;
    }, [
        access.departmentPermissions,
        access.deniedPermissions,
        access.directPermissions,
        access.effectivePermissions,
        extraKnownPermissions,
        optionPermissions,
        queryClient,
    ]);

    const configuredPermissions = useMemo(() => {
        const ids = new Set<string>([
            ...selectedDirectIds,
            ...selectedDeniedIds,
            ...access.departmentPermissions.map((p) => p.id),
        ]);
        return Array.from(ids)
            .map((id) => knownPermissionsById.get(id))
            .filter((permission): permission is ApiPermission => Boolean(permission))
            .sort((a, b) => a.code.localeCompare(b.code));
    }, [
        access.departmentPermissions,
        knownPermissionsById,
        selectedDeniedIds,
        selectedDirectIds,
    ]);

    const configuredGroupedPermissions = useMemo(
        () => groupPermissionsByResource(configuredPermissions),
        [configuredPermissions],
    );
    const catalogGroupedPermissions = useMemo(
        () => groupPermissionsByResource(optionPermissions),
        [optionPermissions],
    );

    const configuredCountByResource = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const permission of configuredPermissions) {
            const resource = extractPermissionResource(permission.code);
            counts[resource] = (counts[resource] ?? 0) + 1;
        }
        return counts;
    }, [configuredPermissions]);

    const catalogResourceTotals = useMemo(() => {
        const totals: Record<string, number> = {};
        for (const item of catalogResources) {
            totals[item.resource] = item.total;
        }
        return totals;
    }, [catalogResources]);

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

    const handleApplyTemplate = (permissions: ApiPermission[]) => {
        const directIds = permissions.map((permission) => permission.id);
        const directSet = new Set(directIds);
        const nextDenied = selectedDeniedIds.filter((id) => !directSet.has(id));

        setExtraKnownPermissions((current) => {
            const byId = new Map(current.map((permission) => [permission.id, permission]));
            for (const permission of permissions) {
                byId.set(permission.id, permission);
            }
            return Array.from(byId.values());
        });
        setDraftOverrides({ direct: directIds, denied: nextDenied });
        addToast({
            variant: 'success',
            title: 'Modelo aplicado',
            description: `${permissions.length} ${permissions.length === 1 ? 'permissão copiada' : 'permissões copiadas'} para Permitir. Salve para confirmar.`,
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

    const renderPermissionRow = (perm: ApiPermission) => {
        const isDenied = selectedDeniedSet.has(perm.id);
        const isDirect = !isDenied && selectedDirectSet.has(perm.id);
        const isInherited = departmentPermissionIdSet.has(perm.id);

        const currentMode: PermissionOverrideMode = isDenied
            ? 'deny'
            : isDirect
              ? 'grant'
              : 'inherit';

        const effectiveActive =
            isTargetSuperAdmin || (!isDenied && (isDirect || isInherited));

        const canTogglePerm = canManageTarget && can(perm.code) && !isSaving;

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
                                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Ativa
                            </span>
                        ) : isDenied ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                                <ShieldOff className="h-3 w-3 shrink-0" aria-hidden="true" />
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
                    className="inline-flex shrink-0 self-start rounded-lg bg-slate-100 p-0.5 sm:self-auto dark:bg-slate-800"
                >
                    {OVERRIDE_OPTIONS.map((opt) => {
                        const selected = currentMode === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                disabled={!canTogglePerm}
                                aria-pressed={selected}
                                onClick={() => setPermissionMode(perm.id, opt.id)}
                                className={cn(
                                    'min-h-8 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                                    selected
                                        ? opt.id === 'deny'
                                            ? 'bg-red-600 text-white shadow-xs'
                                            : opt.id === 'grant'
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
    };

    return (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="space-y-4 p-5 sm:p-6">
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
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {canManageTarget && canViewPermissions && (
                            <button
                                type="button"
                                onClick={() => setTemplateModalOpen(true)}
                                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-2.5 text-xs font-medium text-brand-800 transition-colors hover:bg-brand-50 dark:border-brand-500/40 dark:bg-slate-900 dark:text-brand-200 dark:hover:bg-brand-500/15"
                            >
                                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                                Aplicar modelo
                            </button>
                        )}
                        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                            {access.effectivePermissions.length} efetiva
                            {access.effectivePermissions.length === 1 ? '' : 's'}
                        </span>
                    </div>
                </div>

                {canViewPermissions && effectiveViewMode === 'catalog' && loadingPermissions ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando permissões...</span>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {canViewPermissions ? (
                            <div
                                role="group"
                                aria-label="Visão das permissões do usuário"
                                className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950"
                            >
                                <button
                                    type="button"
                                    aria-pressed={effectiveViewMode === 'catalog'}
                                    onClick={() => setViewMode('catalog')}
                                    className={cn(
                                        'min-h-8.5 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors',
                                        effectiveViewMode === 'catalog'
                                            ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    Catálogo completo
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={effectiveViewMode === 'configured'}
                                    onClick={() => setViewMode('configured')}
                                    className={cn(
                                        'min-h-8.5 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors',
                                        effectiveViewMode === 'configured'
                                            ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    Com vínculo ou exceção ({configuredPermissions.length})
                                </button>
                            </div>
                        ) : (
                            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                Você não possui a permissão{' '}
                                <code className="font-mono">permissions:show</code>. Exibindo apenas
                                permissões com vínculo ou exceção já conhecidas.
                            </p>
                        )}

                        {effectiveViewMode === 'catalog' ? (
                            <>
                                <SearchInput
                                    surface="subtle"
                                    loading={fetchingPermissions && !loadingPermissions}
                                    value={permSearch}
                                    onChange={(e) => {
                                        setPermSearch(e.target.value);
                                        setCatalogPage(1);
                                    }}
                                    placeholder="Buscar por código ou descrição..."
                                    aria-label="Buscar permissões do usuário"
                                />

                                <PermissionResourceChips
                                    resources={catalogResources}
                                    activeResource={resourceFilter}
                                    onResourceChange={(resource) => {
                                        setResourceFilter(resource);
                                        setCatalogPage(1);
                                    }}
                                    selectedCountByResource={configuredCountByResource}
                                />

                                {catalogError ? (
                                    <div className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50/70 px-4 py-6 text-center text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                                        <p>
                                            {getApiErrorMessage(
                                                catalogErrorObj,
                                                'Não foi possível carregar as permissões.',
                                            )}
                                        </p>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => void refetchCatalog()}
                                        >
                                            Tentar novamente
                                        </Button>
                                    </div>
                                ) : catalogGroupedPermissions.length === 0 ? (
                                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                        {permSearch.trim() || resourceFilter !== 'all'
                                            ? 'Nenhuma permissão corresponde aos filtros informados.'
                                            : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                                    </p>
                                ) : (
                                    <div className="space-y-4">
                                        {catalogGroupedPermissions.map(([resource, perms]) => (
                                            <div
                                                key={resource}
                                                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                                            >
                                                <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                                                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                        {resource}
                                                    </span>
                                                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                                        {configuredCountByResource[resource] ?? 0}/
                                                        {catalogResourceTotals[resource] ?? perms.length}
                                                    </span>
                                                </div>

                                                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                                    {perms.map(renderPermissionRow)}
                                                </div>
                                            </div>
                                        ))}

                                        {catalogMeta && (
                                            <PermissionCatalogPagination
                                                page={catalogMeta.page}
                                                limit={catalogMeta.limit}
                                                total={catalogMeta.total}
                                                totalPages={catalogMeta.totalPages}
                                                onPageChange={setCatalogPage}
                                                disabled={fetchingPermissions}
                                            />
                                        )}
                                    </div>
                                )}
                            </>
                        ) : configuredGroupedPermissions.length === 0 ? (
                            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                Nenhuma permissão com vínculo ou exceção registrada.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                    Inclui permissões diretas, bloqueadas, herdadas de departamentos
                                    e alterações ainda não salvas, mesmo que estejam fora da página
                                    atual do catálogo.
                                </p>
                                {configuredGroupedPermissions.map(([resource, perms]) => (
                                    <div
                                        key={resource}
                                        className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                                    >
                                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60">
                                            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                {resource}
                                            </span>
                                            <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                {perms.length}
                                            </span>
                                        </div>
                                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                            {perms.map(renderPermissionRow)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {templateModalOpen && (
                <PermissionTemplateApplyModal
                    open
                    mode="user"
                    canManagePermission={can}
                    onClose={() => setTemplateModalOpen(false)}
                    onApply={handleApplyTemplate}
                />
            )}

            {canManageTarget && (
                <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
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
