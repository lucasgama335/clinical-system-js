import type { SeasonalOverrideMode } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { Moon, Sun, Sunrise } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import { WelcomeMascot } from './WelcomeMascot';

export interface WelcomeHeroCardProps {
    userName?: string;
    fallbackTitle?: string;
    todayCount?: number;
    description?: ReactNode;
    dateLabel?: string;
    actions?: ReactNode;
    seasonalEnabled?: boolean;
    seasonalOverride?: SeasonalOverrideMode;
    reducedMotion?: boolean;
    referenceDate?: Date;
    className?: string;
}

function getTimeOfDayGreeting(now: Date = new Date()): { label: string; icon: typeof Sun } {
    const hour = now.getHours();
    if (hour < 12) return { label: 'Bom dia', icon: Sunrise };
    if (hour < 18) return { label: 'Boa tarde', icon: Sun };
    return { label: 'Boa noite', icon: Moon };
}

function formatTodayPtBr(date: Date = new Date()): string {
    const formatted = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function WelcomeHeroCard({
    userName = '',
    fallbackTitle = 'Visão geral',
    todayCount = 0,
    description,
    dateLabel,
    actions,
    seasonalEnabled = true,
    seasonalOverride = 'auto',
    reducedMotion = false,
    referenceDate,
    className,
}: WelcomeHeroCardProps) {
    const osReducedMotion = useReducedMotion();
    const disableMotion = reducedMotion || Boolean(osReducedMotion);

    const firstName = userName.trim().split(/\s+/)[0] || '';
    const greeting = useMemo(() => getTimeOfDayGreeting(referenceDate), [referenceDate]);
    const GreetingIcon = greeting.icon;
    const resolvedDateLabel = useMemo(
        () => dateLabel ?? formatTodayPtBr(referenceDate),
        [dateLabel, referenceDate],
    );

    const motionProps = disableMotion
        ? {}
        : {
              initial: { opacity: 0, y: 12 },
              animate: { opacity: 1, y: 0 },
              transition: { duration: 0.34, ease: [0.16, 1, 0.3, 1] as const },
          };

    return (
        <motion.section
            {...motionProps}
            aria-label="Boas-vindas"
            className={cn(
                'relative overflow-hidden rounded-2xl border border-slate-200 bg-linear-to-br from-brand-50/75 via-white to-white px-5 py-5 sm:px-7 sm:py-6 dark:border-slate-800 dark:from-brand-950/50 dark:via-slate-900 dark:to-slate-900',
                className,
            )}
        >
            <div className="flex flex-col-reverse items-start justify-between gap-5 md:flex-row md:items-center">
                <div className="min-w-0 max-w-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-brand-700 dark:text-brand-300">
                        <GreetingIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{greeting.label}</span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                            {resolvedDateLabel}
                        </span>
                    </div>

                    <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                        {firstName ? `Olá, ${firstName}` : fallbackTitle}
                    </h1>

                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {description ??
                            (todayCount > 0 ? (
                                <>
                                    Você tem{' '}
                                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                        {todayCount}
                                    </span>{' '}
                                    {todayCount === 1
                                        ? 'atendimento previsto para hoje na agenda.'
                                        : 'atendimentos previstos para hoje na agenda.'}{' '}
                                    Acompanhe o fluxo do dia e a estrutura administrativa por aqui.
                                </>
                            ) : (
                                'Visão geral da agenda, estrutura de acessos, departamentos e atividade recente da organização.'
                            ))}
                    </p>

                    {actions && (
                        <div className="mt-5 flex flex-wrap items-center gap-2.5">{actions}</div>
                    )}
                </div>

                <div className="self-center md:self-auto shrink-0">
                    <WelcomeMascot
                        todayCount={todayCount}
                        seasonalEnabled={seasonalEnabled}
                        seasonalOverride={seasonalOverride}
                        reducedMotion={reducedMotion}
                    />
                </div>
            </div>
        </motion.section>
    );
}
