import { CheckCircle2, XCircle } from 'lucide-react';
import type { AuditLogStatus } from '../types';

export function AuditStatusText({ status }: { status: AuditLogStatus }) {
    if (status === 'success') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sucesso
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
            <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Falha
        </span>
    );
}
