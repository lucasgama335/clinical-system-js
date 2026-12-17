import { AppError } from '@/common/exceptions/AppError';
import { describe, expect, it } from 'vitest';
import {
    allocateProportionally,
    calculateFinancialOrder,
    resolveAutoPricingMode,
} from '../domain/financial-calculator';

describe('[UNIT TEST]: Módulo Financeiro - Motor de Cálculo', () => {
    it('deve ratear centavos pelo maior resto (largest remainder) mantendo soma exata', () => {
        const allocated = allocateProportionally(100, [10000, 10000, 10000]);
        expect(allocated).toEqual([33, 33, 34]);
        expect(allocated.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('deve selecionar pricingMode installment quando houver qualquer pagamento a prazo', () => {
        expect(resolveAutoPricingMode(['cash', 'cash'])).toBe('cash');
        expect(resolveAutoPricingMode(['cash', 'installment'])).toBe('installment');
        expect(resolveAutoPricingMode([])).toBe('cash');
    });

    it('deve calcular pagamento misto (Pix + Crédito), rateio de taxa, dedução de material e split líquido vs bruto', () => {
        const summary = calculateFinancialOrder({
            discountCents: 1000,
            items: [
                {
                    serviceId: 's1',
                    serviceName: 'Restauração em Resina',
                    category: 'procedure',
                    professionalId: 'p1',
                    professionalName: 'Dra. Ana',
                    quantity: 1,
                    unitPriceCents: 30000,
                    materialCostCents: 5000,
                    materialCostNotes: 'Resina + Laboratório',
                    commissionBase: 'net',
                    professionalPercentageBps: 6000,
                },
                {
                    serviceId: 's2',
                    serviceName: 'Limpeza Dental',
                    category: 'procedure',
                    professionalId: 'p2',
                    professionalName: 'Dr. Bruno',
                    quantity: 1,
                    unitPriceCents: 20000,
                    materialCostCents: 1000,
                    materialCostNotes: null,
                    commissionBase: 'gross',
                    professionalPercentageBps: 5000,
                },
            ],
            payments: [
                {
                    paymentMethodId: 'pm-pix',
                    paymentMethodName: 'Pix',
                    installments: 1,
                    grossAmountCents: 19000,
                    feeBps: 0,
                    paidAt: new Date(),
                },
                {
                    paymentMethodId: 'pm-credit',
                    paymentMethodName: 'Cartão de Crédito',
                    installments: 3,
                    grossAmountCents: 30000,
                    feeBps: 500,
                    paidAt: new Date(),
                },
            ],
        });

        expect(summary.status).toBe('paid');
        expect(summary.subtotalCents).toBe(50000);
        expect(summary.discountCents).toBe(1000);
        expect(summary.grossTotalCents).toBe(49000);
        expect(summary.totalPaidCents).toBe(49000);
        expect(summary.totalFeeCents).toBe(1500);
        expect(summary.netTotalCents).toBe(47500);
        expect(summary.totalMaterialCostCents).toBe(6000);

        const [item1, item2] = summary.items;
        expect(item1.allocatedDiscountCents + item2.allocatedDiscountCents).toBe(1000);
        expect(item1.allocatedFeeCents + item2.allocatedFeeCents).toBe(1500);
        expect(item1.grossAmountCents).toBe(29400);
        expect(item2.grossAmountCents).toBe(19600);
        expect(item1.allocatedFeeCents).toBe(900);
        expect(item2.allocatedFeeCents).toBe(600);

        // Item 1 (net): netAmount = 29400 - 900 = 28500; base = 28500 - 5000 = 23500; prof = 60% = 14100; clinic = 28500 - 5000 - 14100 = 9400
        expect(item1.commissionBaseAmountCents).toBe(23500);
        expect(item1.professionalAmountCents).toBe(14100);
        expect(item1.clinicAmountCents).toBe(9400);

        // Item 2 (gross): netAmount = 19600 - 600 = 19000; base = 19600 - 1000 = 18600; prof = 50% = 9300; clinic = 19000 - 1000 - 9300 = 8700
        expect(item2.commissionBaseAmountCents).toBe(18600);
        expect(item2.professionalAmountCents).toBe(9300);
        expect(item2.clinicAmountCents).toBe(8700);
    });

    it('deve aplicar piso zero no repasse quando material exceder o líquido e detectar status partial/pending/overpayment', () => {
        const partial = calculateFinancialOrder({
            discountCents: 0,
            items: [
                {
                    serviceId: null,
                    serviceName: 'Prótese Cortesia',
                    category: 'procedure',
                    professionalId: 'p1',
                    professionalName: 'Dra. Ana',
                    quantity: 1,
                    unitPriceCents: 10000,
                    materialCostCents: 15000,
                    materialCostNotes: null,
                    commissionBase: 'net',
                    professionalPercentageBps: 5000,
                },
            ],
            payments: [
                {
                    paymentMethodId: 'pm-pix',
                    paymentMethodName: 'Pix',
                    installments: 1,
                    grossAmountCents: 4000,
                    feeBps: 0,
                    paidAt: new Date(),
                },
            ],
        });

        expect(partial.status).toBe('partial');
        expect(partial.items[0]?.commissionBaseAmountCents).toBe(0);
        expect(partial.items[0]?.professionalAmountCents).toBe(0);
        expect(partial.items[0]?.clinicAmountCents).toBe(-5000);

        expect(() =>
            calculateFinancialOrder({
                discountCents: 0,
                items: [
                    {
                        serviceId: null,
                        serviceName: 'Consulta',
                        category: 'consultation',
                        professionalId: 'p1',
                        professionalName: 'Dra. Ana',
                        quantity: 1,
                        unitPriceCents: 10000,
                        materialCostCents: 0,
                        materialCostNotes: null,
                        commissionBase: 'net',
                        professionalPercentageBps: 5000,
                    },
                ],
                payments: [
                    {
                        paymentMethodId: 'pm-pix',
                        paymentMethodName: 'Pix',
                        installments: 1,
                        grossAmountCents: 12000,
                        feeBps: 0,
                        paidAt: new Date(),
                    },
                ],
            }),
        ).toThrow(AppError);
    });
});
