import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import { clinicalServiceCategory, clinicalServiceType, commissionBase, financialPricingMode } from '@/database/schemas/financial.schema';
import { z } from 'zod';

const optionalBooleanQuerySchema = z.preprocess(
    (val) => {
        if (val === undefined || val === '') return undefined;
        if (val === true || val === 'true') return true;
        if (val === false || val === 'false') return false;
        return val;
    },
    z.boolean({ message: 'Valor booleano inválido.' }).optional(),
);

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

const clinicalServiceNameSchema = z
    .string({ message: 'O nome do serviço é obrigatório.' })
    .transform((val) => capitalizeWords(val))
    .pipe(
        z
            .string({ message: 'O nome do serviço é obrigatório.' })
            .min(2, 'O nome do serviço deve ter no mínimo 2 caracteres.')
            .max(180, 'O nome do serviço deve ter no máximo 180 caracteres.'),
    );

const uniqueUuidArraySchema = (label: string) =>
    z
        .array(z.uuid(`Cada ID de ${label} deve ser um UUID válido.`))
        .max(100, `Máximo de 100 ${label}s vinculados.`)
        .transform((ids) => [...new Set(ids)]);

export const clinicalServicesListQuerySchema = createPaginationSchema(20, 200, 200).extend({
    search: z
        .string()
        .trim()
        .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
        .optional()
        .transform((val) => (val === '' ? undefined : val)),
    category: z.enum(clinicalServiceCategory.enumValues, { message: 'Categoria de serviço inválida.' }).optional(),
    serviceType: z.enum(clinicalServiceType.enumValues, { message: 'Tipo de serviço inválido.' }).optional(),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
    professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    forProfessionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    forDepartmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
    isActive: optionalBooleanQuerySchema,
});

export const clinicalServiceOptionsQuerySchema = createPaginationSchema(20, 200, 200).extend({
    search: z
        .string()
        .trim()
        .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
        .optional()
        .transform((val) => (val === '' ? undefined : val)),
    category: z.enum(clinicalServiceCategory.enumValues, { message: 'Categoria de serviço inválida.' }).optional(),
    serviceType: z.enum(clinicalServiceType.enumValues, { message: 'Tipo de serviço inválido.' }).optional(),
    forProfessionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    forDepartmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
});

export const createClinicalServiceSchema = z.object({
    name: clinicalServiceNameSchema,
    category: z.enum(clinicalServiceCategory.enumValues, { message: 'Categoria de serviço inválida.' }),
    serviceType: z.enum(clinicalServiceType.enumValues, { message: 'Tipo de serviço inválido.' }).nullable().optional(),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
    departmentIds: uniqueUuidArraySchema('departamento').optional(),
    professionalIds: uniqueUuidArraySchema('profissional').optional(),
    cashPriceCents: z
        .number({ message: 'O valor à vista é obrigatório.' })
        .int('O valor à vista deve ser um inteiro em centavos.')
        .min(0, 'O valor à vista não pode ser negativo.')
        .max(100_000_000, 'O valor à vista excede o limite permitido.'),
    installmentPriceCents: z
        .number({ message: 'O valor a prazo é obrigatório.' })
        .int('O valor a prazo deve ser um inteiro em centavos.')
        .min(0, 'O valor a prazo não pode ser negativo.')
        .max(100_000_000, 'O valor a prazo excede o limite permitido.'),
    defaultMaterialCostCents: z
        .number({ message: 'O custo de material deve ser um número inteiro.' })
        .int('O custo de material deve ser um inteiro em centavos.')
        .min(0, 'O custo de material não pode ser negativo.')
        .max(100_000_000, 'O custo de material excede o limite permitido.')
        .optional()
        .default(0),
    isActive: z.boolean().optional().default(true),
    notes: optionalTrimmedString(500),
});

export const updateClinicalServiceSchema = z
    .object({
        name: clinicalServiceNameSchema.optional(),
        category: z.enum(clinicalServiceCategory.enumValues, { message: 'Categoria de serviço inválida.' }).optional(),
        serviceType: z.enum(clinicalServiceType.enumValues, { message: 'Tipo de serviço inválido.' }).nullable().optional(),
        departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
        departmentIds: uniqueUuidArraySchema('departamento').optional(),
        professionalIds: uniqueUuidArraySchema('profissional').optional(),
        cashPriceCents: z
            .number({ message: 'O valor à vista deve ser um inteiro em centavos.' })
            .int('O valor à vista deve ser um inteiro em centavos.')
            .min(0, 'O valor à vista não pode ser negativo.')
            .max(100_000_000, 'O valor à vista excede o limite permitido.')
            .optional(),
        installmentPriceCents: z
            .number({ message: 'O valor a prazo deve ser um inteiro em centavos.' })
            .int('O valor a prazo deve ser um inteiro em centavos.')
            .min(0, 'O valor a prazo não pode ser negativo.')
            .max(100_000_000, 'O valor a prazo excede o limite permitido.')
            .optional(),
        defaultMaterialCostCents: z
            .number({ message: 'O custo de material deve ser um número inteiro.' })
            .int('O custo de material deve ser um inteiro em centavos.')
            .min(0, 'O custo de material não pode ser negativo.')
            .max(100_000_000, 'O custo de material excede o limite permitido.')
            .optional(),
        isActive: z.boolean().optional(),
        notes: optionalTrimmedString(500),
        expectedUpdatedAt: z.iso.datetime({ message: 'expectedUpdatedAt deve ser uma data ISO válida.' }).optional(),
    })
    .refine(
        (data) =>
            data.name !== undefined ||
            data.category !== undefined ||
            data.serviceType !== undefined ||
            data.departmentId !== undefined ||
            data.departmentIds !== undefined ||
            data.professionalIds !== undefined ||
            data.cashPriceCents !== undefined ||
            data.installmentPriceCents !== undefined ||
            data.defaultMaterialCostCents !== undefined ||
            data.isActive !== undefined ||
            data.notes !== undefined,
        { message: 'Informe ao menos um campo para atualização.' },
    );

export const paymentMethodsListQuerySchema = z.object({
    isActive: optionalBooleanQuerySchema,
    forProfessionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    forDepartmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
});

const feeBpsSchema = z
    .number({ message: 'A taxa deve ser um número inteiro em basis points.' })
    .int('A taxa deve ser um número inteiro em basis points.')
    .min(0, 'A taxa mínima é 0,00%.')
    .max(10000, 'A taxa máxima é 100,00%.');

const paymentMethodFeeItemSchema = z.object({
    installments: z
        .number({ message: 'O número de parcelas deve ser inteiro.' })
        .int('O número de parcelas deve ser inteiro.')
        .min(1, 'O número mínimo de parcelas é 1.')
        .max(24, 'O número máximo de parcelas é 24.'),
    feeBps: feeBpsSchema,
});

function validateUniqueInstallments(fees: { installments: number }[] | undefined, ctx: z.RefinementCtx) {
    if (!fees) return;
    const seen = new Set<number>();
    for (const entry of fees) {
        if (seen.has(entry.installments)) {
            ctx.addIssue({
                code: 'custom',
                path: ['fees'],
                message: `Número de parcelas duplicado na tabela de taxas (${entry.installments}x).`,
            });
            return;
        }
        seen.add(entry.installments);
    }
}

export const createPaymentMethodSchema = z
    .object({
        name: z
            .string({ message: 'O nome do meio de pagamento é obrigatório.' })
            .trim()
            .min(2, 'O nome deve ter no mínimo 2 caracteres.')
            .max(100, 'O nome deve ter no máximo 100 caracteres.'),
        pricingMode: z.enum(financialPricingMode.enumValues, { message: 'Tabela de preço inválida.' }),
        supportsInstallments: z.boolean(),
        maxInstallments: z
            .number({ message: 'O máximo de parcelas deve ser inteiro.' })
            .int('O máximo de parcelas deve ser inteiro.')
            .min(1, 'O mínimo de parcelas é 1.')
            .max(24, 'O máximo de parcelas é 24.'),
        defaultFeeBps: feeBpsSchema,
        isActive: z.boolean().optional().default(true),
        fees: z.array(paymentMethodFeeItemSchema).max(24, 'Máximo de 24 faixas de parcela.').optional(),
        departmentIds: uniqueUuidArraySchema('departamento').optional(),
        professionalIds: uniqueUuidArraySchema('profissional').optional(),
    })
    .superRefine((data, ctx) => {
        if (data.supportsInstallments && data.maxInstallments < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['maxInstallments'],
                message: 'Meios parcelados devem permitir ao menos 2 parcelas.',
            });
        }
        if (!data.supportsInstallments && data.maxInstallments !== 1) {
            ctx.addIssue({
                code: 'custom',
                path: ['maxInstallments'],
                message: 'Meios sem parcelamento devem ter máximo de 1 parcela.',
            });
        }
        if (data.fees?.some((entry) => entry.installments > data.maxInstallments)) {
            ctx.addIssue({
                code: 'custom',
                path: ['fees'],
                message: 'A tabela de taxas contém parcela maior que o máximo configurado.',
            });
        }
        validateUniqueInstallments(data.fees, ctx);
    });

export const updatePaymentMethodSchema = z
    .object({
        name: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres.').max(100, 'O nome deve ter no máximo 100 caracteres.').optional(),
        pricingMode: z.enum(financialPricingMode.enumValues, { message: 'Tabela de preço inválida.' }).optional(),
        supportsInstallments: z.boolean().optional(),
        maxInstallments: z
            .number({ message: 'O máximo de parcelas deve ser inteiro.' })
            .int('O máximo de parcelas deve ser inteiro.')
            .min(1, 'O mínimo de parcelas é 1.')
            .max(24, 'O máximo de parcelas é 24.')
            .optional(),
        defaultFeeBps: feeBpsSchema.optional(),
        isActive: z.boolean().optional(),
        fees: z.array(paymentMethodFeeItemSchema).max(24, 'Máximo de 24 faixas de parcela.').optional(),
        departmentIds: uniqueUuidArraySchema('departamento').optional(),
        professionalIds: uniqueUuidArraySchema('profissional').optional(),
        expectedUpdatedAt: z.iso.datetime({ message: 'expectedUpdatedAt deve ser uma data ISO válida.' }).optional(),
    })
    .superRefine((data, ctx) => {
        const hasUpdateField =
            data.name !== undefined ||
            data.pricingMode !== undefined ||
            data.supportsInstallments !== undefined ||
            data.maxInstallments !== undefined ||
            data.defaultFeeBps !== undefined ||
            data.isActive !== undefined ||
            data.fees !== undefined ||
            data.departmentIds !== undefined ||
            data.professionalIds !== undefined;

        if (!hasUpdateField) {
            ctx.addIssue({
                code: 'custom',
                message: 'Informe ao menos um campo para atualização.',
            });
        }

        if (data.supportsInstallments === true && data.maxInstallments !== undefined && data.maxInstallments < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['maxInstallments'],
                message: 'Meios parcelados devem permitir ao menos 2 parcelas.',
            });
        }
        if (data.supportsInstallments === false && data.maxInstallments !== undefined && data.maxInstallments !== 1) {
            ctx.addIssue({
                code: 'custom',
                path: ['maxInstallments'],
                message: 'Meios sem parcelamento devem ter máximo de 1 parcela.',
            });
        }
        validateUniqueInstallments(data.fees, ctx);
    });

export const professionalIdParamSchema = z.object({
    professionalId: z.uuid('O ID do profissional não é um UUID válido.'),
});

export const professionalCommissionsListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: z
        .string()
        .trim()
        .max(120, 'O termo de busca deve ter no máximo 120 caracteres.')
        .transform((val) => (val === '' ? undefined : val))
        .optional(),
});

export const upsertProfessionalCommissionSchema = z
    .object({
        defaultPercentageBps: feeBpsSchema,
        commissionBase: z.enum(commissionBase.enumValues, { message: 'Base de cálculo do repasse inválida.' }),
        serviceExceptions: z
            .array(
                z.object({
                    serviceId: z.uuid('O ID do serviço não é um UUID válido.'),
                    percentageBps: feeBpsSchema,
                }),
            )
            .max(200, 'Máximo de 200 exceções por profissional.')
            .default([]),
    })
    .superRefine((data, ctx) => {
        const seen = new Set<string>();
        for (const entry of data.serviceExceptions) {
            if (seen.has(entry.serviceId)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['serviceExceptions'],
                    message: 'Não é permitido informar o mesmo serviço mais de uma vez nas exceções.',
                });
                return;
            }
            seen.add(entry.serviceId);
        }
    });

export type ClinicalServicesListQuery = z.infer<typeof clinicalServicesListQuerySchema>;
export type ClinicalServiceOptionsQuery = z.infer<typeof clinicalServiceOptionsQuerySchema>;
export type PaymentMethodsListQuery = z.infer<typeof paymentMethodsListQuerySchema>;
export type ProfessionalCommissionsListQuery = z.infer<typeof professionalCommissionsListQuerySchema>;
