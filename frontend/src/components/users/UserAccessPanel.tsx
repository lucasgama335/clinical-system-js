import { useCurrentUser, useMyPermissions } from '@/hooks/useAuthQueries';
import { useDepartmentOptions, type ApiDepartment } from '@/hooks/useDepartmentsQueries';
import { usePermissionOptions, type ApiPermission } from '@/hooks/usePermissionsQueries';
import {
    useSetUserDeniedPermissions,
    useSetUserDepartments,
    useSetUserDirectPermissions,
    useUserAccess,
} from '@/hooks/useUsersQueries';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/useAppStore';
import {
    Building2,
    CheckCircle2,
    Loader2,
    Lock,
    RotateCcw,
    Save,
    Search,
    ShieldAlert,
    ShieldCheck,
    ShieldOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';

type PermissionOverrideMode = 'inherit' | 'grant' | 'deny';

interface UserAccessPanelProps {
    userId: string;
}

function extractResource(code: string): string {
    const [resource] = code.split(':');
    return resource || 'geral';
}

function setsAreEqual(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    const setB = new Set(b);
    return a.every((item) => setB.has(item));
}

export function UserAccessPanel({ userId }: UserAccessPanelProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can('*'));
    const canViewAccess = can('user-access:show');
    const canViewDepartments = can('departments:show');
    const canViewPermissions = can('permissions:show');

    const {
        data: access,
        isLoading: loadingAccess,
        isError: accessError,
        error: accessErrorObj,
        refetch,
    } = useUserAccess(userId, canViewAccess);

    const [deptSearch, setDeptSearch] = useState('');
    const [debouncedDeptSearch, setDebouncedDeptSearch] = useState('');

    const [permSearch, setPermSearch] = useState('');
    const [debouncedPermSearch, setDebouncedPermSearch] = useState('');

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedDeptSearch(deptSearch.trim());
        }, 250);
        return () => window.clearTimeout(timer);
    }, [deptSearch]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedPermSearch(permSearch.trim());
        }, 250);
        return () => window.clearTimeout(timer);
    }, [permSearch]);

    const {
        data: optionDepartments = [],
        isLoading: loadingDepartments,
        isFetching: fetchingDepartments,
    } = useDepartmentOptions(debouncedDeptSearch, canViewAccess && canViewDepartments);

    const {
        data: optionPermissions = [],
        isLoading: loadingPermissions,
        isFetching: fetchingPermissions,
    } = usePermissionOptions(debouncedPermSearch, canViewAccess && canViewPermissions);

    const setDepartmentsMutation = useSetUserDepartments();
    const setDirectMutation = useSetUserDirectPermissions();
    const setDeniedMutation = useSetUserDeniedPermissions();

    const [draftDepartments, setDraftDepartments] = useState<string[] | null>(null);
    const [draftOverrides, setDraftOverrides] = useState<{
        direct: string[];
        denied: string[];
    } | null>(null);

    const serverDepartmentIds = useMemo(
        () => (access?.departments ?? []).map((d) => d.id),
        [access?.departments],
    );
    const serverDirectIds = useMemo(
        () => (access?.directPermissions ?? []).map((p) => p.id),
        [access?.directPermissions],
    );
    const serverDeniedIds = useMemo(
        () => (access?.deniedPermissions ?? []).map((p) => p.id),
        [access?.deniedPermissions],
    );
    const departmentPermissionIdSet = useMemo(
        () => new Set((access?.departmentPermissions ?? []).map((p) => p.id)),
        [access?.departmentPermissions],
    );

    const selectedDepartmentIds = draftDepartments ?? serverDepartmentIds;
    const selectedDirectIds = draftOverrides?.direct ?? serverDirectIds;
    const selectedDeniedIds = draftOverrides?.denied ?? serverDeniedIds;

    const selectedDepartmentSet = useMemo(
        () => new Set(selectedDepartmentIds),
        [selectedDepartmentIds],
    );
    const selectedDirectSet = useMemo(() => new Set(selectedDirectIds), [selectedDirectIds]);
    const selectedDeniedSet = useMemo(() => new Set(selectedDeniedIds), [selectedDeniedIds]);

    const isSelf = currentUser?.id === userId;
    const isTargetSuperAdmin = Boolean(access?.isSuperUser);
    const canManageTarget =
        can('user-access:manage') &&
        (!isSelf || isActorSuperAdmin) &&
        (!isTargetSuperAdmin || isActorSuperAdmin);

    const departmentsDirty =
        draftDepartments !== null && !setsAreEqual(draftDepartments, serverDepartmentIds);
    const permissionsDirty =
        draftOverrides !== null &&
        (!setsAreEqual(draftOverrides.direct, serverDirectIds) ||
            !setsAreEqual(draftOverrides.denied, serverDeniedIds));

    // Preserva departamentos já vinculados ou selecionados mesmo durante buscas
    const displayDepartments = useMemo(() => {
        const byId = new Map<string, ApiDepartment>();
        for (const d of access?.departments ?? []) {
            byId.set(d.id, d);
        }
        for (const d of optionDepartments) {
            byId.set(d.id, d);
        }

        const query = debouncedDeptSearch.toLowerCase();
        const list = Array.from(byId.values()).filter((dept) => {
            if (selectedDepartmentSet.has(dept.id)) return true;
            if (!query) return true;
            return (
                dept.name.toLowerCase().includes(query) ||
                (dept.description ?? '').toLowerCase().includes(query)
            );
        });

        return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [optionDepartments, access?.departments, debouncedDeptSearch, selectedDepartmentSet]);

    // Preserva permissões já vinculadas ou com override ativo mesmo durante buscas
    const displayPermissions = useMemo(() => {
        const byId = new Map<string, ApiPermission>();
        for (const p of access?.directPermissions ?? []) byId.set(p.id, p);
        for (const p of access?.departmentPermissions ?? []) byId.set(p.id, p);
        for (const p of access?.deniedPermissions ?? []) byId.set(p.id, p);
        for (const p of access?.effectivePermissions ?? []) byId.set(p.id, p);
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
    }, [optionPermissions, access, debouncedPermSearch, selectedDirectSet, selectedDeniedSet]);

    const groupedPermissions = useMemo(() => {
        const map = new Map<string, ApiPermission[]>();
        for (const perm of displayPermissions) {
            const resource = extractResource(perm.code);
            const list = map.get(resource) ?? [];
            list.push(perm);
            map.set(resource, list);
        }

        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [displayPermissions]);

    const toggleDepartment = (deptId: string) => {
        const next = new Set(selectedDepartmentIds);
        if (next.has(deptId)) {
            next.delete(deptId);
        } else {
            next.add(deptId);
        }
        setDraftDepartments(Array.from(next));
    };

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

    const handleSaveDepartments = async () => {
        try {
            await setDepartmentsMutation.mutateAsync({
                id: userId,
                departments: selectedDepartmentIds,
            });
            setDraftDepartments(null);
            addToast({
                variant: 'success',
                title: 'Departamentos atualizados',
                description: 'Os vínculos e permissões herdadas do usuário foram recalculados.',
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar os departamentos',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleSavePermissionOverrides = async () => {
        const directChanged = !setsAreEqual(selectedDirectIds, serverDirectIds);
        const deniedChanged = !setsAreEqual(selectedDeniedIds, serverDeniedIds);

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

    if (!canViewAccess) return null;

    if (loadingAccess) {
        return (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando departamentos e permissões do usuário...</span>
                </div>
            </section>
        );
    }

    if (accessError || !access) {
        return (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Não foi possível carregar o controle de acessos</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                    {getApiErrorMessage(accessErrorObj)}
                </p>
                <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </section>
        );
    }

    const restrictionReason = !can('user-access:manage')
        ? 'Visualização somente leitura. Você precisa da permissão user-access:manage para alterar vínculos e exceções.'
        : isSelf && !isActorSuperAdmin
          ? 'Por segurança, você não pode alterar seus próprios departamentos ou permissões.'
          : isTargetSuperAdmin && !isActorSuperAdmin
            ? 'Apenas Super Administradores podem alterar os acessos de outro Super Admin.'
            : null;

    const isSavingPermissions = setDirectMutation.isPending || setDeniedMutation.isPending;

    return (
        <div className="space-y-6">
            {isTargetSuperAdmin && (
                <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-xs text-brand-900 dark:border-brand-800/70 dark:bg-brand-950/40 dark:text-brand-200">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                        Esta conta possui privilégio de <strong>Super Administrador (*)</strong> e
                        tem acesso irrestrito a todas as rotas, independentemente de departamentos
                        ou bloqueios individuais.
                    </span>
                </div>
            )}

            {restrictionReason && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                    <span>{restrictionReason}</span>
                </div>
            )}

            {/* Card 1: Departamentos vinculados */}
            <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                02. Departamentos vinculados
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                O usuário herda automaticamente as permissões de todos os
                                departamentos selecionados abaixo.
                            </p>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                            {selectedDepartmentIds.length} vinculado
                            {selectedDepartmentIds.length === 1 ? '' : 's'}
                        </span>
                    </div>

                    {!canViewDepartments ? (
                        <div className="space-y-2">
                            {access.departments.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Nenhum departamento vinculado.
                                </p>
                            ) : (
                                <ul className="flex flex-wrap gap-2">
                                    {access.departments.map((dept) => (
                                        <li
                                            key={dept.id}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                        >
                                            <Building2 className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400" />
                                            {dept.name}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Permissão <code className="font-mono">departments:show</code>{' '}
                                necessária para listar e alterar departamentos disponíveis.
                            </p>
                        </div>
                    ) : loadingDepartments ? (
                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando departamentos...</span>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={deptSearch}
                                    onChange={(e) => setDeptSearch(e.target.value)}
                                    placeholder="Buscar departamento por nome..."
                                    aria-label="Buscar departamentos"
                                    className="block w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                />
                                {fetchingDepartments && !loadingDepartments && (
                                    <Loader2
                                        className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                                        aria-hidden="true"
                                    />
                                )}
                            </div>

                            {displayDepartments.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                    {debouncedDeptSearch
                                        ? 'Nenhum departamento corresponde à busca.'
                                        : 'Nenhum departamento cadastrado no sistema.'}
                                </p>
                            ) : (
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                    {displayDepartments.map((dept) => {
                                        const checked = selectedDepartmentSet.has(dept.id);
                                        return (
                                            <div
                                                key={dept.id}
                                                className={cn(
                                                    'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors',
                                                    checked
                                                        ? 'border-brand-200 bg-brand-50/40 dark:border-brand-800/70 dark:bg-brand-500/10'
                                                        : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40',
                                                )}
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                                        {dept.name}
                                                    </p>
                                                    {dept.description && (
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                            {dept.description}
                                                        </p>
                                                    )}
                                                </div>
                                                <Switch
                                                    checked={checked}
                                                    disabled={!canManageTarget}
                                                    onChange={() => toggleDepartment(dept.id)}
                                                    ariaLabel={`Vincular departamento ${dept.name}`}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {canManageTarget && canViewDepartments && (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {departmentsDirty
                                ? 'Existem alterações de departamentos não salvas.'
                                : 'Departamentos sincronizados com o servidor.'}
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!departmentsDirty || setDepartmentsMutation.isPending}
                                onClick={() => setDraftDepartments(null)}
                                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Descartar
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={!departmentsDirty}
                                loading={setDepartmentsMutation.isPending}
                                onClick={handleSaveDepartments}
                                leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Salvar departamentos
                            </Button>
                        </div>
                    </div>
                )}
            </section>

            {/* Card 2: Permissões diretas e negações explícitas */}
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
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={permSearch}
                                    onChange={(e) => setPermSearch(e.target.value)}
                                    placeholder="Buscar por código (ex.: users, departments:create)..."
                                    aria-label="Buscar permissões do usuário"
                                    className="block w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                />
                                {fetchingPermissions && !loadingPermissions && (
                                    <Loader2
                                        className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                                        aria-hidden="true"
                                    />
                                )}
                            </div>

                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Exibindo até 30 resultados por busca. Itens já vinculados ou com
                                exceção ativa permanecem visíveis.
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
                                                    const isInherited =
                                                        departmentPermissionIdSet.has(perm.id);

                                                    const currentMode: PermissionOverrideMode =
                                                        isDenied
                                                            ? 'deny'
                                                            : isDirect
                                                              ? 'grant'
                                                              : 'inherit';

                                                    const effectiveActive =
                                                        isTargetSuperAdmin ||
                                                        (!isDenied && (isDirect || isInherited));

                                                    const canTogglePerm =
                                                        canManageTarget && can(perm.code);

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
                                                                {(
                                                                    [
                                                                        {
                                                                            id: 'inherit',
                                                                            label: 'Padrão',
                                                                        },
                                                                        {
                                                                            id: 'grant',
                                                                            label: 'Permitir',
                                                                        },
                                                                        {
                                                                            id: 'deny',
                                                                            label: 'Bloquear',
                                                                        },
                                                                    ] as const
                                                                ).map((opt) => {
                                                                    const selected =
                                                                        currentMode === opt.id;
                                                                    return (
                                                                        <button
                                                                            key={opt.id}
                                                                            type="button"
                                                                            disabled={
                                                                                !canTogglePerm
                                                                            }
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
                                                                                    ? opt.id ===
                                                                                      'deny'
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
                            {permissionsDirty
                                ? 'Existem alterações de exceções não salvas.'
                                : 'Exceções sincronizadas com o servidor.'}
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!permissionsDirty || isSavingPermissions}
                                onClick={() => setDraftOverrides(null)}
                                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Descartar
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={!permissionsDirty}
                                loading={isSavingPermissions}
                                onClick={handleSavePermissionOverrides}
                                leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Salvar permissões
                            </Button>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}
