import { BrandLogo } from '@/shared/components/ui/BrandLogo';
import { cn } from '@/shared/utils/cn';
import { motion, useReducedMotion } from 'motion/react';
import { Maximize2, MonitorPlay, Volume2 } from 'lucide-react';
import { useState } from 'react';
import type { QueueTicketPriority, TvPanelCallItem, TvPanelSnapshot } from '../types';
import {
    formatClinicDate,
    formatClinicTime,
    formatClinicWeekday,
    QUEUE_PRIORITY_LABELS,
} from '../utils/queuePanelUtils';

interface TvDisplayScreenProps {
    snapshot: TvPanelSnapshot;
    now: Date;
    connection: 'online' | 'reconnecting' | 'offline';
    audioArmed: boolean;
    onActivate: () => void | Promise<void>;
}

const TV_PRIORITY_CLASSES: Record<QueueTicketPriority, string> = {
    normal: 'border-sky-400/40 bg-sky-500/15 text-sky-100',
    priority: 'border-amber-400/50 bg-amber-500/20 text-amber-100',
    urgent: 'border-red-400/50 bg-red-500/20 text-red-100',
};

const TV_PRIORITY_LIGHT_CLASSES: Record<QueueTicketPriority, string> = {
    normal: 'border-sky-300 bg-sky-50 text-sky-900',
    priority: 'border-amber-300 bg-amber-50 text-amber-900',
    urgent: 'border-red-300 bg-red-50 text-red-900',
};

function CallCard({
    snapshot,
    call,
    reduceMotion,
}: {
    snapshot: TvPanelSnapshot;
    call: TvPanelCallItem | null;
    reduceMotion: boolean | null;
}) {
    const isDark = snapshot.panel.theme === 'dark';
    const priority = call?.priority ?? 'normal';
    const priorityClass = isDark
        ? TV_PRIORITY_CLASSES[priority]
        : TV_PRIORITY_LIGHT_CLASSES[priority];

    return (
        <section
            className={cn(
                'flex min-h-0 flex-1 flex-col items-center justify-center rounded-[2rem] border px-6 py-8 text-center shadow-2xl',
                isDark
                    ? 'border-white/10 bg-slate-900/70 backdrop-blur'
                    : 'border-slate-200 bg-white',
            )}
        >
            {call ? (
                <motion.div
                    key={`${call.id}:${call.callCount}:${call.calledAt}`}
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="flex w-full flex-col items-center gap-[clamp(0.5rem,1.4vh,1.25rem)]"
                >
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <span
                            className={cn(
                                'rounded-full border px-4 py-1 text-[clamp(0.7rem,1vw,1rem)] font-bold uppercase tracking-[0.14em]',
                                priorityClass,
                            )}
                        >
                            {QUEUE_PRIORITY_LABELS[call.priority]}
                        </span>
                        {call.isRecall && (
                            <span className="rounded-full border border-fuchsia-400/50 bg-fuchsia-500/20 px-4 py-1 text-[clamp(0.7rem,1vw,1rem)] font-bold uppercase tracking-[0.14em] text-fuchsia-100">
                                Rechamada · {call.callCount}ª chamada
                            </span>
                        )}
                    </div>

                    <p
                        className={cn(
                            'text-[clamp(0.8rem,1.2vw,1.15rem)] font-semibold uppercase tracking-[0.35em]',
                            isDark ? 'text-slate-400' : 'text-slate-500',
                        )}
                    >
                        Senha
                    </p>
                    <p
                        className={cn(
                            'font-mono text-[clamp(3.6rem,12.5vw,13.5rem)] font-black leading-[0.9] tracking-tight tabular-nums',
                            isDark ? 'text-white' : 'text-slate-950',
                        )}
                    >
                        {call.ticketCode}
                    </p>

                    {call.patientLabel && (
                        <p
                            className={cn(
                                'text-[clamp(1.2rem,2.5vw,2.75rem)] font-semibold',
                                isDark ? 'text-slate-100' : 'text-slate-800',
                            )}
                        >
                            {call.patientLabel}
                        </p>
                    )}

                    <div
                        className={cn(
                            'mt-[clamp(0.25rem,1vh,1rem)] w-full max-w-3xl rounded-2xl border px-[clamp(1rem,3vw,3rem)] py-[clamp(0.75rem,2vh,1.75rem)]',
                            isDark ? 'border-sky-400/30 bg-sky-500/10' : 'border-sky-300 bg-sky-50',
                        )}
                    >
                        <p
                            className={cn(
                                'text-[clamp(0.75rem,1.05vw,1rem)] font-semibold uppercase tracking-[0.24em]',
                                isDark ? 'text-sky-300' : 'text-sky-700',
                            )}
                        >
                            Dirija-se para
                        </p>
                        <p
                            className={cn(
                                'mt-1 text-[clamp(1.9rem,4.8vw,5.25rem)] font-black leading-[1.05]',
                                isDark ? 'text-white' : 'text-slate-950',
                            )}
                        >
                            {call.locationName ?? 'Recepção'}
                        </p>
                    </div>

                    {snapshot.panel.showProfessionalName && call.professionalName && (
                        <p
                            className={cn(
                                'text-[clamp(0.95rem,1.5vw,1.5rem)] font-medium',
                                isDark ? 'text-slate-300' : 'text-slate-600',
                            )}
                        >
                            Profissional: {call.professionalName}
                        </p>
                    )}
                </motion.div>
            ) : (
                <div className="flex flex-col items-center gap-4">
                    <div
                        className={cn(
                            'inline-flex h-20 w-20 items-center justify-center rounded-full border',
                            isDark
                                ? 'border-white/10 bg-white/5 text-slate-400'
                                : 'border-slate-200 bg-slate-100 text-slate-400',
                        )}
                    >
                        <MonitorPlay className="h-9 w-9" aria-hidden="true" />
                    </div>
                    <h2
                        className={cn(
                            'font-display text-[clamp(1.6rem,3vw,3rem)] font-bold',
                            isDark ? 'text-slate-100' : 'text-slate-900',
                        )}
                    >
                        Aguardando chamada
                    </h2>
                    <p
                        className={cn(
                            'text-[clamp(0.9rem,1.3vw,1.25rem)]',
                            isDark ? 'text-slate-400' : 'text-slate-500',
                        )}
                    >
                        As senhas chamadas aparecerão aqui com o local de atendimento.
                    </p>
                </div>
            )}
        </section>
    );
}

export function TvDisplayScreen({
    snapshot,
    now,
    connection,
    audioArmed,
    onActivate,
}: TvDisplayScreenProps) {
    const isDark = snapshot.panel.theme === 'dark';
    const reduceMotion = useReducedMotion();
    const [activating, setActivating] = useState(false);
    const panel = snapshot.panel;
    const currentCall = snapshot.currentCall;
    const recentCalls = snapshot.recentCalls;
    const upcomingQueue = snapshot.upcomingQueue;

    const handleActivate = async () => {
        if (activating) return;
        setActivating(true);
        try {
            await onActivate();
        } catch {
            // falha ao ativar áudio/tela cheia não deve gerar rejeição não tratada
        } finally {
            setActivating(false);
        }
    };

    return (
        <div
            className={cn(
                'relative flex h-screen w-screen select-none flex-col gap-[clamp(0.75rem,1.6vh,1.4rem)] overflow-hidden p-[clamp(1rem,2.2vw,3rem)]',
                isDark
                    ? 'bg-[radial-gradient(circle_at_50%_25%,#1e293b_0%,#020617_72%)] text-slate-50'
                    : 'bg-gradient-to-br from-slate-50 to-slate-200 text-slate-900',
            )}
        >
            <header className="flex shrink-0 items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-[clamp(0.75rem,1.4vw,1.25rem)]">
                    <BrandLogo
                        variant="full"
                        tone={isDark ? 'dark' : 'light'}
                        className="shrink-0"
                        imageClassName="h-[clamp(2.75rem,4.5vw,4rem)] w-auto max-w-[clamp(150px,18vw,260px)]"
                        markBoxClassName="h-[clamp(2.5rem,4vw,3.5rem)] w-[clamp(2.5rem,4vw,3.5rem)]"
                        markFallbackClassName={cn(
                            'rounded-2xl font-display text-[clamp(0.9rem,1.4vw,1.25rem)] font-bold shadow-sm',
                            isDark
                                ? 'bg-white/10 text-white ring-1 ring-white/15'
                                : 'bg-brand-700 text-white',
                        )}
                        textClassName={cn(
                            'text-[clamp(1.1rem,1.9vw,1.7rem)]',
                            isDark ? 'text-white' : 'text-slate-950',
                        )}
                    />
                    <span
                        aria-hidden="true"
                        className={cn(
                            'hidden h-[clamp(2.25rem,3.5vw,3rem)] w-px shrink-0 sm:block',
                            isDark ? 'bg-white/15' : 'bg-slate-300',
                        )}
                    />
                    <div className="min-w-0">
                        <p
                            className={cn(
                                'truncate font-display text-[clamp(1rem,1.5vw,1.5rem)] font-bold leading-tight',
                                isDark ? 'text-white' : 'text-slate-950',
                            )}
                        >
                            {panel.name}
                        </p>
                        <p
                            className={cn(
                                'text-[clamp(0.65rem,0.85vw,0.85rem)] font-semibold uppercase tracking-[0.18em]',
                                isDark ? 'text-slate-400' : 'text-slate-500',
                            )}
                        >
                            Painel de Chamadas
                        </p>
                    </div>
                </div>

                <div className="flex shrink-0 items-center gap-[clamp(0.75rem,1.8vw,2rem)]">
                    <div
                        className={cn(
                            'hidden items-center gap-1.5 rounded-full border px-3 py-1 text-[clamp(0.65rem,0.8vw,0.8rem)] font-semibold sm:inline-flex',
                            connection === 'online'
                                ? isDark
                                    ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                                    : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                : 'border-amber-400/40 bg-amber-500/15 text-amber-100',
                        )}
                    >
                        <span
                            aria-hidden="true"
                            className={cn(
                                'h-2 w-2 rounded-full',
                                connection === 'online'
                                    ? 'bg-emerald-400'
                                    : 'animate-pulse bg-amber-400',
                            )}
                        />
                        <span>{connection === 'online' ? 'Online' : 'Reconectando...'}</span>
                    </div>
                    <div className="text-right">
                        <p
                            className={cn(
                                'font-mono text-[clamp(1.5rem,3vw,3.25rem)] font-bold leading-none tabular-nums',
                                isDark ? 'text-white' : 'text-slate-950',
                            )}
                        >
                            {formatClinicTime(now, true)}
                        </p>
                        <p
                            className={cn(
                                'mt-1 text-[clamp(0.65rem,0.9vw,0.9rem)] font-medium',
                                isDark ? 'text-slate-400' : 'text-slate-500',
                            )}
                        >
                            {formatClinicWeekday(now)}, {formatClinicDate(now)}
                        </p>
                    </div>
                </div>
            </header>

            <main className="grid min-h-0 flex-1 grid-cols-1 gap-[clamp(0.75rem,1.6vw,1.75rem)] lg:grid-cols-[minmax(0,1.85fr)_minmax(320px,1fr)]">
                <CallCard snapshot={snapshot} call={currentCall} reduceMotion={reduceMotion} />

                <aside className="flex min-h-0 flex-col gap-[clamp(0.75rem,1.4vh,1.25rem)]">
                    <section
                        className={cn(
                            'flex min-h-0 flex-1 flex-col rounded-[1.75rem] border p-4 shadow-xl',
                            isDark
                                ? 'border-white/10 bg-slate-900/65 backdrop-blur'
                                : 'border-slate-200 bg-white',
                        )}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <h2
                                className={cn(
                                    'text-[clamp(0.75rem,1vw,1rem)] font-bold uppercase tracking-[0.18em]',
                                    isDark ? 'text-slate-300' : 'text-slate-600',
                                )}
                            >
                                Últimas chamadas
                            </h2>
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
                                    isDark
                                        ? 'bg-white/10 text-slate-200'
                                        : 'bg-slate-100 text-slate-700',
                                )}
                            >
                                {recentCalls.length}
                            </span>
                        </div>

                        {recentCalls.length === 0 ? (
                            <p
                                className={cn(
                                    'mt-4 text-sm',
                                    isDark ? 'text-slate-400' : 'text-slate-500',
                                )}
                            >
                                As últimas senhas chamadas aparecerão aqui.
                            </p>
                        ) : (
                            <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-hidden">
                                {recentCalls.map((call) => (
                                    <li
                                        key={`${call.id}:${call.callCount}:${call.calledAt}`}
                                        className={cn(
                                            'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5',
                                            isDark
                                                ? 'border-white/10 bg-white/5'
                                                : 'border-slate-200 bg-slate-50',
                                        )}
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={cn(
                                                        'rounded-md border px-2 py-0.5 font-mono text-[clamp(0.9rem,1.25vw,1.35rem)] font-bold tabular-nums',
                                                        isDark
                                                            ? TV_PRIORITY_CLASSES[call.priority]
                                                            : TV_PRIORITY_LIGHT_CLASSES[
                                                                  call.priority
                                                              ],
                                                    )}
                                                >
                                                    {call.ticketCode}
                                                </span>
                                                {call.isRecall && (
                                                    <span
                                                        className={cn(
                                                            'text-[10px] font-semibold uppercase tracking-wide',
                                                            isDark
                                                                ? 'text-fuchsia-300'
                                                                : 'text-fuchsia-700',
                                                        )}
                                                    >
                                                        Rechamada
                                                    </span>
                                                )}
                                            </div>
                                            {call.patientLabel && (
                                                <p
                                                    className={cn(
                                                        'mt-1 truncate text-xs',
                                                        isDark
                                                            ? 'text-slate-300'
                                                            : 'text-slate-600',
                                                    )}
                                                >
                                                    {call.patientLabel}
                                                </p>
                                            )}
                                        </div>
                                        <div className="shrink-0 text-right">
                                            <p
                                                className={cn(
                                                    'text-[clamp(0.8rem,1vw,1.1rem)] font-semibold',
                                                    isDark ? 'text-slate-100' : 'text-slate-800',
                                                )}
                                            >
                                                {call.locationName ?? '—'}
                                            </p>
                                            <p
                                                className={cn(
                                                    'font-mono text-[11px] tabular-nums',
                                                    isDark ? 'text-slate-400' : 'text-slate-500',
                                                )}
                                            >
                                                {formatClinicTime(call.calledAt)}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {panel.showUpcomingQueue && (
                        <section
                            className={cn(
                                'shrink-0 rounded-[1.75rem] border p-4 shadow-xl',
                                isDark
                                    ? 'border-white/10 bg-slate-900/65 backdrop-blur'
                                    : 'border-slate-200 bg-white',
                            )}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <h2
                                    className={cn(
                                        'text-[clamp(0.75rem,1vw,1rem)] font-bold uppercase tracking-[0.18em]',
                                        isDark ? 'text-slate-300' : 'text-slate-600',
                                    )}
                                >
                                    Próximos
                                </h2>
                                <span
                                    className={cn(
                                        'rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
                                        isDark
                                            ? 'bg-white/10 text-slate-200'
                                            : 'bg-slate-100 text-slate-700',
                                    )}
                                >
                                    {upcomingQueue.length}
                                </span>
                            </div>
                            {upcomingQueue.length === 0 ? (
                                <p
                                    className={cn(
                                        'mt-2 text-xs',
                                        isDark ? 'text-slate-400' : 'text-slate-500',
                                    )}
                                >
                                    Nenhuma senha aguardando.
                                </p>
                            ) : (
                                <ul className="mt-3 grid max-h-[26vh] grid-cols-2 gap-1.5 overflow-hidden sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                                    {upcomingQueue.slice(0, 12).map((item, index) => (
                                        <li
                                            key={item.id}
                                            className={cn(
                                                'flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5',
                                                isDark
                                                    ? TV_PRIORITY_CLASSES[item.priority]
                                                    : TV_PRIORITY_LIGHT_CLASSES[item.priority],
                                            )}
                                        >
                                            <span className="font-mono text-sm font-bold tabular-nums">
                                                {item.ticketCode}
                                            </span>
                                            <span className="truncate text-[10px] opacity-80">
                                                {item.patientLabel ?? `${index + 1}º`}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}
                </aside>
            </main>

            <footer
                className={cn(
                    'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t pt-2 text-[clamp(0.65rem,0.8vw,0.82rem)]',
                    isDark
                        ? 'border-white/10 text-slate-400'
                        : 'border-slate-300/70 text-slate-500',
                )}
            >
                <span className="truncate">
                    {panel.footerMessage?.trim() ||
                        'Bem-vindo à clínica. Acompanhe a chamada da sua senha nesta tela.'}
                </span>
                <span className="font-mono tabular-nums">
                    {connection === 'online' ? 'Sincronizado' : 'Reconectando...'}
                </span>
            </footer>

            {!panel.isActive && (
                <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-6 text-center text-slate-100 backdrop-blur-sm">
                    <MonitorPlay className="h-12 w-12 text-slate-500" aria-hidden="true" />
                    <h2 className="font-display text-3xl font-bold text-white">
                        Painel desativado
                    </h2>
                    <p className="max-w-md text-sm text-slate-300">
                        Solicite à recepção para ativar este painel de TV.
                    </p>
                </div>
            )}

            {panel.isActive && !audioArmed && (
                <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-slate-950/95 px-6 text-center text-white backdrop-blur">
                    <BrandLogo
                        variant="full"
                        tone="dark"
                        imageClassName="h-[clamp(3rem,5vw,4.5rem)] w-auto max-w-[min(320px,70vw)]"
                    />
                    <div className="space-y-1">
                        <h2 className="font-display text-3xl font-bold">{panel.name}</h2>
                        <p className="text-sm text-slate-300">
                            Toque para liberar o áudio, entrar em tela cheia e manter a TV sempre
                            ativa.
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={activating}
                        onClick={() => void handleActivate()}
                        className="inline-flex cursor-pointer items-center gap-2.5 rounded-2xl bg-sky-500 px-6 py-4 text-base font-bold text-slate-950 shadow-xl transition-colors hover:bg-sky-400 disabled:cursor-wait disabled:opacity-70"
                    >
                        <Volume2 className="h-5 w-5" aria-hidden="true" />
                        <Maximize2 className="h-5 w-5" aria-hidden="true" />
                        <span>{activating ? 'Ativando...' : 'Ativar som e tela cheia'}</span>
                    </button>
                </div>
            )}
        </div>
    );
}
