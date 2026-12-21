import type {
    ApiCheckoutProfessionalOption,
    ApiPaymentMethod,
    ClinicalServiceCategory,
    CommissionBase,
    FinancialOrderStatus,
    FinancialPricingMode,
} from '../types';

export interface PreviewOrderItemInput {
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string;
    quantity: number;
    unitPriceCents: number;
    materialCostCents: number;
}

export interface PreviewPaymentInput {
    paymentMethodId: string;
    installments: number;
    grossAmountCents: number;
}

export interface PreviewCalculatedItem {
    serviceName: string;
    professionalName: string;
    subtotalCents: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    netAmountCents: number;
    materialCostCents: number;
    commissionBase: CommissionBase;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
    exceedsNetByMaterial: boolean;
}

export interface PreviewOrderSummary {
    status: FinancialOrderStatus;
    subtotalCents: number;
    discountCents: number;
    grossTotalCents: number;
    totalPaidCents: number;
    remainingCents: number;
    totalFeeCents: number;
    totalMaterialCostCents: number;
    netTotalCents: number;
    professionalTotalCents: number;
    clinicTotalCents: number;
    items: PreviewCalculatedItem[];
    paymentFees: number[];
    overpaid: boolean;
}

export function resolveAutoPricingModePreview(
    payments: readonly PreviewPaymentInput[],
    methodsById: ReadonlyMap<string, ApiPaymentMethod>,
): FinancialPricingMode {
    const hasInstallmentMethod = payments.some(
        (p) => methodsById.get(p.paymentMethodId)?.pricingMode === 'installment',
    );
    return hasInstallmentMethod ? 'installment' : 'cash';
}

export function allocateProportionallyPreview(
    totalToAllocate: number,
    weights: readonly number[],
): number[] {
    if (weights.length === 0) return [];
    if (totalToAllocate === 0) return weights.map(() => 0);

    const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
    if (totalWeight <= 0) {
        const result = weights.map(() => 0);
        result[result.length - 1] = totalToAllocate;
        return result;
    }

    const allocations = new Array<number>(weights.length).fill(0);
    const remainders: { index: number; remainder: number; weight: number }[] = [];
    let allocatedSum = 0;

    for (let i = 0; i < weights.length; i++) {
        const weight = Math.max(0, weights[i]);
        const numerator = totalToAllocate * weight;
        const baseShare = Math.floor(numerator / totalWeight);
        allocations[i] = baseShare;
        allocatedSum += baseShare;
        remainders.push({ index: i, remainder: numerator % totalWeight, weight });
    }

    const remaining = totalToAllocate - allocatedSum;
    if (remaining > 0) {
        remainders.sort((a, b) => {
            if (b.remainder !== a.remainder) return b.remainder - a.remainder;
            if (b.weight !== a.weight) return b.weight - a.weight;
            return b.index - a.index;
        });
        for (let r = 0; r < remaining; r++) {
            const target = remainders[r % remainders.length];
            allocations[target.index] += 1;
        }
    }

    return allocations;
}

export function computeCheckoutPreview(params: {
    items: readonly PreviewOrderItemInput[];
    payments: readonly PreviewPaymentInput[];
    discountCents: number;
    methodsById: ReadonlyMap<string, ApiPaymentMethod>;
    professionalsById: ReadonlyMap<string, ApiCheckoutProfessionalOption>;
}): PreviewOrderSummary {
    const itemSubtotals = params.items.map(
        (item) => Math.max(0, item.unitPriceCents) * item.quantity,
    );
    const subtotalCents = itemSubtotals.reduce((acc, v) => acc + v, 0);
    const safeDiscount = Math.min(subtotalCents, Math.max(0, params.discountCents));
    const grossTotalCents = subtotalCents - safeDiscount;

    const paymentFees = params.payments.map((payment) => {
        const method = params.methodsById.get(payment.paymentMethodId);
        if (!method) return 0;
        const feeEntry = method.fees.find((f) => f.installments === payment.installments);
        const feeBps = feeEntry ? feeEntry.feeBps : method.defaultFeeBps;
        return Math.round((Math.max(0, payment.grossAmountCents) * feeBps) / 10000);
    });

    const totalPaidCents = params.payments.reduce(
        (acc, p) => acc + Math.max(0, p.grossAmountCents),
        0,
    );
    const totalFeeCents = paymentFees.reduce((acc, f) => acc + f, 0);
    const netTotalCents = totalPaidCents - totalFeeCents;

    const discountAllocations = allocateProportionallyPreview(safeDiscount, itemSubtotals);
    const itemGrossAmounts = itemSubtotals.map((sub, idx) => sub - (discountAllocations[idx] ?? 0));
    const feeAllocations = allocateProportionallyPreview(totalFeeCents, itemGrossAmounts);

    const calculatedItems: PreviewCalculatedItem[] = params.items.map((item, idx) => {
        const prof = params.professionalsById.get(item.professionalId);
        const exception = item.serviceId
            ? prof?.serviceExceptions.find((exc) => exc.serviceId === item.serviceId)
            : undefined;
        const percentageBps = exception?.percentageBps ?? prof?.defaultPercentageBps ?? 0;
        const commissionBase: CommissionBase = prof?.commissionBase ?? 'net';

        const grossAmountCents = itemGrossAmounts[idx] ?? 0;
        const allocatedFeeCents = feeAllocations[idx] ?? 0;
        const netAmountCents = grossAmountCents - allocatedFeeCents;
        const materialCostCents = Math.max(0, item.materialCostCents);

        const baseAmount =
            commissionBase === 'net'
                ? Math.max(0, netAmountCents - materialCostCents)
                : Math.max(0, grossAmountCents - materialCostCents);

        const professionalAmountCents = Math.round((baseAmount * percentageBps) / 10000);
        const clinicAmountCents = netAmountCents - materialCostCents - professionalAmountCents;

        return {
            serviceName: item.serviceName,
            professionalName: prof?.name ?? 'Profissional',
            subtotalCents: itemSubtotals[idx] ?? 0,
            grossAmountCents,
            allocatedFeeCents,
            netAmountCents,
            materialCostCents,
            commissionBase,
            professionalPercentageBps: percentageBps,
            professionalAmountCents,
            clinicAmountCents,
            exceedsNetByMaterial: materialCostCents > netAmountCents,
        };
    });

    const totalMaterialCostCents = calculatedItems.reduce((acc, i) => acc + i.materialCostCents, 0);
    const professionalTotalCents = calculatedItems.reduce(
        (acc, i) => acc + i.professionalAmountCents,
        0,
    );
    const clinicTotalCents = calculatedItems.reduce((acc, i) => acc + i.clinicAmountCents, 0);
    const remainingCents = grossTotalCents - totalPaidCents;

    let status: FinancialOrderStatus;
    if (grossTotalCents === 0) {
        status = params.items.length > 0 ? 'paid' : 'pending';
    } else if (totalPaidCents === 0) {
        status = 'pending';
    } else if (totalPaidCents < grossTotalCents) {
        status = 'partial';
    } else {
        status = 'paid';
    }

    return {
        status,
        subtotalCents,
        discountCents: safeDiscount,
        grossTotalCents,
        totalPaidCents,
        remainingCents,
        totalFeeCents,
        totalMaterialCostCents,
        netTotalCents,
        professionalTotalCents,
        clinicTotalCents,
        items: calculatedItems,
        paymentFees,
        overpaid: totalPaidCents > grossTotalCents,
    };
}
