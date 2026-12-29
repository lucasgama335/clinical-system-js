import { cn } from '@/shared/utils/cn';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface PatientRecordPageHeaderProps {
    icon: LucideIcon;
    title: string;
    countLabel?: string;
    description: ReactNode;
    actions?: ReactNode;
    titleAdornment?: ReactNode;
    titleId?: string;
}

export function PatientRecordPageHeader({
    icon: Icon,
    title,
    countLabel,
    description,
    actions,
    titleAdornment,
    titleId,
}: PatientRecordPageHeaderProps) {
    return (
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 border-b border-slate-200/80 pb-4 dark:border-slate-800/80">
            <div className="flex min-w-[min(100%,18rem)] flex-1 items-start gap-3.5 sm:items-center">
                <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/30"
                    aria-hidden="true"
                >
                    <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2
                            id={titleId}
                            className="font-display text-lg font-bold leading-tight tracking-tight text-slate-900 sm:text-xl dark:text-white"
                        >
                            {title}
                        </h2>
                        {countLabel && (
                            <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                                {countLabel}
                            </span>
                        )}
                        {titleAdornment}
                    </div>
                    <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
                        {description}
                    </p>
                </div>
            </div>
            {actions && (
                <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>
            )}
        </header>
    );
}

interface PatientRecordSectionHeadingProps {
    title: string;
    countLabel?: string;
    description?: ReactNode;
    className?: string;
    titleId?: string;
}

export function PatientRecordSectionHeading({
    title,
    countLabel,
    description,
    className,
    titleId,
}: PatientRecordSectionHeadingProps) {
    return (
        <div className={cn('px-1', className)}>
            <div className="flex flex-wrap items-center gap-2">
                <h3
                    id={titleId}
                    className="font-display text-sm font-semibold tracking-tight text-slate-900 sm:text-base dark:text-white"
                >
                    {title}
                </h3>
                {countLabel && (
                    <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                        {countLabel}
                    </span>
                )}
            </div>
            {description && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
        </div>
    );
}
