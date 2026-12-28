import { cn } from '@/shared/utils/cn';
import { Loader2, RotateCcw, Sparkles } from 'lucide-react';

export type ImproveTextButtonState = 'idle' | 'improving' | 'disabled';

export interface ImproveTextButtonProps {
    label: string;
    state: ImproveTextButtonState;
    disabledReason?: string;
    onClick: () => void;
    className?: string;
}

const BASE_CLASSES =
    'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-70';

const STATE_CLASSES: Record<ImproveTextButtonState, string> = {
    idle: 'border-brand-200 bg-brand-50/70 text-brand-800 hover:border-brand-300 hover:bg-brand-100/70 dark:border-brand-800/70 dark:bg-brand-950/30 dark:text-brand-200 dark:hover:border-brand-700 dark:hover:bg-brand-950/50',
    improving:
        'border-brand-200 bg-brand-50/70 text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300',
    disabled:
        'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500',
};

export function ImproveTextButton({
    label,
    state,
    disabledReason,
    onClick,
    className,
}: ImproveTextButtonProps) {
    const isDisabled = state !== 'idle';
    const tooltip =
        state === 'disabled'
            ? disabledReason
            : state === 'improving'
              ? 'Aguardando resposta da IA...'
              : `Melhorar ${label} com IA (linguagem clínica técnica e formal)`;

    return (
        <span className="inline-flex shrink-0" title={tooltip}>
            <button
                type="button"
                onClick={onClick}
                disabled={isDisabled}
                aria-label={
                    state === 'disabled'
                        ? `Melhorar ${label} com IA indisponível`
                        : `Melhorar ${label} com IA`
                }
                aria-busy={state === 'improving' || undefined}
                title={isDisabled ? undefined : tooltip}
                className={cn(BASE_CLASSES, STATE_CLASSES[state], className)}
            >
                {state === 'improving' ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{state === 'improving' ? 'Melhorando...' : 'Melhorar com IA'}</span>
            </button>
        </span>
    );
}

export function EvolutionAiImprovementNotice({ onUndo }: { onUndo: () => void }) {
    return (
        <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200/70 bg-brand-50/60 px-3 py-1.5 text-[11px] leading-snug text-brand-900 dark:border-brand-800/70 dark:bg-brand-950/30 dark:text-brand-200"
        >
            <span className="flex items-start gap-1.5">
                <Sparkles
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                />
                <span>Sugestão gerada por IA. Revise o conteúdo antes de salvar.</span>
            </span>
            <button
                type="button"
                onClick={onUndo}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-brand-800 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-200"
            >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Desfazer
            </button>
        </div>
    );
}
