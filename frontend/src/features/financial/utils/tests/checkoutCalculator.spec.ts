import { describe, expect, it } from 'vitest';
import type { ApiCheckoutProfessionalOption, ApiPaymentMethod } from '../../types';
import {
    allocateProportionallyPreview,
    computeCheckoutPreview,
    resolveAutoPricingModePreview,
    type PreviewOrderItemInput,
    type PreviewPaymentInput,
} from '../checkoutCalculator';

function makeMethod(id: string, overrides: Partial<ApiPaymentMethod> = {}): ApiPaymentMethod {
    return {
        id,
        name: id,
        pricingMode: 'cash',
        defaultFeeBps: 0,
        fees: [],
        ...overrides,
    } as unknown as ApiPaymentMethod;
}

function makeProfessional(
    id: string,
    overrides: Partial<ApiCheckoutProfessionalOption> = {},
): ApiCheckoutProfessionalOption {
    return {
        id,
        name: id,
        defaultPercentageBps: 0,
        commissionBase: 'net',
        serviceExceptions: [],
        ...overrides,
    } as unknown as ApiCheckoutProfessionalOption;
}

describe('[UNIT TEST]: calculadora de checkout', () => {
    it('define o modo de precificação conforme os meios de pagamento', () => {
        const cash = makeMethod('cash', { pricingMode: 'cash' });
        const card = makeMethod('card', { pricingMode: 'installment' });
        const methods = new Map([
            [cash.id, cash],
            [card.id, card],
        ]);

        expect(
            resolveAutoPricingModePreview(
                [{ paymentMethodId: 'cash', installments: 1, grossAmountCents: 100 }],
                methods,
            ),
        ).toBe('cash');
        expect(
            resolveAutoPricingModePreview(
                [
                    { paymentMethodId: 'cash', installments: 1, grossAmountCents: 100 },
                    { paymentMethodId: 'card', installments: 2, grossAmountCents: 100 },
                ],
                methods,
            ),
        ).toBe('installment');
    });

    it('distribui valores proporcionalmente arredondando os restos', () => {
        expect(allocateProportionallyPreview(0, [])).toEqual([]);
        expect(allocateProportionallyPreview(100, [1, 1, 1])).toEqual([33, 33, 34]);
        expect(allocateProportionallyPreview(10, [1, 2])).toEqual([3, 7]);
        expect(allocateProportionallyPreview(0, [1, 2])).toEqual([0, 0]);
    });

    it('concentra o valor no último item quando os pesos são zerados', () => {
        expect(allocateProportionallyPreview(50, [0, 0])).toEqual([0, 50]);
        expect(allocateProportionallyPreview(50, [-1, -2])).toEqual([0, 50]);
    });

    it('calcula totais, taxas, descontos e repasses de um pedido', () => {
        const methods = new Map<string, ApiPaymentMethod>([
            ['cash', makeMethod('cash', { pricingMode: 'cash' })],
            [
                'card',
                makeMethod('card', {
                    pricingMode: 'installment',
                    defaultFeeBps: 500,
                    fees: [{ installments: 2, feeBps: 300 }] as ApiPaymentMethod['fees'],
                }),
            ],
        ]);
        const professionals = new Map<string, ApiCheckoutProfessionalOption>([
            [
                'p1',
                makeProfessional('p1', {
                    name: 'Dra. Ana',
                    defaultPercentageBps: 4000,
                    commissionBase: 'net',
                    serviceExceptions: [
                        { serviceId: 's1', percentageBps: 5000 },
                    ] as ApiCheckoutProfessionalOption['serviceExceptions'],
                }),
            ],
            [
                'p2',
                makeProfessional('p2', {
                    name: 'Dr. Bruno',
                    defaultPercentageBps: 3000,
                    commissionBase: 'gross',
                }),
            ],
        ]);
        const items: PreviewOrderItemInput[] = [
            {
                serviceId: 's1',
                serviceName: 'Consulta',
                category: 'consultation',
                professionalId: 'p1',
                quantity: 2,
                unitPriceCents: 10000,
                materialCostCents: 1000,
            },
            {
                serviceId: 's2',
                serviceName: 'Exame',
                category: 'exam',
                professionalId: 'p2',
                quantity: 1,
                unitPriceCents: 5000,
                materialCostCents: 0,
            },
        ];
        const payments: PreviewPaymentInput[] = [
            { paymentMethodId: 'cash', installments: 1, grossAmountCents: 20000 },
            { paymentMethodId: 'card', installments: 2, grossAmountCents: 5000 },
        ];

        const summary = computeCheckoutPreview({
            items,
            payments,
            discountCents: 1000,
            methodsById: methods,
            professionalsById: professionals,
        });

        expect(summary.subtotalCents).toBe(25000);
        expect(summary.discountCents).toBe(1000);
        expect(summary.grossTotalCents).toBe(24000);
        expect(summary.paymentFees).toEqual([0, 150]);
        expect(summary.totalFeeCents).toBe(150);
        expect(summary.totalPaidCents).toBe(25000);
        expect(summary.netTotalCents).toBe(24850);
        expect(summary.status).toBe('paid');
        expect(summary.overpaid).toBe(true);
        expect(summary.remainingCents).toBe(-1000);

        const [first, second] = summary.items;
        expect(first).toMatchObject({
            serviceName: 'Consulta',
            professionalName: 'Dra. Ana',
            subtotalCents: 20000,
            grossAmountCents: 19200,
            allocatedFeeCents: 120,
            netAmountCents: 19080,
            commissionBase: 'net',
            professionalPercentageBps: 5000,
            professionalAmountCents: 9040,
            clinicAmountCents: 9040,
            exceedsNetByMaterial: false,
        });
        expect(second).toMatchObject({
            serviceName: 'Exame',
            professionalName: 'Dr. Bruno',
            grossAmountCents: 4800,
            allocatedFeeCents: 30,
            netAmountCents: 4770,
            commissionBase: 'gross',
            professionalPercentageBps: 3000,
            professionalAmountCents: 1440,
            clinicAmountCents: 3330,
        });
        expect(summary.totalMaterialCostCents).toBe(1000);
        expect(summary.professionalTotalCents).toBe(10480);
        expect(summary.clinicTotalCents).toBe(12370);
    });

    it('usa taxa padrão quando não há faixa para o número de parcelas', () => {
        const methods = new Map<string, ApiPaymentMethod>([
            ['card', makeMethod('card', { defaultFeeBps: 500 })],
        ]);
        const summary = computeCheckoutPreview({
            items: [
                {
                    serviceId: null,
                    serviceName: 'Consulta',
                    category: 'consultation',
                    professionalId: 'desconhecido',
                    quantity: 1,
                    unitPriceCents: 10000,
                    materialCostCents: 0,
                },
            ],
            payments: [{ paymentMethodId: 'card', installments: 3, grossAmountCents: 10000 }],
            discountCents: 0,
            methodsById: methods,
            professionalsById: new Map(),
        });

        expect(summary.paymentFees).toEqual([500]);
        expect(summary.items[0].professionalName).toBe('Profissional');
        expect(summary.items[0].professionalAmountCents).toBe(0);
        expect(summary.items[0].clinicAmountCents).toBe(9500);
    });

    it('ignora meios de pagamento desconhecidos e valores negativos', () => {
        const summary = computeCheckoutPreview({
            items: [
                {
                    serviceId: null,
                    serviceName: 'Consulta',
                    category: 'consultation',
                    professionalId: 'p1',
                    quantity: 1,
                    unitPriceCents: -100,
                    materialCostCents: -50,
                },
            ],
            payments: [{ paymentMethodId: 'inexistente', installments: 1, grossAmountCents: -10 }],
            discountCents: -100,
            methodsById: new Map(),
            professionalsById: new Map(),
        });

        expect(summary.subtotalCents).toBe(0);
        expect(summary.grossTotalCents).toBe(0);
        expect(summary.totalPaidCents).toBe(0);
        expect(summary.items[0].materialCostCents).toBe(0);
        expect(summary.status).toBe('paid');
    });

    it('classifica o status conforme os valores pagos', () => {
        const baseItem: PreviewOrderItemInput = {
            serviceId: null,
            serviceName: 'Consulta',
            category: 'consultation',
            professionalId: 'p1',
            quantity: 1,
            unitPriceCents: 10000,
            materialCostCents: 0,
        };
        const base = {
            items: [baseItem],
            discountCents: 0,
            methodsById: new Map<string, ApiPaymentMethod>(),
            professionalsById: new Map<string, ApiCheckoutProfessionalOption>(),
        };

        expect(computeCheckoutPreview({ ...base, payments: [] }).status).toBe('pending');
        expect(
            computeCheckoutPreview({
                ...base,
                items: [],
                payments: [{ paymentMethodId: 'x', installments: 1, grossAmountCents: 0 }],
            }).status,
        ).toBe('pending');
        expect(
            computeCheckoutPreview({
                ...base,
                payments: [{ paymentMethodId: 'x', installments: 1, grossAmountCents: 4000 }],
            }).status,
        ).toBe('partial');
        expect(
            computeCheckoutPreview({
                ...base,
                payments: [{ paymentMethodId: 'x', installments: 1, grossAmountCents: 10000 }],
            }).status,
        ).toBe('paid');
        expect(
            computeCheckoutPreview({
                ...base,
                payments: [{ paymentMethodId: 'x', installments: 1, grossAmountCents: 12000 }],
            }).overpaid,
        ).toBe(true);
    });
});
