import { CheckCircle2, XCircle } from 'lucide-react';
import type { AuditLogStatus } from '../types';

interface AuditStatusTextProps {
    status: AuditLogStatus;
    variant?: 'plain' | 'badge';
}

export function AuditStatusText({ status, variant = 'plain' }: AuditStatusTextProps) {
    const isSuccess = status === 'success';
    const icon = isSuccess ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    ) : (
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    );
    const label = isSuccess ? 'Sucesso' : 'Falha';

    if (variant === 'badge') {
        return (
            <span
                className={
                    isSuccess
                        ? 'inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 whitespace-nowrap dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 whitespace-nowrap dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200'
                }
            >
                {icon}
                {label}
            </span>
        );
    }

    return (
        <span
            className={
                isSuccess
                    ? 'inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap'
                    : 'inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap'
            }
        >
            {icon}
            {label}
        </span>
    );
}
