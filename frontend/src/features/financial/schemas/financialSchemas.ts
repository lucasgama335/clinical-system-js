import { z } from 'zod';

const categorySchema = z.enum(['consultation', 'exam', 'procedure', 'session']);
const serviceTypeSchema = z.enum([
    'medicina',
    'enfermagem',
    'psicologia',
    'nutricao',
    'fisioterapia',
    'farmacia',
    'fonoaudiologia',
    'biomedicina',
    'educacao_fisica',
    'servico_social',
    'biologia',
    'medicina_veterinaria',
    'radiologia',
    'quimica',
    'odontologia',
    'outro',
]);
const pricingModeSchema = z.enum(['cash', 'installment']);
const commissionBaseSchema = z.enum(['net', 'gross']);
const billingTypeSchema = z.enum(['private', 'insurance']);
const orderStatusSchema = z.enum(['pending', 'partial', 'paid', 'cancelled']);
const payoutStatusSchema = z.enum(['paid', 'cancelled']);

export const scopedLinkItemSchema = z.object({
    id: z.string(),
    name: z.string(),
});

export const linkableProfessionalsResponseSchema = z.object({
    professionals: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            departments: z.array(scopedLinkItemSchema),
        }),
    ),
});

export const clinicalServiceSchema = z.object({
    id: z.string(),
    name: z.string(),
    category: categorySchema,
    serviceType: serviceTypeSchema.nullable().default(null),
    departmentId: z.string().nullable(),
    departmentName: z.string().nullable(),
    departments: z.array(scopedLinkItemSchema).default([]),
    professionals: z.array(scopedLinkItemSchema).default([]),
    cashPriceCents: z.number(),
    installmentPriceCents: z.number(),
    defaultMaterialCostCents: z.number(),
    isActive: z.boolean(),
    notes: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const clinicalServicesListResponseSchema = z.object({
    services: z.array(clinicalServiceSchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const clinicalServiceResponseSchema = z.object({
    service: clinicalServiceSchema,
});

export const serviceDepartmentsResponseSchema = z.object({
    departments: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
        }),
    ),
});

export const paymentMethodFeeSchema = z.object({
    installments: z.number(),
    feeBps: z.number(),
});

export const paymentMethodSchema = z.object({
    id: z.string(),
    name: z.string(),
    pricingMode: pricingModeSchema,
    supportsInstallments: z.boolean(),
    maxInstallments: z.number(),
    defaultFeeBps: z.number(),
    isActive: z.boolean(),
    fees: z.array(paymentMethodFeeSchema),
    departments: z.array(scopedLinkItemSchema).default([]),
    professionals: z.array(scopedLinkItemSchema).default([]),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const paymentMethodsListResponseSchema = z.object({
    paymentMethods: z.array(paymentMethodSchema),
});

export const paymentMethodResponseSchema = z.object({
    paymentMethod: paymentMethodSchema,
});

export const professionalCommissionSchema = z.object({
    professional: z.object({
        id: z.string(),
        name: z.string(),
        email: z.string(),
        isActive: z.boolean(),
        professionalCouncilType: z.string().nullable(),
        professionalCouncilState: z.string().nullable(),
        professionalCouncilNumber: z.string().nullable(),
        departments: z.array(
            z.object({
                id: z.string(),
                name: z.string(),
            }),
        ),
    }),
    rule: z
        .object({
            id: z.string(),
            defaultPercentageBps: z.number(),
            commissionBase: commissionBaseSchema,
            updatedAt: z.string(),
        })
        .nullable(),
    serviceExceptions: z.array(
        z.object({
            id: z.string(),
            serviceId: z.string(),
            serviceName: z.string(),
            serviceCategory: categorySchema,
            percentageBps: z.number(),
        }),
    ),
});

export const professionalCommissionsListResponseSchema = z.object({
    commissions: z.array(professionalCommissionSchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const professionalCommissionResponseSchema = z.object({
    commission: professionalCommissionSchema,
});

export const appointmentServiceSchema = z.object({
    id: z.string(),
    appointmentId: z.string(),
    serviceId: z.string().nullable(),
    serviceName: z.string(),
    category: categorySchema,
    professionalId: z.string().nullable(),
    professionalName: z.string().nullable(),
    quantity: z.number(),
    cashPriceCents: z.number(),
    installmentPriceCents: z.number(),
    materialCostCents: z.number(),
    materialCostNotes: z.string().nullable(),
    createdAt: z.string(),
});

export const appointmentServicesResponseSchema = z.object({
    services: z.array(appointmentServiceSchema),
});

export const financialOrderItemSchema = z.object({
    id: z.string(),
    orderId: z.string(),
    serviceId: z.string().nullable(),
    serviceName: z.string(),
    category: categorySchema,
    professionalId: z.string().nullable(),
    professionalName: z.string(),
    quantity: z.number(),
    unitPriceCents: z.number(),
    allocatedDiscountCents: z.number(),
    grossAmountCents: z.number(),
    allocatedFeeCents: z.number(),
    netAmountCents: z.number(),
    materialCostCents: z.number(),
    materialCostNotes: z.string().nullable(),
    commissionBase: commissionBaseSchema,
    commissionBaseAmountCents: z.number(),
    professionalPercentageBps: z.number(),
    professionalAmountCents: z.number(),
    clinicAmountCents: z.number(),
    payoutId: z.string().nullable(),
});

export const financialPaymentSchema = z.object({
    id: z.string(),
    orderId: z.string(),
    paymentMethodId: z.string().nullable(),
    paymentMethodName: z.string(),
    installments: z.number(),
    grossAmountCents: z.number(),
    feeBps: z.number(),
    feeCents: z.number(),
    netAmountCents: z.number(),
    paidAt: z.string(),
    createdById: z.string().nullable(),
    createdAt: z.string(),
});

export const financialOrderSchema = z.object({
    id: z.string(),
    patientId: z.string().nullable(),
    patientName: z.string(),
    appointmentId: z.string().nullable(),
    billingType: billingTypeSchema,
    pricingMode: pricingModeSchema,
    status: orderStatusSchema,
    subtotalCents: z.number(),
    discountCents: z.number(),
    grossTotalCents: z.number(),
    totalPaidCents: z.number(),
    totalFeeCents: z.number(),
    totalMaterialCostCents: z.number(),
    netTotalCents: z.number(),
    notes: z.string().nullable(),
    occurredAt: z.string(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    items: z.array(financialOrderItemSchema),
    payments: z.array(financialPaymentSchema),
});

export const financialOrderResponseSchema = z.object({
    order: financialOrderSchema,
});

export const financialOrdersListResponseSchema = z.object({
    orders: z.array(financialOrderSchema),
    summary: z.object({
        scope: z.enum(['all', 'own']),
        ordersCount: z.number(),
        paidOrdersCount: z.number(),
        grossBilledCents: z.number(),
        receivedPaidCents: z.number(),
        pendingBalanceCents: z.number(),
        totalFeeCents: z.number(),
        totalMaterialCostCents: z.number(),
        professionalCommissionCents: z.number(),
        clinicNetCents: z.number(),
    }),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const appointmentFinancialSummaryResponseSchema = z.object({
    services: z.array(appointmentServiceSchema),
    order: financialOrderSchema.nullable(),
});

export const checkoutContextResponseSchema = z.object({
    professionals: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            subtitle: z.string().nullable(),
            departmentIds: z.array(z.string()).default([]),
            defaultPercentageBps: z.number(),
            commissionBase: commissionBaseSchema,
            serviceExceptions: z.array(
                z.object({
                    serviceId: z.string(),
                    percentageBps: z.number(),
                }),
            ),
        }),
    ),
});

export const payoutStatementLineItemSchema = z.object({
    itemId: z.string(),
    orderId: z.string(),
    occurredAt: z.string(),
    patientName: z.string(),
    billingType: billingTypeSchema,
    orderStatus: orderStatusSchema,
    serviceName: z.string(),
    category: categorySchema,
    quantity: z.number(),
    grossAmountCents: z.number(),
    allocatedFeeCents: z.number(),
    netAmountCents: z.number(),
    materialCostCents: z.number(),
    materialCostNotes: z.string().nullable(),
    commissionBase: commissionBaseSchema,
    commissionBaseAmountCents: z.number(),
    professionalPercentageBps: z.number(),
    professionalAmountCents: z.number(),
    clinicAmountCents: z.number(),
    payoutId: z.string().nullable(),
});

export const payoutStatementResponseSchema = z.object({
    scope: z.enum(['all', 'own']),
    totals: z.object({
        eligibleProfessionalCents: z.number(),
        awaitingProfessionalCents: z.number(),
        paidOutProfessionalCents: z.number(),
        eligibleItemsCount: z.number(),
    }),
    professionals: z.array(
        z.object({
            professional: z.object({
                id: z.string(),
                name: z.string(),
                email: z.string(),
                professionalCouncilType: z.string().nullable(),
                professionalCouncilState: z.string().nullable(),
                professionalCouncilNumber: z.string().nullable(),
            }),
            eligible: z.object({
                itemsCount: z.number(),
                grossTotalCents: z.number(),
                feeTotalCents: z.number(),
                materialCostTotalCents: z.number(),
                commissionBaseTotalCents: z.number(),
                professionalTotalCents: z.number(),
                clinicTotalCents: z.number(),
                items: z.array(payoutStatementLineItemSchema),
            }),
            awaitingSettlement: z.object({
                itemsCount: z.number(),
                grossTotalCents: z.number(),
                estimatedProfessionalTotalCents: z.number(),
                items: z.array(payoutStatementLineItemSchema),
            }),
            paidOut: z.object({
                itemsCount: z.number(),
                professionalTotalCents: z.number(),
                items: z.array(payoutStatementLineItemSchema),
            }),
        }),
    ),
});

export const professionalPayoutItemSnapshotSchema = z.object({
    itemId: z.string(),
    orderId: z.string(),
    occurredAt: z.string(),
    patientName: z.string(),
    serviceName: z.string(),
    category: categorySchema,
    quantity: z.number(),
    grossAmountCents: z.number(),
    allocatedFeeCents: z.number(),
    materialCostCents: z.number(),
    materialCostNotes: z.string().nullable(),
    commissionBase: commissionBaseSchema,
    commissionBaseAmountCents: z.number(),
    professionalPercentageBps: z.number(),
    professionalAmountCents: z.number(),
    clinicAmountCents: z.number(),
});

export const professionalPayoutSchema = z.object({
    id: z.string(),
    professionalId: z.string(),
    professionalName: z.string(),
    periodStart: z.string(),
    periodEnd: z.string(),
    itemsCount: z.number(),
    grossTotalCents: z.number(),
    feeTotalCents: z.number(),
    materialCostTotalCents: z.number(),
    netTotalCents: z.number(),
    professionalTotalCents: z.number(),
    clinicTotalCents: z.number(),
    status: payoutStatusSchema,
    paidAt: z.string(),
    notes: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    cancelledById: z.string().nullable(),
    cancellationReason: z.string().nullable(),
    createdById: z.string().nullable(),
    createdAt: z.string(),
});

export const professionalPayoutDetailSchema = professionalPayoutSchema.extend({
    professionalCouncilType: z.string().nullable(),
    professionalCouncilState: z.string().nullable(),
    professionalCouncilNumber: z.string().nullable(),
    itemsSnapshot: z.array(professionalPayoutItemSnapshotSchema),
});

export const professionalPayoutsListResponseSchema = z.object({
    payouts: z.array(professionalPayoutSchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const professionalPayoutDetailResponseSchema = z.object({
    payout: professionalPayoutDetailSchema,
});
