import { AppError } from '@/common/exceptions/AppError';
import type { ClinicalServiceCategory, CommissionBase, FinancialOrderStatus, FinancialPricingMode } from '@/database/schemas/financial.schema';

export interface CalculatorItemInput {
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string | null;
    professionalName: string;
    departmentId?: string | null;
    departmentName?: string | null;
    quantity: number;
    unitPriceCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    professionalPercentageBps: number;
}

export interface CalculatorPaymentInput {
    paymentMethodId: string | null;
    paymentMethodName: string;
    installments: number;
    grossAmountCents: number;
    feeBps: number;
    paidAt: Date;
}

export interface CalculatedOrderPayment {
    paymentMethodId: string | null;
    paymentMethodName: string;
    installments: number;
    grossAmountCents: number;
    feeBps: number;
    feeCents: number;
    netAmountCents: number;
    paidAt: Date;
}

export interface CalculatedOrderItem {
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string | null;
    professionalName: string;
    departmentId: string | null;
    departmentName: string | null;
    quantity: number;
    unitPriceCents: number;
    allocatedDiscountCents: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    netAmountCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
    payoutId: string | null;
}

export interface CalculatedOrderSummary {
    status: FinancialOrderStatus;
    subtotalCents: number;
    discountCents: number;
    grossTotalCents: number;
    totalPaidCents: number;
    totalFeeCents: number;
    totalMaterialCostCents: number;
    netTotalCents: number;
    items: CalculatedOrderItem[];
    payments: CalculatedOrderPayment[];
}

export function resolveAutoPricingMode(paymentPricingModes: readonly FinancialPricingMode[]): FinancialPricingMode {
    return paymentPricingModes.some((mode) => mode === 'installment') ? 'installment' : 'cash';
}

export function allocateProportionally(totalToAllocate: number, weights: readonly number[]): number[] {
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
        remainders.push({
            index: i,
            remainder: numerator % totalWeight,
            weight,
        });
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

export function calculateFinancialOrder(input: {
    items: readonly CalculatorItemInput[];
    payments: readonly CalculatorPaymentInput[];
    discountCents: number;
    settleZeroOrder?: boolean;
}): CalculatedOrderSummary {
    if (input.items.length === 0) {
        throw new AppError('Informe ao menos um item de serviço para a comanda.', 400);
    }

    const itemSubtotals = input.items.map((item) => item.unitPriceCents * item.quantity);
    const subtotalCents = itemSubtotals.reduce((acc, val) => acc + val, 0);

    if (input.discountCents < 0) {
        throw new AppError('O desconto não pode ser negativo.', 400);
    }
    if (input.discountCents > subtotalCents) {
        throw new AppError('O desconto não pode ser maior que o subtotal dos serviços.', 400);
    }

    const MAX_INT4_CENTS = 2_000_000_000;
    const grossTotalCents = subtotalCents - input.discountCents;
    if (subtotalCents > MAX_INT4_CENTS || grossTotalCents > MAX_INT4_CENTS) {
        throw new AppError('O valor total do lançamento excede o limite suportado.', 400, 'FINANCIAL_ORDER_AMOUNT_OVERFLOW');
    }

    const calculatedPayments: CalculatedOrderPayment[] = input.payments.map((payment) => {
        if (payment.grossAmountCents <= 0) {
            throw new AppError('Todo pagamento deve possuir valor maior que zero.', 400);
        }
        const feeCents = Math.round((payment.grossAmountCents * payment.feeBps) / 10000);
        return {
            paymentMethodId: payment.paymentMethodId,
            paymentMethodName: payment.paymentMethodName,
            installments: payment.installments,
            grossAmountCents: payment.grossAmountCents,
            feeBps: payment.feeBps,
            feeCents,
            netAmountCents: payment.grossAmountCents - feeCents,
            paidAt: payment.paidAt,
        };
    });

    const totalPaidCents = calculatedPayments.reduce((acc, p) => acc + p.grossAmountCents, 0);
    if (totalPaidCents > grossTotalCents) {
        throw new AppError('A soma dos pagamentos não pode ultrapassar o valor total da conta.', 400);
    }

    const totalFeeCents = calculatedPayments.reduce((acc, p) => acc + p.feeCents, 0);
    const netTotalCents = totalPaidCents - totalFeeCents;

    const discountAllocations = allocateProportionally(input.discountCents, itemSubtotals);
    const itemGrossAmounts = itemSubtotals.map((sub, idx) => sub - (discountAllocations[idx] ?? 0));
    const feeAllocations = allocateProportionally(totalFeeCents, itemGrossAmounts);

    const calculatedItems: CalculatedOrderItem[] = input.items.map((item, idx) => {
        const allocatedDiscountCents = discountAllocations[idx] ?? 0;
        const grossAmountCents = itemGrossAmounts[idx] ?? 0;
        const allocatedFeeCents = feeAllocations[idx] ?? 0;
        const netAmountCents = grossAmountCents - allocatedFeeCents;

        const commissionBaseAmountCents =
            item.commissionBase === 'net' ? Math.max(0, netAmountCents - item.materialCostCents) : Math.max(0, grossAmountCents - item.materialCostCents);

        const professionalAmountCents = Math.round((commissionBaseAmountCents * item.professionalPercentageBps) / 10000);
        const clinicAmountCents = netAmountCents - item.materialCostCents - professionalAmountCents;

        return {
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            professionalId: item.professionalId,
            professionalName: item.professionalName,
            departmentId: item.departmentId ?? null,
            departmentName: item.departmentName ?? null,
            quantity: item.quantity,
            unitPriceCents: item.unitPriceCents,
            allocatedDiscountCents,
            grossAmountCents,
            allocatedFeeCents,
            netAmountCents,
            materialCostCents: item.materialCostCents,
            materialCostNotes: item.materialCostNotes,
            commissionBase: item.commissionBase,
            commissionBaseAmountCents,
            professionalPercentageBps: item.professionalPercentageBps,
            professionalAmountCents,
            clinicAmountCents,
            payoutId: null,
        };
    });

    const totalMaterialCostCents = calculatedItems.reduce((acc, item) => acc + item.materialCostCents, 0);

    let status: FinancialOrderStatus;
    if (grossTotalCents === 0) {
        status = input.settleZeroOrder === false ? 'pending' : 'paid';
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
        discountCents: input.discountCents,
        grossTotalCents,
        totalPaidCents,
        totalFeeCents,
        totalMaterialCostCents,
        netTotalCents,
        items: calculatedItems,
        payments: calculatedPayments,
    };
}
