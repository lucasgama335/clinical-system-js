import { cn } from '@/shared/utils/cn';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface PatientRecordPageHeaderProps {
    icon: LucideIcon;
    title: string;
    description: ReactNode;
    actions?: ReactNode;
    titleAdornment?: ReactNode;
    titleId?: string;
}

export function PatientRecordPageHeader({
    icon: Icon,
    title,
    description,
    actions,
    titleAdornment,
    titleId,
}: PatientRecordPageHeaderProps) {
    return (
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
                <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-brand-600 to-sky-500 text-white shadow-sm"
                    aria-hidden="true"
                >
                    <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2
                            id={titleId}
                            className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white"
                        >
                            {title}
                        </h2>
                        {titleAdornment}
                    </div>
                    <p className="max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                        {description}
                    </p>
                </div>
            </div>
            {actions && (
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                    {actions}
                </div>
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
                    className="font-display text-base font-semibold text-slate-900 dark:text-white"
                >
                    {title}
                </h3>
                {countLabel && (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        {countLabel}
                    </span>
                )}
            </div>
            {description && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
        </div>
    );
}
