import { CheckCircle2, Clock, MinusCircle, ShieldCheck, ShieldOff } from 'lucide-react';
import type { DepartmentStatus, UserStatus } from '../../types';

/**
 * Exibição de estado sem cápsulas (zero-pill) e sem sinalização apenas por cor:
 * sempre combina ícone semântico + rótulo textual explícito para acessibilidade.
 */
export function UserStatusText({ status }: { status: UserStatus }) {
    if (status === 'active') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Ativo
            </span>
        );
    }

    if (status === 'pending') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Pendente
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Inativo
        </span>
    );
}

export function DepartmentStatusText({ status }: { status: DepartmentStatus }) {
    if (status === 'active') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Ativo
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Inativo
        </span>
    );
}

export function TwoFactorStatusText({ enabled }: { enabled: boolean }) {
    if (enabled) {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 dark:text-brand-400 whitespace-nowrap">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Protegido (2FA)
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <ShieldOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Desativado
        </span>
    );
}
