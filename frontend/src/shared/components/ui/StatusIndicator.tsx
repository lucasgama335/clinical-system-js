import { CheckCircle2, Clock, MinusCircle, ShieldCheck, ShieldOff } from 'lucide-react';

export type AccountStatus = 'active' | 'pending' | 'inactive';

interface ActiveStatusTextProps {
    active: boolean;
    activeLabel?: string;
    inactiveLabel?: string;
}

/**
 * Exibição de estado sem cápsulas e sem sinalização apenas por cor:
 * sempre combina ícone semântico e rótulo textual explícito.
 */
export function ActiveStatusText({
    active,
    activeLabel = 'Ativo',
    inactiveLabel = 'Inativo',
}: ActiveStatusTextProps) {
    if (active) {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {activeLabel}
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {inactiveLabel}
        </span>
    );
}

export function AccountStatusText({ status }: { status: AccountStatus }) {
    if (status === 'pending') {
        return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Pendente
            </span>
        );
    }

    return <ActiveStatusText active={status === 'active'} />;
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
