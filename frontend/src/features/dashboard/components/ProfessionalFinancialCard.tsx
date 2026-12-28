import { APP_ROUTES } from '@/app/router/routeMeta';
import { formatCentsToBRL } from '@/features/financial/utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { AlertCircle, ArrowRight, RefreshCw, Wallet } from 'lucide-react';
import { Link } from 'react-router';

export interface ProfessionalFinancialTotals {
    eligibleProfessionalCents: number;
    awaitingProfessionalCents: number;
    paidOutProfessionalCents: number;
    eligibleItemsCount: number;
}

export interface ProfessionalFinancialCardProps {
    totals: ProfessionalFinancialTotals | undefined;
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
}

function FinancialLoadingSkeleton() {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Carregando resumo financeiro">
            <div className="space-y-2">
                <div className="h-3 w-36 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-8 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/70">
                <div className="h-4 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-4 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
        </div>
    );
}

export function ProfessionalFinancialCard({
    totals,
    isLoading,
    isError,
    error,
    onRetry,
}: ProfessionalFinancialCardProps) {
    const resolvedTotals: ProfessionalFinancialTotals = totals ?? {
        eligibleProfessionalCents: 0,
        awaitingProfessionalCents: 0,
        paidOutProfessionalCents: 0,
        eligibleItemsCount: 0,
    };
    const eligibleItemsLabel =
        resolvedTotals.eligibleItemsCount === 1
            ? '1 item elegível'
            : `${resolvedTotals.eligibleItemsCount} itens elegíveis`;

    return (
        <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <header className="flex items-start justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                            Meus repasses
                        </h2>
                        <span
                            title="Considera pedidos com data de ocorrência nos últimos 90 dias."
                            className="inline-flex items-center rounded-full border border-brand-200/80 bg-brand-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-200"
                        >
                            Últimos 90 dias
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Resumo dos seus valores financeiros no período.
                    </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
            </header>

            <div className="mt-4 flex-1">
                {isLoading ? (
                    <FinancialLoadingSkeleton />
                ) : isError ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">
                        <p className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Não foi possível carregar seus repasses.</span>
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
                    <dl className="space-y-4">
                        <div>
                            <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Disponível para repasse
                            </dt>
                            <dd className="mt-1 font-display text-2xl font-bold leading-tight tabular-nums text-brand-700 dark:text-brand-300">
                                {formatCentsToBRL(resolvedTotals.eligibleProfessionalCents)}
                            </dd>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {eligibleItemsLabel}
                            </p>
                        </div>
                        <div className="space-y-2.5 border-t border-slate-100 pt-4 text-xs dark:border-slate-800/70">
                            <div className="flex items-center justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">
                                    Aguardando pagamento
                                </dt>
                                <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                                    {formatCentsToBRL(resolvedTotals.awaitingProfessionalCents)}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <dt className="text-slate-500 dark:text-slate-400">Já recebido</dt>
                                <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                                    {formatCentsToBRL(resolvedTotals.paidOutProfessionalCents)}
                                </dd>
                            </div>
                        </div>
                    </dl>
                )}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800/70">
                <Link
                    to={APP_ROUTES.financialPayouts}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                >
                    Ver extrato financeiro
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
            </div>
        </section>
    );
}
