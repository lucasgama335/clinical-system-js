import { cn } from '@/shared/utils/cn';
import type { ReactNode } from 'react';
import { WhatsAppTabs, type WhatsAppTabKey } from './WhatsAppTabs';

interface WhatsAppPageHeaderProps {
    active: WhatsAppTabKey;
    title: string;
    description: string;
    actions?: ReactNode;
}

export function WhatsAppPageHeader({
    active,
    title,
    description,
    actions,
}: WhatsAppPageHeaderProps) {
    return (
        <header className="space-y-4">
            <WhatsAppTabs active={active} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                        {title}
                    </h1>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {description}
                    </p>
                </div>
                {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
            </div>
        </header>
    );
}

interface WhatsAppCardProps {
    title?: string;
    description?: string;
    icon?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
    contentClassName?: string;
}

export function WhatsAppCard({
    title,
    description,
    icon,
    action,
    children,
    className,
    contentClassName,
}: WhatsAppCardProps) {
    return (
        <section
            className={cn(
                'rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900',
                className,
            )}
        >
            {(title || action) && (
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                        {icon && (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
                                {icon}
                            </span>
                        )}
                        <div>
                            {title && (
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    {title}
                                </h2>
                            )}
                            {description && (
                                <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                                    {description}
                                </p>
                            )}
                        </div>
                    </div>
                    {action && <div className="shrink-0">{action}</div>}
                </div>
            )}
            <div className={contentClassName}>{children}</div>
        </section>
    );
}

interface WhatsAppFormSectionProps {
    title: string;
    description?: string;
    children: ReactNode;
    className?: string;
}

export function WhatsAppFormSection({
    title,
    description,
    children,
    className,
}: WhatsAppFormSectionProps) {
    return (
        <section
            className={cn(
                'space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/30',
                className,
            )}
        >
            <div>
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {title}
                </h3>
                {description && (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {description}
                    </p>
                )}
            </div>
            {children}
        </section>
    );
}

type InfoNoteTone = 'info' | 'warning' | 'success' | 'neutral';

const INFO_NOTE_CLASSES: Record<InfoNoteTone, string> = {
    info: 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100',
    warning:
        'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
    success:
        'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
    neutral:
        'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300',
};

interface WhatsAppInfoNoteProps {
    tone?: InfoNoteTone;
    icon?: ReactNode;
    title?: string;
    children: ReactNode;
    action?: ReactNode;
    className?: string;
}

export function WhatsAppInfoNote({
    tone = 'info',
    icon,
    title,
    children,
    action,
    className,
}: WhatsAppInfoNoteProps) {
    return (
        <div
            className={cn(
                'flex flex-col gap-3 rounded-xl border px-3.5 py-3 text-sm sm:flex-row sm:items-start sm:justify-between',
                INFO_NOTE_CLASSES[tone],
                className,
            )}
        >
            <div className="flex min-w-0 items-start gap-2.5">
                {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
                <div className="min-w-0 space-y-0.5">
                    {title && <p className="font-semibold">{title}</p>}
                    <div className="text-xs leading-relaxed sm:text-sm">{children}</div>
                </div>
            </div>
            {action && <div className="shrink-0 self-start">{action}</div>}
        </div>
    );
}
