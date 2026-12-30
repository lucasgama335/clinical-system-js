import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { CreditCard, Trash2 } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { ApiFinancialOrder, ApiPaymentMethod } from '../../types';
import {
    formatBpsToPercent,
    formatBrlCurrencyMask,
    formatCentsToBRL,
    parseInputToCents,
} from '../../utils/money';
import type { DraftPaymentRow } from './checkoutDraftHelpers';

interface CheckoutPaymentsTabProps {
    hidden: boolean;
    isFullEditable: boolean;
    isSettlePartialOnly: boolean;
    existingOrder: ApiFinancialOrder | null;
    payments: readonly DraftPaymentRow[];
    setPayments: Dispatch<SetStateAction<DraftPaymentRow[]>>;
    eligiblePaymentMethods: readonly ApiPaymentMethod[];
    eligiblePaymentMethodsById: ReadonlyMap<string, ApiPaymentMethod>;
    fallbackEligibleMethodId: string;
    methodsById: ReadonlyMap<string, ApiPaymentMethod>;
    remainingCents: number;
    notes: string;
    onChangeNotes: (value: string) => void;
    onAddPaymentRow: () => void;
    onFillRemainingOnRow: (rowKey: string) => void;
}

export function CheckoutPaymentsTab({
    hidden,
    isFullEditable,
    isSettlePartialOnly,
    existingOrder,
    payments,
    setPayments,
    eligiblePaymentMethods,
    eligiblePaymentMethodsById,
    fallbackEligibleMethodId,
    methodsById,
    remainingCents,
    notes,
    onChangeNotes,
    onAddPaymentRow,
    onFillRemainingOnRow,
}: CheckoutPaymentsTabProps) {
    const canEditPayments = isFullEditable || isSettlePartialOnly;

    return (
        <div role="tabpanel" className={cn('space-y-4', hidden && 'hidden')}>
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {isSettlePartialOnly
                            ? 'Registrar novo(s) pagamento(s)'
                            : 'Formas de pagamento'}
                    </h3>
                    {canEditPayments && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<CreditCard className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={onAddPaymentRow}
                        >
                            Adicionar pagamento
                        </Button>
                    )}
                </div>
                {isSettlePartialOnly && existingOrder && existingOrder.payments.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950/40">
                        <p className="font-semibold text-slate-700 dark:text-slate-300">
                            Pagamentos já registrados (
                            {formatCentsToBRL(existingOrder.totalPaidCents)})
                        </p>
                        {existingOrder.payments.map((p) => (
                            <div
                                key={p.id}
                                className="flex justify-between text-slate-600 dark:text-slate-400"
                            >
                                <span>
                                    {p.paymentMethodName} ({p.installments}x)
                                </span>
                                <span className="font-mono">
                                    {formatCentsToBRL(p.grossAmountCents)}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
                {payments.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        Nenhum pagamento adicionado — a comanda será salva como Pendente.
                    </p>
                ) : (
                    <div className="space-y-2.5">
                        {payments.map((row) => {
                            const resolvedMethodId = eligiblePaymentMethodsById.has(
                                row.paymentMethodId,
                            )
                                ? row.paymentMethodId
                                : fallbackEligibleMethodId;
                            const method = methodsById.get(resolvedMethodId);
                            const maxInst = method?.supportsInstallments
                                ? method.maxInstallments
                                : 1;
                            const resolvedInstallments = method?.supportsInstallments
                                ? Math.min(row.installments, maxInst)
                                : 1;
                            const feeEntry = method?.fees.find(
                                (f) => f.installments === resolvedInstallments,
                            );
                            const feeBps = feeEntry
                                ? feeEntry.feeBps
                                : (method?.defaultFeeBps ?? 0);
                            const grossCents = parseInputToCents(row.amountRaw) ?? 0;
                            const feeCents = Math.round((grossCents * feeBps) / 10000);
                            return (
                                <div
                                    key={row.rowKey}
                                    className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px_180px_auto] gap-2.5 items-end rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/30"
                                >
                                    <Select
                                        id={`pay-method-${row.rowKey}`}
                                        label="Meio de pagamento"
                                        disabled={!canEditPayments}
                                        value={resolvedMethodId}
                                        onChange={(e) => {
                                            const nextMethod = methodsById.get(e.target.value);
                                            setPayments((prev) =>
                                                prev.map((p) =>
                                                    p.rowKey === row.rowKey
                                                        ? {
                                                              ...p,
                                                              paymentMethodId: e.target.value,
                                                              installments:
                                                                  nextMethod?.supportsInstallments
                                                                      ? Math.min(
                                                                            p.installments,
                                                                            nextMethod.maxInstallments,
                                                                        )
                                                                      : 1,
                                                          }
                                                        : p,
                                                ),
                                            );
                                        }}
                                    >
                                        {eligiblePaymentMethods.length === 0 && (
                                            <option value="">
                                                Nenhum meio de pagamento vinculado
                                            </option>
                                        )}
                                        {eligiblePaymentMethods.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {m.name}
                                            </option>
                                        ))}
                                    </Select>
                                    <Select
                                        id={`pay-inst-${row.rowKey}`}
                                        label="Parcelas"
                                        disabled={!canEditPayments || !method?.supportsInstallments}
                                        value={String(resolvedInstallments)}
                                        onChange={(e) => {
                                            const inst = Number(e.target.value) || 1;
                                            setPayments((prev) =>
                                                prev.map((p) =>
                                                    p.rowKey === row.rowKey
                                                        ? { ...p, installments: inst }
                                                        : p,
                                                ),
                                            );
                                        }}
                                    >
                                        {Array.from({ length: maxInst }, (_, idx) => idx + 1).map(
                                            (inst) => (
                                                <option key={inst} value={inst}>
                                                    {inst}x
                                                </option>
                                            ),
                                        )}
                                    </Select>
                                    <Input
                                        id={`pay-amt-${row.rowKey}`}
                                        label="Valor (R$)"
                                        inputMode="numeric"
                                        placeholder="R$ 0,00"
                                        disabled={!canEditPayments}
                                        value={row.amountRaw}
                                        onChange={(e) =>
                                            setPayments((prev) =>
                                                prev.map((p) =>
                                                    p.rowKey === row.rowKey
                                                        ? {
                                                              ...p,
                                                              amountRaw: formatBrlCurrencyMask(
                                                                  e.target.value,
                                                                  p.amountRaw,
                                                              ),
                                                          }
                                                        : p,
                                                ),
                                            )
                                        }
                                        labelAction={
                                            canEditPayments && remainingCents > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => onFillRemainingOnRow(row.rowKey)}
                                                    className="text-[11px] font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 cursor-pointer"
                                                >
                                                    Restante
                                                </button>
                                            ) : undefined
                                        }
                                        helperText={
                                            feeCents > 0
                                                ? `Taxa ${formatBpsToPercent(feeBps)}: ${formatCentsToBRL(feeCents)}`
                                                : undefined
                                        }
                                    />
                                    {canEditPayments && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            aria-label="Remover pagamento"
                                            className="text-red-600 hover:bg-red-50 dark:text-red-400"
                                            onClick={() =>
                                                setPayments((prev) =>
                                                    prev.filter((p) => p.rowKey !== row.rowKey),
                                                )
                                            }
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
            <Textarea
                id="checkout-notes"
                label="Observações financeiras"
                rows={3}
                maxLength={500}
                disabled={!isFullEditable}
                placeholder="Observações sobre negociação, comprovante ou material..."
                value={notes}
                onChange={(e) => onChangeNotes(e.target.value)}
            />
        </div>
    );
}
