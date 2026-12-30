import type { ApiAppointment } from '@/features/appointments/types';
import type { ApiAppointmentService, ApiFinancialOrder, ClinicalServiceCategory } from '../../types';
import { centsToBrlInput } from '../../utils/money';

export interface DraftItemRow {
    rowKey: string;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string;
    quantity: number;
    cashPriceCents: number;
    installmentPriceCents: number;
    manualUnitPriceRaw: string;
    materialCostRaw: string;
    materialCostNotes: string;
}

export interface DraftPaymentRow {
    rowKey: string;
    paymentMethodId: string;
    installments: number;
    amountRaw: string;
}

let rowCounter = 0;
export function nextCheckoutRowKey(prefix: string): string {
    rowCounter += 1;
    return `${prefix}-${rowCounter}`;
}

export function buildInitialDraftItems(
    existingOrder: ApiFinancialOrder | null,
    plannedServices: readonly ApiAppointmentService[],
    appointment: ApiAppointment | null,
    defaultProfId: string,
): DraftItemRow[] {
    if (existingOrder) {
        return existingOrder.items.map((item) => ({
            rowKey: nextCheckoutRowKey('item'),
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            professionalId: item.professionalId ?? defaultProfId,
            quantity: item.quantity,
            cashPriceCents: item.unitPriceCents,
            installmentPriceCents: item.unitPriceCents,
            manualUnitPriceRaw: centsToBrlInput(item.unitPriceCents),
            materialCostRaw: centsToBrlInput(item.materialCostCents),
            materialCostNotes: item.materialCostNotes ?? '',
        }));
    }
    return plannedServices.map((svc) => ({
        rowKey: nextCheckoutRowKey('item'),
        serviceId: svc.serviceId,
        serviceName: svc.serviceName,
        category: svc.category,
        professionalId: svc.professionalId ?? appointment?.professionalId ?? defaultProfId,
        quantity: svc.quantity,
        cashPriceCents: svc.cashPriceCents,
        installmentPriceCents: svc.installmentPriceCents,
        manualUnitPriceRaw: centsToBrlInput(svc.cashPriceCents),
        materialCostRaw: centsToBrlInput(svc.materialCostCents),
        materialCostNotes: svc.materialCostNotes ?? '',
    }));
}

export function buildInitialDraftPayments(
    existingOrder: ApiFinancialOrder | null,
    defaultMethodId: string,
    plannedCashTotalCents: number,
): DraftPaymentRow[] {
    if (existingOrder) {
        return existingOrder.payments.map((p) => ({
            rowKey: nextCheckoutRowKey('pay'),
            paymentMethodId: p.paymentMethodId ?? defaultMethodId,
            installments: p.installments,
            amountRaw: centsToBrlInput(p.grossAmountCents),
        }));
    }
    if (!defaultMethodId) return [];
    return [
        {
            rowKey: nextCheckoutRowKey('pay'),
            paymentMethodId: defaultMethodId,
            installments: 1,
            amountRaw: plannedCashTotalCents > 0 ? centsToBrlInput(plannedCashTotalCents) : '',
        },
    ];
}
