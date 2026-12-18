import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ClipboardList, Loader2, Printer, RotateCcw, Wallet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fetchProfessionalPayoutDetail, useReopenProfessionalPayout } from '../api/financialApi';
import { financialKeys } from '../api/financialKeys';
import type { ApiProfessionalPayoutDetail } from '../types';
import { formatBpsToPercent, formatCentsToBRL } from '../utils/money';
import { printProfessionalPayout } from '../utils/printProfessionalPayout';

interface ProfessionalPayoutDetailModalProps {
    payoutId: string | null;
    onClose: () => void;
    onReopened?: (updated: ApiProfessionalPayoutDetail) => void;
}

type PayoutModalTab = 'summary' | 'items';

function PayoutDetailContent({
    payoutId,
    onClose,
    onReopened,
}: {
    payoutId: string;
    onClose: () => void;
    onReopened?: (updated: ApiProfessionalPayoutDetail) => void;
}) {
    const addToast = useAppStore((s) => s.addToast);
    const status = useAuthStore((s) => s.status);
    const { can } = useMyPermissions();
    const canManagePayouts = can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE);

    const {
        data: payout,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: financialKeys.payoutDetail(payoutId),
        queryFn: () => fetchProfessionalPayoutDetail(payoutId),
        enabled: status === 'authenticated' && Boolean(payoutId),
        staleTime: 15 * 1000,
    });

    const reopenMutation = useReopenProfessionalPayout();
    const [activeTab, setActiveTab] = useState<PayoutModalTab>('summary');
    const [showReopenForm, setShowReopenForm] = useState(false);
    const [reason, setReason] = useState('');
    const [reopenError, setReopenError] = useState<string | null>(null);
    const [isPrinting, setIsPrinting] = useState(false);

    const handlePrint = async () => {
        if (!payout) return;
        setIsPrinting(true);
        try {
            await printProfessionalPayout(payout);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir o demonstrativo',
                description: getApiErrorMessage(err),
            });
        } finally {
            setIsPrinting(false);
        }
    };

    const handleConfirmReopen = async (event: FormEvent) => {
        event.preventDefault();
        if (!payout) return;
        setReopenError(null);
        const trimmed = reason.trim();
        if (trimmed.length < 3) {
            setReopenError('Informe um motivo com ao menos 3 caracteres.');
            return;
        }
        try {
            const updated = await reopenMutation.mutateAsync({
                payoutId: payout.id,
                payload: { reason: trimmed },
            });
            addToast({
                variant: 'success',
                title: 'Lote de repasse estornado',
                description: 'Os itens foram liberados e destravados para edição/novo fechamento.',
            });
            onReopened?.(updated);
            onClose();
        } catch (err) {
            setReopenError(getApiErrorMessage(err));
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando demonstrativo...</span>
            </div>
        );
    }

    if (isError || !payout) {
        return (
            <div className="space-y-3 py-6 text-center text-sm text-red-600 dark:text-red-400">
                <p>{getApiErrorMessage(error)}</p>
                <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </div>
        );
    }

    const councilLabel = formatProfessionalCouncilLabel(payout);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
                <div>
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">
                        {payout.professionalName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {councilLabel ? `${councilLabel} · ` : ''}
                        Período {formatDateBr(payout.periodStart)} a{' '}
                        {formatDateBr(payout.periodEnd)}
                        {' · '}
                        Pago em {formatDateTime(payout.paidAt, { withSeconds: false })}
                    </p>
                </div>

                <span
                    className={cn(
                        'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                        payout.status === 'paid'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200',
                    )}
                >
                    {payout.status === 'paid' ? 'Quitado' : 'Estornado'}
                </span>
            </div>

            <nav
                role="tablist"
                aria-label="Seções do demonstrativo de repasse"
                className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'summary'}
                    onClick={() => setActiveTab('summary')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'summary'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Resumo do lote</span>
                </button>

                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'items'}
                    onClick={() => setActiveTab('items')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'items'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Itens incluídos</span>
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {payout.itemsSnapshot.length}
                    </span>
                </button>
            </nav>

            {activeTab === 'summary' && (
                <div role="tabpanel" className="space-y-4">
                    {payout.status === 'cancelled' && payout.cancellationReason && (
                        <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                            <strong>Motivo do estorno:</strong> {payout.cancellationReason}
                        </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <span className="text-slate-500">Bruto dos itens</span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                {formatCentsToBRL(payout.grossTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <span className="text-slate-500">Taxas deduzidas</span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                - {formatCentsToBRL(payout.feeTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <span className="text-slate-500">Materiais / Lab</span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                - {formatCentsToBRL(payout.materialCostTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <span className="text-slate-500">Líquido apurado</span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                {formatCentsToBRL(payout.netTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                            <span className="text-emerald-800 dark:text-emerald-300">
                                Total Repassado
                            </span>
                            <strong className="mt-0.5 block font-mono text-sm text-emerald-900 dark:text-emerald-200">
                                {formatCentsToBRL(payout.professionalTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <span className="text-slate-500">Margem Clínica</span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                {formatCentsToBRL(payout.clinicTotalCents)}
                            </strong>
                        </div>
                    </div>

                    {payout.notes && (
                        <p className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                            <strong>Observações:</strong> {payout.notes}
                        </p>
                    )}

                    {showReopenForm && (
                        <form
                            onSubmit={(e) => void handleConfirmReopen(e)}
                            className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-3.5 dark:border-red-900/60 dark:bg-red-950/30"
                        >
                            <div className="flex items-start gap-2 text-xs text-red-800 dark:text-red-200">
                                <AlertTriangle
                                    className="h-4 w-4 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <span>
                                    Estornar este lote irá marcá-lo como <strong>Estornado</strong>{' '}
                                    e liberar os {payout.itemsCount} itens para edição ou novo
                                    fechamento.
                                </span>
                            </div>
                            {reopenError && (
                                <p className="text-xs font-medium text-red-700 dark:text-red-300">
                                    {reopenError}
                                </p>
                            )}
                            <Input
                                id="reopen-payout-reason"
                                label="Motivo do estorno"
                                requiredMark
                                maxLength={300}
                                placeholder="Ex.: Ajuste de custo de material ou correção de pagamento"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                            />
                            <div className="flex justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={reopenMutation.isPending}
                                    onClick={() => setShowReopenForm(false)}
                                >
                                    Voltar
                                </Button>
                                <Button
                                    type="submit"
                                    variant="danger"
                                    size="sm"
                                    loading={reopenMutation.isPending}
                                >
                                    Confirmar estorno
                                </Button>
                            </div>
                        </form>
                    )}
                </div>
            )}

            {activeTab === 'items' && (
                <div
                    role="tabpanel"
                    className="max-h-105 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800"
                >
                    <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                            <tr>
                                <th className="py-2.5 px-3">Data</th>
                                <th className="py-2.5 px-3">Paciente / Serviço</th>
                                <th className="py-2.5 px-3 text-right">Bruto</th>
                                <th className="py-2.5 px-3 text-right">Taxa</th>
                                <th className="py-2.5 px-3 text-right">Material</th>
                                <th className="py-2.5 px-3 text-right">Regra</th>
                                <th className="py-2.5 px-3 text-right">Repasse</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {payout.itemsSnapshot.map((item) => (
                                <tr key={item.itemId}>
                                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                                        {formatDateTime(item.occurredAt, { withSeconds: false })}
                                    </td>
                                    <td className="py-2.5 px-3">
                                        <div className="font-medium text-slate-900 dark:text-white">
                                            {item.quantity}x {item.serviceName}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            {item.patientName}
                                            {item.materialCostNotes
                                                ? ` · ${item.materialCostNotes}`
                                                : ''}
                                        </div>
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono">
                                        {formatCentsToBRL(item.grossAmountCents)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                                        {formatCentsToBRL(item.allocatedFeeCents)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                                        {formatCentsToBRL(item.materialCostCents)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                                        {formatBpsToPercent(item.professionalPercentageBps)} (
                                        {item.commissionBase === 'net' ? 'Líq.' : 'Bruto'})
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                                        {formatCentsToBRL(item.professionalAmountCents)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                {payout.status === 'paid' && canManagePayouts && !showReopenForm ? (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:bg-red-50 dark:text-red-400"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => {
                            setActiveTab('summary');
                            setShowReopenForm(true);
                        }}
                    >
                        Estornar / Reabrir lote
                    </Button>
                ) : (
                    <span />
                )}

                <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button
                        type="button"
                        variant="primary"
                        loading={isPrinting}
                        leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => void handlePrint()}
                    >
                        Imprimir PDF A4
                    </Button>
                </div>
            </div>
        </div>
    );
}

export function ProfessionalPayoutDetailModal({
    payoutId,
    onClose,
    onReopened,
}: ProfessionalPayoutDetailModalProps) {
    return (
        <Modal
            open={payoutId !== null}
            onClose={onClose}
            size="2xl"
            title="Demonstrativo de Lote de Repasse"
            description="Detalhamento dos atendimentos incluídos, deduções de taxas/materiais e impressão."
        >
            {payoutId && (
                <PayoutDetailContent
                    key={payoutId}
                    payoutId={payoutId}
                    onClose={onClose}
                    onReopened={onReopened}
                />
            )}
        </Modal>
    );
}
