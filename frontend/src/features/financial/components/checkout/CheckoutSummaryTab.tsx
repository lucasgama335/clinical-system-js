import { cn } from '@/shared/utils/cn';
import type { ApiCheckoutProfessionalOption, FinancialPricingMode } from '../../types';
import type { computeCheckoutPreview } from '../../utils/checkoutCalculator';
import { formatBpsToPercent, formatCentsToBRL } from '../../utils/money';
import type { DraftItemRow } from './checkoutDraftHelpers';

interface CheckoutSummaryTabProps {
    hidden: boolean;
    effectivePricingMode: FinancialPricingMode;
    preview: ReturnType<typeof computeCheckoutPreview>;
    items: readonly DraftItemRow[];
    professionalsById: ReadonlyMap<string, ApiCheckoutProfessionalOption>;
}

export function CheckoutSummaryTab({
    hidden,
    effectivePricingMode,
    preview,
    items,
    professionalsById,
}: CheckoutSummaryTabProps) {
    return (
        <div role="tabpanel" className={cn('space-y-4', hidden && 'hidden')}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <span className="block text-[11px] text-slate-500">
                        Subtotal ({effectivePricingMode === 'installment' ? 'a prazo' : 'à vista'})
                    </span>
                    <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                        {formatCentsToBRL(preview.subtotalCents)}
                    </strong>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <span className="block text-[11px] text-slate-500">Desconto</span>
                    <strong className="mt-0.5 block font-mono text-sm text-amber-700 dark:text-amber-300">
                        - {formatCentsToBRL(preview.discountCents)}
                    </strong>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <span className="block text-[11px] text-slate-500">Taxas operadora</span>
                    <strong className="mt-0.5 block font-mono text-sm text-slate-800 dark:text-slate-200">
                        - {formatCentsToBRL(preview.totalFeeCents)}
                    </strong>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <span className="block text-[11px] text-slate-500">Materiais / Lab</span>
                    <strong className="mt-0.5 block font-mono text-sm text-slate-800 dark:text-slate-200">
                        - {formatCentsToBRL(preview.totalMaterialCostCents)}
                    </strong>
                </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 dark:border-sky-800/70 dark:bg-sky-950/30">
                    <span className="block text-sky-800 dark:text-sky-300">
                        Repasse total dos profissionais
                    </span>
                    <strong className="mt-0.5 block font-mono text-base text-sky-950 dark:text-sky-100">
                        {formatCentsToBRL(preview.professionalTotalCents)}
                    </strong>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                    <span className="block text-emerald-800 dark:text-emerald-300">
                        Resultado líquido da clínica
                    </span>
                    <strong className="mt-0.5 block font-mono text-base text-emerald-950 dark:text-emerald-100">
                        {formatCentsToBRL(preview.clinicTotalCents)}
                    </strong>
                </div>
            </div>
            {preview.items.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 dark:bg-slate-950 dark:border-slate-800">
                            <tr>
                                <th className="py-2 px-3">Item / Profissional</th>
                                <th className="py-2 px-3 text-right">Bruto</th>
                                <th className="py-2 px-3 text-right">Taxa</th>
                                <th className="py-2 px-3 text-right">Material</th>
                                <th className="py-2 px-3 text-right">Repasse</th>
                                <th className="py-2 px-3 text-right">Clínica</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {preview.items.map((calc, idx) => {
                                const draftRow = items[idx];
                                const prof = draftRow?.professionalId
                                    ? professionalsById.get(draftRow.professionalId)
                                    : undefined;
                                return (
                                    <tr key={draftRow?.rowKey ?? idx}>
                                        <td className="py-2 px-3">
                                            <div className="font-medium text-slate-900 dark:text-white">
                                                {draftRow?.quantity ?? 1}x {draftRow?.serviceName}
                                            </div>
                                            <div className="text-[11px] text-slate-500">
                                                {prof?.name ?? 'Profissional'} ·{' '}
                                                {formatBpsToPercent(calc.professionalPercentageBps)}{' '}
                                                ({calc.commissionBase === 'net' ? 'Líq.' : 'Bruto'})
                                            </div>
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono">
                                            {formatCentsToBRL(calc.grossAmountCents)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono text-slate-500">
                                            {formatCentsToBRL(calc.allocatedFeeCents)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono text-slate-500">
                                            {formatCentsToBRL(calc.materialCostCents)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono font-semibold text-sky-700 dark:text-sky-300">
                                            {formatCentsToBRL(calc.professionalAmountCents)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                                            {formatCentsToBRL(calc.clinicAmountCents)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
