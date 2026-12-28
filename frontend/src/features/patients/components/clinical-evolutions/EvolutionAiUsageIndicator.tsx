import type { ApiClinicalEvolutionAiLimit } from '@/features/patients/types';
import { cn } from '@/shared/utils/cn';
import { Loader2, Sparkles } from 'lucide-react';

interface EvolutionAiUsageIndicatorProps {
    limit: ApiClinicalEvolutionAiLimit | undefined;
    isLoading?: boolean;
    variant?: 'full' | 'compact';
}

function formatWindowLabel(windowSeconds: number): string {
    if (windowSeconds > 0 && windowSeconds % 3600 === 0) {
        const hours = windowSeconds / 3600;
        return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
    }
    if (windowSeconds > 0 && windowSeconds % 60 === 0) {
        const minutes = windowSeconds / 60;
        return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
    }
    return `${windowSeconds} segundos`;
}

function formatResetTime(resetAt: string | null): string | null {
    if (!resetAt) return null;
    const date = new Date(resetAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function EvolutionAiUsageIndicator({
    limit,
    isLoading = false,
    variant = 'full',
}: EvolutionAiUsageIndicatorProps) {
    if (!limit) {
        if (variant === 'compact' || !isLoading) return null;
        return (
            <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
            >
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Verificando limite de melhorias com IA...</span>
            </div>
        );
    }

    if (limit.limit <= 0) return null;

    const exhausted = limit.remaining <= 0;
    const low = !exhausted && limit.remaining <= Math.max(1, Math.ceil(limit.limit * 0.2));
    const percentage = Math.max(
        0,
        Math.min(100, Math.round((limit.remaining / limit.limit) * 100)),
    );
    const windowLabel = formatWindowLabel(limit.windowSeconds);
    const resetTime = formatResetTime(limit.resetAt);

    if (variant === 'compact') {
        const tooltip = exhausted
            ? resetTime
                ? `Limite de melhorias com IA atingido. Disponível novamente às ${resetTime}.`
                : 'Limite de melhorias com IA atingido.'
            : `Melhorias de texto com IA: ${limit.remaining} de ${limit.limit} disponíveis. ${resetTime ? `Renova às ${resetTime}. ` : ''}Limite de ${limit.limit} a cada ${windowLabel}.`;
        return (
            <span
                role="status"
                title={tooltip}
                className={cn(
                    'inline-flex min-h-9.5 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold',
                    exhausted || low
                        ? 'border-amber-300/80 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                        : 'border-brand-200/70 bg-brand-50/60 text-brand-800 dark:border-brand-900/60 dark:bg-brand-950/25 dark:text-brand-200',
                )}
            >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                    {exhausted
                        ? 'IA: limite atingido'
                        : `IA: ${limit.remaining}/${limit.limit} melhorias`}
                </span>
            </span>
        );
    }

    const description = exhausted
        ? resetTime
            ? `Você usou ${limit.used} de ${limit.limit} melhorias. Disponível novamente às ${resetTime}.`
            : `Você usou ${limit.used} de ${limit.limit} melhorias. Aguarde a renovação da janela.`
        : `${resetTime ? `Renova às ${resetTime}.` : 'A janela começa com a primeira melhoria.'} Limite de ${limit.limit} a cada ${windowLabel}.`;

    return (
        <div
            role="status"
            aria-live="polite"
            className={cn(
                'flex flex-col gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between',
                exhausted || low
                    ? 'border-amber-300/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                    : 'border-brand-200/70 bg-brand-50/40 dark:border-brand-900/60 dark:bg-brand-950/20',
            )}
        >
            <div className="flex items-start gap-2.5">
                <Sparkles
                    className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        exhausted || low
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-brand-600 dark:text-brand-400',
                    )}
                    aria-hidden="true"
                />
                <div className="space-y-0.5">
                    <p
                        className={cn(
                            'font-semibold',
                            exhausted || low
                                ? 'text-amber-950 dark:text-amber-100'
                                : 'text-slate-800 dark:text-slate-100',
                        )}
                    >
                        {exhausted
                            ? 'Limite de melhorias com IA atingido'
                            : `Melhorias com IA: ${limit.remaining} de ${limit.limit} disponíveis`}
                    </p>
                    <p
                        className={cn(
                            exhausted || low
                                ? 'text-amber-900/80 dark:text-amber-200/80'
                                : 'text-slate-500 dark:text-slate-400',
                        )}
                    >
                        {description}
                    </p>
                </div>
            </div>
            <div className="flex items-center gap-2 sm:min-w-40">
                <div
                    role="progressbar"
                    aria-label="Melhorias com IA disponíveis"
                    aria-valuemin={0}
                    aria-valuemax={limit.limit}
                    aria-valuenow={limit.remaining}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                >
                    <div
                        className={cn(
                            'h-full rounded-full transition-[width] duration-300',
                            exhausted || low ? 'bg-amber-500' : 'bg-brand-600',
                        )}
                        style={{ width: `${percentage}%` }}
                    />
                </div>
                <span
                    className={cn(
                        'shrink-0 font-semibold tabular-nums',
                        exhausted || low
                            ? 'text-amber-900 dark:text-amber-200'
                            : 'text-slate-600 dark:text-slate-300',
                    )}
                >
                    {limit.remaining}/{limit.limit}
                </span>
            </div>
        </div>
    );
}
