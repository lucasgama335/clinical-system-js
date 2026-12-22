import { cn } from '@/shared/utils/cn';
import { Check, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface PreferenceCardProps {
    icon: LucideIcon;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}

export function PreferenceCard({
    icon: Icon,
    title,
    description,
    action,
    children,
    className,
}: PreferenceCardProps) {
    return (
        <section
            className={cn(
                'rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900',
                className,
            )}
        >
            <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                    <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/25"
                    >
                        <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            {title}
                        </h3>
                        {description && (
                            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                {description}
                            </p>
                        )}
                    </div>
                </div>
                {action && <div className="shrink-0 self-start">{action}</div>}
            </header>
            <div className="mt-5">{children}</div>
        </section>
    );
}

export function PreferenceCheckBadge({ selected }: { selected: boolean }) {
    if (!selected) return null;
    return (
        <span
            aria-hidden="true"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white shadow-xs dark:bg-brand-500"
        >
            <Check className="h-3 w-3" strokeWidth={3} />
        </span>
    );
}
