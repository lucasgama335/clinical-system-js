import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { Building2, ShieldCheck } from 'lucide-react';

interface DepartmentSummaryAsideProps {
    name: string;
    description: string;
    selectedCount: number;
    summaryByResource: readonly [string, number][];
}

export function DepartmentSummaryAside({
    name,
    description,
    selectedCount,
    summaryByResource,
}: DepartmentSummaryAsideProps) {
    const formattedName = capitalizeWords(name);
    const formattedDescription = capitalizeWords(description);

    return (
        <aside
            aria-label="Resumo do departamento"
            className="lg:col-span-4 lg:sticky lg:top-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
        >
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Resumo do departamento
            </h2>

            <div className="flex items-start gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {formattedName || 'Nome do departamento'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-3">
                        {formattedDescription || 'Sem descrição informada até o momento.'}
                    </p>
                </div>
            </div>

            <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Permissões vinculadas</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {selectedCount}
                    </span>
                </div>

                {summaryByResource.length > 0 && (
                    <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {summaryByResource.map(([resource, count]) => (
                            <li
                                key={resource}
                                className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300"
                            >
                                <span className="font-mono">{resource}</span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                    {count}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </aside>
    );
}
