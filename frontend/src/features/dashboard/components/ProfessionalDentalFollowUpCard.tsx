import { APP_ROUTES } from '@/app/router/routeMeta';
import { DENTAL_FOLLOWUP_STAGES } from '@/features/dental-followups/constants';
import type { DentalFollowupProfessionalSummary } from '@/features/dental-followups/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, ArrowRight, ClipboardList, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';

const INTEGER_FORMATTER = new Intl.NumberFormat('pt-BR');

function formatInteger(value: number): string {
    return INTEGER_FORMATTER.format(value);
}

export interface ProfessionalDentalFollowUpCardProps {
    summary: DentalFollowupProfessionalSummary | undefined;
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
}

function FollowUpLoadingSkeleton() {
    return (
        <div
            className="grid grid-cols-1 gap-3 lg:grid-cols-[220px_minmax(0,1fr)]"
            aria-busy="true"
            aria-label="Carregando resumo do FollowUp Odontológico"
        >
            <div className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
                {DENTAL_FOLLOWUP_STAGES.map((stage) => (
                    <div
                        key={stage.stage}
                        className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70"
                    />
                ))}
            </div>
        </div>
    );
}

export function ProfessionalDentalFollowUpCard({
    summary,
    isLoading,
    isError,
    error,
    onRetry,
}: ProfessionalDentalFollowUpCardProps) {
    const resolved = summary ?? {
        total: 0,
        inProgress: 0,
        completed: 0,
        countsByStage: {
            pre_lab: 0,
            sent: 0,
            lab: 0,
            scheduled: 0,
            done: 0,
        },
    };
    const servicesLabel =
        resolved.total === 1 ? '1 serviço' : `${formatInteger(resolved.total)} serviços`;
    const completedPercentage =
        resolved.total > 0 ? Math.round((resolved.completed / resolved.total) * 100) : 0;

    return (
        <section
            aria-label="Resumo do FollowUp Odontológico"
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        aria-hidden="true"
                    >
                        <ClipboardList className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                            FollowUp Odontológico
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Resumo dos seus serviços odontológicos por etapa.
                        </p>
                    </div>
                </div>
                <Link
                    to={APP_ROUTES.dentalFollowUp}
                    className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'shrink-0')}
                >
                    Abrir FollowUp
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
            </header>

            <div className="mt-4">
                {isLoading ? (
                    <FollowUpLoadingSkeleton />
                ) : isError ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">
                        <p className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                Não foi possível carregar o resumo do FollowUp Odontológico.
                            </span>
                        </p>
                        <p className="mt-1 text-red-600 dark:text-red-300">
                            {getApiErrorMessage(error)}
                        </p>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="mt-2 min-h-8 px-2.5 text-xs"
                            onClick={onRetry}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
                        <div className="flex flex-col justify-between rounded-xl border border-brand-100 bg-brand-50/60 p-4 dark:border-brand-500/20 dark:bg-brand-500/10">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700/80 dark:text-brand-200/80">
                                    Em andamento
                                </p>
                                <p className="mt-1 font-display text-3xl font-bold leading-tight tabular-nums text-brand-800 dark:text-brand-100">
                                    {formatInteger(resolved.inProgress)}
                                </p>
                                <p className="mt-1 text-xs leading-snug text-slate-600 dark:text-slate-300">
                                    {resolved.total === 0
                                        ? 'Nenhum serviço cadastrado ainda.'
                                        : `${formatInteger(resolved.completed)} ${
                                              resolved.completed === 1 ? 'realizado' : 'realizados'
                                          } · ${servicesLabel} no total`}
                                </p>
                            </div>
                            <div
                                className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/80 dark:bg-slate-950/40"
                                role="presentation"
                                aria-hidden="true"
                            >
                                <div
                                    className="h-full rounded-full bg-brand-600 transition-[width] dark:bg-brand-400"
                                    style={{ width: `${completedPercentage}%` }}
                                />
                            </div>
                        </div>

                        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
                            {DENTAL_FOLLOWUP_STAGES.map((stage) => {
                                const count = resolved.countsByStage[stage.stage];
                                return (
                                    <li
                                        key={stage.stage}
                                        title={stage.description}
                                        className={cn('rounded-xl border p-3', stage.columnClass)}
                                    >
                                        <div className="flex items-center gap-1.5">
                                            <span
                                                className={cn(
                                                    'h-2 w-2 shrink-0 rounded-full',
                                                    stage.dotClass,
                                                )}
                                                aria-hidden="true"
                                            />
                                            <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                                {stage.shortLabel}
                                            </span>
                                        </div>
                                        <p className="mt-1.5 font-display text-2xl font-bold leading-none tabular-nums text-slate-950 dark:text-white">
                                            {formatInteger(count)}
                                        </p>
                                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                            {count === 1 ? 'serviço' : 'serviços'}
                                        </p>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}
            </div>
        </section>
    );
}
