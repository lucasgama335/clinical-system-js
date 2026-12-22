import { cn } from '@/shared/utils/cn';
import { Loader2, Mic, MicOff, Square } from 'lucide-react';

export type DictationButtonState =
    'idle' | 'checking' | 'preparing' | 'recording' | 'stopping' | 'disabled';

export interface DictationButtonProps {
    /** Nome do campo, usado nos rótulos acessíveis e no tooltip. */
    label: string;
    state: DictationButtonState;
    elapsedMs?: number;
    disabledReason?: string;
    onToggle: () => void;
    className?: string;
}

const BASE_CLASSES =
    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-70';

const STATE_CLASSES: Record<DictationButtonState, string> = {
    idle: 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:bg-brand-950/30 dark:hover:text-brand-200',
    recording:
        'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300',
    checking:
        'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
    preparing:
        'cursor-pointer border-slate-200 bg-slate-50 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-300',
    stopping:
        'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400',
    disabled:
        'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500',
};

const STATE_ACTION_LABEL: Record<DictationButtonState, string> = {
    idle: 'Iniciar ditado por voz em',
    checking: 'Verificando ditado por voz em',
    preparing: 'Cancelar preparo do ditado por voz em',
    recording: 'Parar ditado por voz em',
    stopping: 'Finalizando ditado por voz em',
    disabled: 'Ditado por voz indisponível em',
};

function formatElapsed(elapsedMs: number): string {
    const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function renderStateContent(state: DictationButtonState, elapsedMs: number) {
    switch (state) {
        case 'recording':
            return (
                <>
                    <span className="relative flex h-2 w-2" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-600" />
                    </span>
                    <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                    <span className="tabular-nums">{formatElapsed(elapsedMs)}</span>
                </>
            );
        case 'checking':
            return (
                <>
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    <span>Verificando…</span>
                </>
            );
        case 'preparing':
            return (
                <>
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    <span>Preparando…</span>
                </>
            );
        case 'stopping':
            return (
                <>
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    <span>Finalizando…</span>
                </>
            );
        case 'disabled':
            return (
                <>
                    <MicOff className="h-3 w-3" aria-hidden="true" />
                    <span>Ditar</span>
                </>
            );
        default:
            return (
                <>
                    <Mic className="h-3 w-3" aria-hidden="true" />
                    <span>Ditar</span>
                </>
            );
    }
}

export function DictationButton({
    label,
    state,
    elapsedMs = 0,
    disabledReason,
    onToggle,
    className,
}: DictationButtonProps) {
    const isDisabled = state !== 'idle' && state !== 'recording' && state !== 'preparing';
    const tooltip = isDisabled
        ? (disabledReason ?? undefined)
        : state === 'recording'
          ? 'Parar ditado'
          : state === 'preparing'
            ? `Cancelar preparo do ditado em ${label}`
            : `Ditar em ${label} (processamento local, pt-BR)`;

    return (
        <span className="inline-flex shrink-0" title={tooltip}>
            <button
                type="button"
                onClick={onToggle}
                onMouseDown={(event) => {
                    // Mantém o foco e o cursor no campo enquanto o usuário clica no microfone.
                    if (!isDisabled) event.preventDefault();
                }}
                disabled={isDisabled}
                aria-label={`${STATE_ACTION_LABEL[state]} ${label}`}
                aria-pressed={state === 'recording'}
                title={isDisabled ? undefined : tooltip}
                className={cn(BASE_CLASSES, STATE_CLASSES[state], className)}
            >
                {renderStateContent(state, elapsedMs)}
            </button>
        </span>
    );
}

export function DictationInterimPreview({ text }: { text: string }) {
    if (!text) return null;
    return (
        <p
            aria-live="polite"
            className="flex items-start gap-1.5 rounded-lg border border-dashed border-brand-200 bg-brand-50/60 px-3 py-2 text-xs text-slate-600 dark:border-brand-800/70 dark:bg-brand-950/30 dark:text-slate-300"
        >
            <Mic
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
            />
            <span className="italic">{text}</span>
        </p>
    );
}
