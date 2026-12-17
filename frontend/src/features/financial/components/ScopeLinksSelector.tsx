import type { ApiLinkableProfessional } from '../types';
import { cn } from '@/shared/utils/cn';
import { Building2, Search, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';

interface ScopeLinksSelectorProps {
    departments: readonly { id: string; name: string }[];
    professionals: readonly ApiLinkableProfessional[];
    selectedDepartmentIds: readonly string[];
    selectedProfessionalIds: readonly string[];
    onChangeDepartments: (next: string[]) => void;
    onChangeProfessionals: (next: string[]) => void;
    entityLabel: string;
}

function toggleId(current: readonly string[], id: string): string[] {
    return current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
}

export function ScopeLinksSelector({
    departments,
    professionals,
    selectedDepartmentIds,
    selectedProfessionalIds,
    onChangeDepartments,
    onChangeProfessionals,
    entityLabel,
}: ScopeLinksSelectorProps) {
    const [deptSearch, setDeptSearch] = useState('');
    const [profSearch, setProfSearch] = useState('');

    const filteredDepartments = useMemo(() => {
        const needle = deptSearch.trim().toLocaleLowerCase('pt-BR');
        if (!needle) return departments;
        return departments.filter((d) => d.name.toLocaleLowerCase('pt-BR').includes(needle));
    }, [departments, deptSearch]);

    const filteredProfessionals = useMemo(() => {
        const needle = profSearch.trim().toLocaleLowerCase('pt-BR');
        if (!needle) return professionals;
        return professionals.filter(
            (p) =>
                p.name.toLocaleLowerCase('pt-BR').includes(needle) ||
                p.departments.some((d) => d.name.toLocaleLowerCase('pt-BR').includes(needle)),
        );
    }, [professionals, profSearch]);

    const hasAnyLink = selectedDepartmentIds.length > 0 || selectedProfessionalIds.length > 0;

    return (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Vínculos de exibição (opcional)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {hasAnyLink
                            ? `Este ${entityLabel} aparecerá na agenda e no caixa apenas para os departamentos e/ou profissionais marcados abaixo.`
                            : `Sem vínculos selecionados: este ${entityLabel} fica disponível para toda a clínica.`}
                    </p>
                </div>
                {hasAnyLink && (
                    <button
                        type="button"
                        onClick={() => {
                            onChangeDepartments([]);
                            onChangeProfessionals([]);
                        }}
                        className="text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 cursor-pointer shrink-0"
                    >
                        Limpar vínculos
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            <Building2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                            Departamentos ({selectedDepartmentIds.length})
                        </span>
                        {selectedDepartmentIds.length > 0 && (
                            <button
                                type="button"
                                onClick={() => onChangeDepartments([])}
                                className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                            >
                                Limpar
                            </button>
                        )}
                    </div>

                    {departments.length > 5 && (
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                                aria-hidden="true"
                            />
                            <input
                                type="text"
                                aria-label="Filtrar departamentos"
                                placeholder="Buscar departamento..."
                                value={deptSearch}
                                onChange={(e) => setDeptSearch(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                        </div>
                    )}

                    <div className="sidebar-scroll max-h-36 overflow-y-auto space-y-1 pr-0.5">
                        {filteredDepartments.length === 0 ? (
                            <p className="py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                                Nenhum departamento encontrado.
                            </p>
                        ) : (
                            filteredDepartments.map((dept) => {
                                const checked = selectedDepartmentIds.includes(dept.id);
                                return (
                                    <label
                                        key={dept.id}
                                        className={cn(
                                            'flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer transition-colors',
                                            checked
                                                ? 'bg-brand-50 text-brand-900 font-medium dark:bg-brand-500/15 dark:text-brand-100'
                                                : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900',
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() =>
                                                onChangeDepartments(
                                                    toggleId(selectedDepartmentIds, dept.id),
                                                )
                                            }
                                            className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600"
                                        />
                                        <span className="truncate">{dept.name}</span>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            <UserCheck className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                            Profissionais ({selectedProfessionalIds.length})
                        </span>
                        {selectedProfessionalIds.length > 0 && (
                            <button
                                type="button"
                                onClick={() => onChangeProfessionals([])}
                                className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                            >
                                Limpar
                            </button>
                        )}
                    </div>

                    {professionals.length > 5 && (
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                                aria-hidden="true"
                            />
                            <input
                                type="text"
                                aria-label="Filtrar profissionais"
                                placeholder="Buscar profissional..."
                                value={profSearch}
                                onChange={(e) => setProfSearch(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                        </div>
                    )}

                    <div className="sidebar-scroll max-h-36 overflow-y-auto space-y-1 pr-0.5">
                        {filteredProfessionals.length === 0 ? (
                            <p className="py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                                Nenhum profissional encontrado.
                            </p>
                        ) : (
                            filteredProfessionals.map((prof) => {
                                const checked = selectedProfessionalIds.includes(prof.id);
                                return (
                                    <label
                                        key={prof.id}
                                        className={cn(
                                            'flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer transition-colors',
                                            checked
                                                ? 'bg-brand-50 text-brand-900 font-medium dark:bg-brand-500/15 dark:text-brand-100'
                                                : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900',
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() =>
                                                onChangeProfessionals(
                                                    toggleId(selectedProfessionalIds, prof.id),
                                                )
                                            }
                                            className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <span className="block truncate">{prof.name}</span>
                                            {prof.departments.length > 0 && (
                                                <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
                                                    {prof.departments.map((d) => d.name).join(', ')}
                                                </span>
                                            )}
                                        </div>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
