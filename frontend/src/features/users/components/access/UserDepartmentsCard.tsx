import { departmentKeys } from '@/features/departments/api/departmentKeys';
import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import type { ApiDepartment } from '@/features/departments/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2, RotateCcw, Save } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSetUserDepartments } from '@/features/users/api/usersQueries';
import { stringSetsAreEqual } from '@/features/users/utils/userHelpers';

interface UserDepartmentsCardProps {
    userId: string;
    assignedDepartments: readonly ApiDepartment[];
    canManageTarget: boolean;
    canViewDepartments: boolean;
}

export function UserDepartmentsCard({
    userId,
    assignedDepartments,
    canManageTarget,
    canViewDepartments,
}: UserDepartmentsCardProps) {
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const setDepartmentsMutation = useSetUserDepartments();

    const [deptSearch, setDeptSearch] = useState('');
    const debouncedDeptSearch = useDebounce(deptSearch.trim(), 250);
    const [draftDepartments, setDraftDepartments] = useState<string[] | null>(null);

    const {
        data: optionDepartments = [],
        isLoading: loadingDepartments,
        isFetching: fetchingDepartments,
    } = useDepartmentOptions(debouncedDeptSearch, canViewDepartments);

    const serverDepartmentIds = useMemo(
        () => assignedDepartments.map((d) => d.id),
        [assignedDepartments],
    );

    const selectedDepartmentIds = draftDepartments ?? serverDepartmentIds;
    const selectedDepartmentSet = useMemo(
        () => new Set(selectedDepartmentIds),
        [selectedDepartmentIds],
    );

    const isDirty =
        draftDepartments !== null && !stringSetsAreEqual(draftDepartments, serverDepartmentIds);

    // Preserva departamentos já vinculados ou recém-selecionados mesmo durante buscas filtradas
    const displayDepartments = useMemo(() => {
        const byId = new Map<string, ApiDepartment>();
        const cachedQueries = queryClient.getQueriesData<ApiDepartment[]>({
            queryKey: departmentKeys.optionsAll(),
        });

        for (const [, cachedList] of cachedQueries) {
            for (const dept of cachedList ?? []) {
                if (selectedDepartmentSet.has(dept.id)) {
                    byId.set(dept.id, dept);
                }
            }
        }
        for (const dept of assignedDepartments) {
            byId.set(dept.id, dept);
        }
        for (const dept of optionDepartments) {
            byId.set(dept.id, dept);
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
    }, [
        queryClient,
        assignedDepartments,
        optionDepartments,
        debouncedDeptSearch,
        selectedDepartmentSet,
    ]);

    const toggleDepartment = (deptId: string) => {
        const next = new Set(selectedDepartmentIds);
        if (next.has(deptId)) {
            next.delete(deptId);
        } else {
            next.add(deptId);
        }
        setDraftDepartments(Array.from(next));
    };

    const handleSave = async () => {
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

    return (
        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            02. Departamentos vinculados
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            O usuário herda automaticamente as permissões de todos os departamentos
                            selecionados abaixo.
                        </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                        {selectedDepartmentIds.length} vinculado
                        {selectedDepartmentIds.length === 1 ? '' : 's'}
                    </span>
                </div>

                {!canViewDepartments ? (
                    <div className="space-y-2">
                        {assignedDepartments.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Nenhum departamento vinculado.
                            </p>
                        ) : (
                            <ul className="flex flex-wrap gap-2">
                                {assignedDepartments.map((dept) => (
                                    <li
                                        key={dept.id}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        <Building2
                                            className="h-3.5 w-3.5 text-brand-700 dark:text-brand-400"
                                            aria-hidden="true"
                                        />
                                        {dept.name}
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Permissão <code className="font-mono">departments:show</code> necessária
                            para listar e alterar departamentos disponíveis.
                        </p>
                    </div>
                ) : loadingDepartments ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando departamentos...</span>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <SearchInput
                            surface="subtle"
                            loading={fetchingDepartments && !loadingDepartments}
                            value={deptSearch}
                            onChange={(e) => setDeptSearch(e.target.value)}
                            placeholder="Buscar departamento por nome..."
                            aria-label="Buscar departamentos"
                        />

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
                                                disabled={
                                                    !canManageTarget ||
                                                    setDepartmentsMutation.isPending
                                                }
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
                        {isDirty
                            ? 'Existem alterações de departamentos não salvas.'
                            : 'Departamentos sincronizados com o servidor.'}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!isDirty || setDepartmentsMutation.isPending}
                            onClick={() => setDraftDepartments(null)}
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Descartar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={!isDirty}
                            loading={setDepartmentsMutation.isPending}
                            onClick={() => void handleSave()}
                            leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Salvar departamentos
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
