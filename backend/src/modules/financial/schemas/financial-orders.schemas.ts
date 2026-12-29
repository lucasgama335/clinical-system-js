import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import { clinicalServiceCategory, financialBillingType, financialOrderStatus, financialPricingMode } from '@/database/schemas/financial.schema';
import { createQueryDateSchema } from '@/modules/patients/registration/patients.schemas';
import { z } from 'zod';
import { departmentIdsQuerySchema } from './financial-query.schemas';

const optionalTrimmedString = (maxLength: number) =>
    z.preprocess(
        (val) => {
            if (val === undefined) return undefined;
            if (val === null) return null;
            if (typeof val === 'string') {
                const trimmed = val.trim();
                return trimmed === '' ? null : trimmed;
            }
            return val;
        },
        z.string().max(maxLength, `O campo deve ter no máximo ${maxLength} caracteres.`).nullable().optional(),
    );

const strictIsoDateSchema = z.union([
    z.date(),
    z
        .string()
        .trim()
        .pipe(z.iso.datetime({ message: 'Informe uma data/hora ISO válida.' }))
        .transform((val) => new Date(val)),
]);

export const appointmentIdParamSchema = z.object({
    appointmentId: z.uuid('O ID do agendamento não é um UUID válido.'),
});

export const setAppointmentServicesSchema = z.object({
    services: z
        .array(
            z.object({
                serviceId: z.uuid('O ID do serviço não é um UUID válido.'),
                professionalId: z.uuid('O ID do profissional não é um UUID válido.').nullable().optional(),
                quantity: z
                    .number({ message: 'A quantidade deve ser um número inteiro.' })
                    .int('A quantidade deve ser um número inteiro.')
                    .min(1, 'A quantidade mínima é 1.')
                    .max(100, 'A quantidade máxima por linha é 100.')
                    .default(1),
                materialCostCents: z
                    .number({ message: 'O custo de material deve ser inteiro em centavos.' })
                    .int('O custo de material deve ser inteiro em centavos.')
                    .min(0, 'O custo de material não pode ser negativo.')
                    .max(100_000_000)
                    .optional(),
                materialCostNotes: optionalTrimmedString(200),
            }),
        )
        .max(50, 'Máximo de 50 serviços por agendamento.'),
});

const orderItemInputSchema = z
    .object({
        serviceId: z.uuid('O ID do serviço não é um UUID válido.').nullable().optional(),
        serviceName: z
            .string()
            .transform((val) => capitalizeWords(val))
            .pipe(z.string().min(2, 'O nome do item deve ter no mínimo 2 caracteres.').max(180, 'O nome do item deve ter no máximo 180 caracteres.'))
            .optional(),
        category: z.enum(clinicalServiceCategory.enumValues, { message: 'Categoria inválida.' }).optional(),
        professionalId: z.uuid('Selecione um profissional executor válido.'),
        quantity: z
            .number({ message: 'A quantidade deve ser um número inteiro.' })
            .int('A quantidade deve ser um número inteiro.')
            .min(1, 'A quantidade mínima é 1.')
            .max(100, 'A quantidade máxima é 100.')
            .default(1),
        unitPriceCents: z
            .number({ message: 'O valor unitário deve ser inteiro em centavos.' })
            .int('O valor unitário deve ser inteiro em centavos.')
            .min(0, 'O valor unitário não pode ser negativo.')
            .max(100_000_000)
            .optional(),
        materialCostCents: z
            .number({ message: 'O custo de material deve ser inteiro em centavos.' })
            .int('O custo de material deve ser inteiro em centavos.')
            .min(0, 'O custo de material não pode ser negativo.')
            .max(100_000_000)
            .optional(),
        materialCostNotes: optionalTrimmedString(200),
    })
    .superRefine((item, ctx) => {
        if (!item.serviceId && !item.serviceName) {
            ctx.addIssue({
                code: 'custom',
                path: ['serviceName'],
                message: 'Informe um serviço do catálogo ou o nome do item avulso.',
            });
        }
        if (!item.serviceId && item.unitPriceCents === undefined) {
            ctx.addIssue({
                code: 'custom',
                path: ['unitPriceCents'],
                message: 'Informe o valor unitário para itens avulsos.',
            });
        }
        if (item.unitPriceCents !== undefined && item.unitPriceCents * item.quantity > 2_000_000_000) {
            ctx.addIssue({
                code: 'custom',
                path: ['unitPriceCents'],
                message: 'O valor total do item excede o limite máximo suportado (R$ 20.000.000,00).',
            });
        }
    });

const orderPaymentInputSchema = z.object({
    paymentMethodId: z.uuid('Selecione um meio de pagamento válido.'),
    installments: z
        .number({ message: 'O número de parcelas deve ser inteiro.' })
        .int('O número de parcelas deve ser inteiro.')
        .min(1, 'Mínimo de 1 parcela.')
        .max(24, 'Máximo de 24 parcelas.')
        .default(1),
    grossAmountCents: z
        .number({ message: 'O valor do pagamento é obrigatório.' })
        .int('O valor do pagamento deve ser inteiro em centavos.')
        .min(1, 'O valor do pagamento deve ser maior que R$ 0,00.')
        .max(100_000_000),
    paidAt: strictIsoDateSchema.optional(),
});

export const createFinancialOrderSchema = z.object({
    appointmentId: z.uuid('O ID do agendamento não é um UUID válido.').nullable().optional(),
    patientId: z.uuid('O ID do paciente não é um UUID válido.').nullable().optional(),
    patientName: optionalTrimmedString(180),
    billingType: z.enum(financialBillingType.enumValues, { message: 'Tipo de faturamento inválido.' }).optional(),
    pricingMode: z.enum(financialPricingMode.enumValues, { message: 'Tabela de preço inválida.' }).optional(),
    discountCents: z
        .number({ message: 'O desconto deve ser inteiro em centavos.' })
        .int('O desconto deve ser inteiro em centavos.')
        .min(0, 'O desconto não pode ser negativo.')
        .max(100_000_000)
        .optional()
        .default(0),
    occurredAt: strictIsoDateSchema.optional(),
    notes: optionalTrimmedString(500),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
    settleZeroOrder: z.boolean().optional().default(true),
    items: z.array(orderItemInputSchema).min(1, 'Informe ao menos um item na comanda.').max(50, 'Máximo de 50 itens por comanda.'),
    payments: z.array(orderPaymentInputSchema).max(20, 'Máximo de 20 pagamentos por comanda.').default([]),
});

export const addFinancialOrderPaymentsSchema = z.object({
    payments: z.array(orderPaymentInputSchema).min(1, 'Informe ao menos um pagamento.').max(20, 'Máximo de 20 pagamentos.'),
    pricingMode: z.enum(financialPricingMode.enumValues, { message: 'Tabela de preço inválida.' }).optional(),
    expectedUpdatedAt: z.iso.datetime({ message: 'expectedUpdatedAt deve ser uma data ISO válida.' }).optional(),
});

export const updateFinancialOrderSchema = z
    .object({
        billingType: z.enum(financialBillingType.enumValues, { message: 'Tipo de faturamento inválido.' }).optional(),
        pricingMode: z.enum(financialPricingMode.enumValues, { message: 'Tabela de preço inválida.' }).optional(),
        discountCents: z
            .number({ message: 'O desconto deve ser inteiro em centavos.' })
            .int('O desconto deve ser inteiro em centavos.')
            .min(0, 'O desconto não pode ser negativo.')
            .max(100_000_000)
            .optional(),
        occurredAt: strictIsoDateSchema.optional(),
        notes: optionalTrimmedString(500),
        departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
        items: z.array(orderItemInputSchema).min(1, 'A comanda deve possuir ao menos um item.').max(50, 'Máximo de 50 itens por comanda.').optional(),
        payments: z.array(orderPaymentInputSchema).max(20, 'Máximo de 20 pagamentos por comanda.').optional(),
        expectedUpdatedAt: z.iso.datetime({ message: 'expectedUpdatedAt deve ser uma data ISO válida.' }).optional(),
    })
    .refine(
        (data) =>
            data.billingType !== undefined ||
            data.pricingMode !== undefined ||
            data.discountCents !== undefined ||
            data.occurredAt !== undefined ||
            data.notes !== undefined ||
            data.departmentId !== undefined ||
            data.items !== undefined ||
            data.payments !== undefined,
        { message: 'Informe ao menos um campo para atualização.' },
    );

export const financialOrdersListQuerySchema = createPaginationSchema(20, 100, 500)
    .extend({
        search: z
            .string()
            .trim()
            .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
            .optional()
            .transform((val) => (val === '' ? undefined : val)),
        status: z.enum(financialOrderStatus.enumValues, { message: 'Situação da comanda inválida.' }).optional(),
        billingType: z.enum(financialBillingType.enumValues, { message: 'Tipo de faturamento inválido.' }).optional(),
        professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
        departmentIds: departmentIdsQuerySchema,
        paymentMethodId: z.uuid('O ID do meio de pagamento não é um UUID válido.').optional(),
        startDate: createQueryDateSchema('start', 'A data inicial'),
        endDate: createQueryDateSchema('end', 'A data final'),
    })
    .superRefine((data, ctx) => {
        if (data.startDate && data.endDate && data.startDate.getTime() > data.endDate.getTime()) {
            ctx.addIssue({
                code: 'custom',
                path: ['endDate'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
        }
    });

export type FinancialOrdersListQuery = z.infer<typeof financialOrdersListQuerySchema>;
