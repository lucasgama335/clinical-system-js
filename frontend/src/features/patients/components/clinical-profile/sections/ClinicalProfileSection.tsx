import { cn } from '@/shared/utils/cn';
import { Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

interface ClinicalProfileSectionProps {
    id: string;
    icon: ReactNode;
    title: string;
    description: string;
    count?: number;
    iconClassName?: string;
    action?: ReactNode;
    children: ReactNode;
}

export function ClinicalProfileSection({
    id,
    icon,
    title,
    description,
    count,
    iconClassName = 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
    action,
    children,
}: ClinicalProfileSectionProps) {
    return (
        <section
            id={id}
            className="scroll-mt-28 space-y-5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex min-w-0 items-start gap-3">
                    <span
                        className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            iconClassName,
                        )}
                        aria-hidden="true"
                    >
                        {icon}
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                {title}
                            </h3>
                            {typeof count === 'number' && (
                                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-100 px-1.5 text-[10px] font-bold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {count}
                                </span>
                            )}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            {description}
                        </p>
                    </div>
                </div>
                {action && <div className="shrink-0">{action}</div>}
            </header>
            {children}
        </section>
    );
}

interface ClinicalProfileItemCardProps {
    index: number;
    label: string;
    removeLabel: string;
    onRemove: () => void;
    children: ReactNode;
}

export function ClinicalProfileItemCard({
    index,
    label,
    removeLabel,
    onRemove,
    children,
}: ClinicalProfileItemCardProps) {
    return (
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 transition-colors focus-within:border-brand-300/80 focus-within:bg-white dark:border-slate-800 dark:bg-slate-950/30 dark:focus-within:border-brand-500/50 dark:focus-within:bg-slate-950/50">
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[10px] font-bold tabular-nums text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                        {index + 1}
                    </span>
                    {label}
                </span>
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={removeLabel}
                    title={removeLabel}
                    className="flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-transparent text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:text-slate-500 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
            {children}
        </div>
    );
}
