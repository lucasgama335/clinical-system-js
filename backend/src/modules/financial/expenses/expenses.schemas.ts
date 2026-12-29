import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { createQueryDateSchema } from '@/modules/patients/registration/patients.schemas';
import { financialExpenseOrigin, financialPartnerKind, financialPersonType } from '@/database/schemas/expenses.schema';
import { z } from 'zod';

const optionalBooleanQuery = z.preprocess(
    (value) => {
        if (value === undefined || value === '') return undefined;
        if (value === true || value === 'true') return true;
        if (value === false || value === 'false') return false;
        return value;
    },
    z.boolean({ message: 'Valor booleano inválido.' }).optional(),
);

const optionalTrimmedQuery = (max: number, label: string) =>
    z
        .string()
        .trim()
        .max(max, `${label} deve ter no máximo ${max} caracteres.`)
        .optional()
        .transform((value) => (value === '' ? undefined : value));

const optionalTrimmedText = (max: number, label: string) =>
    z.preprocess(
        (value) => {
            if (value === undefined) return undefined;
            if (value === null) return null;
            if (typeof value === 'string') {
                const trimmed = value.trim();
                return trimmed === '' ? null : trimmed;
            }
            return value;
        },
        z.string().max(max, `${label} deve ter no máximo ${max} caracteres.`).nullable().optional(),
    );

const optionalEmailSchema = z.preprocess(
    (value) => {
        if (value === undefined) return undefined;
        if (value === null) return null;
        if (typeof value === 'string') {
            const trimmed = value.trim();
            return trimmed === '' ? null : trimmed.toLowerCase();
        }
        return value;
    },
    z.union([z.email('Informe um e-mail válido.'), z.null()]).optional(),
);

const strictIsoDateSchema = z.union([
    z.date(),
    z
        .string()
        .trim()
        .pipe(z.iso.datetime({ message: 'Informe uma data/hora ISO válida.' }))
        .transform((val) => new Date(val)),
]);

const isoCalendarDateSchema = (label: string) =>
    z
        .string({ message: `${label} é obrigatória.` })
        .trim()
        .refine((value) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const [year, month, day] = value.split('-').map(Number);
            const date = new Date(Date.UTC(year, month - 1, day));
            return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
        }, `${label} deve estar no formato válido AAAA-MM-DD.`);

const optionalIsoCalendarDateSchema = (label: string) =>
    z.preprocess(
        (value) => {
            if (value === undefined) return undefined;
            if (value === null) return null;
            if (typeof value === 'string' && value.trim() === '') return null;
            return value;
        },
        z.union([isoCalendarDateSchema(label), z.null()]).optional(),
    );

const moneyCentsSchema = (label: string) =>
    z
        .number({ message: `${label} é obrigatório e deve ser inteiro em centavos.` })
        .int(`${label} deve ser um número inteiro em centavos.`)
        .min(1, `${label} deve ser maior que zero.`)
        .max(2_000_000_000, `${label} excede o limite máximo suportado.`);

// ---------------------------------------------------------------------------
// Parceiros financeiros (clientes e fornecedores)
// ---------------------------------------------------------------------------

export const financialPartnersListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: optionalTrimmedQuery(120, 'A busca'),
    kind: z.enum(financialPartnerKind.enumValues, { message: 'Tipo de parceiro inválido.' }).optional(),
    isActive: optionalBooleanQuery,
});

export const partnerOptionsQuerySchema = z.object({
    search: optionalTrimmedQuery(120, 'A busca'),
    kind: z.enum(['client', 'supplier', 'all'], { message: 'Tipo de parceiro inválido.' }).optional(),
});

const partnerKindSchema = z.enum(financialPartnerKind.enumValues, {
    message: 'Tipo de parceiro inválido.',
});
const partnerPersonTypeSchema = z.enum(financialPersonType.enumValues, {
    message: 'Tipo de pessoa inválido.',
});
const partnerFields = {
    kind: partnerKindSchema.optional(),
    personType: partnerPersonTypeSchema.optional(),
    name: z.string({ message: 'O nome é obrigatório.' }).trim().min(2, 'O nome deve ter no mínimo 2 caracteres.').max(180, 'O nome deve ter no máximo 180 caracteres.'),
    document: optionalTrimmedText(20, 'O documento'),
    email: optionalEmailSchema,
    phone: optionalTrimmedText(30, 'O telefone'),
    notes: optionalTrimmedText(500, 'As observações'),
    isActive: z.boolean({ message: 'Valor inválido para o status.' }).optional(),
};

export const createFinancialPartnerSchema = z.object({
    ...partnerFields,
    kind: partnerKindSchema.default('supplier'),
    personType: partnerPersonTypeSchema.default('company'),
});

export const updateFinancialPartnerSchema = z
    .object({
        ...partnerFields,
        name: partnerFields.name.optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Informe ao menos um campo para atualização.',
    });

// ---------------------------------------------------------------------------
// Categorias de despesa
// ---------------------------------------------------------------------------

export const expenseCategoriesListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: optionalTrimmedQuery(120, 'A busca'),
    isActive: optionalBooleanQuery,
});

const expenseCategoryNameSchema = z
    .string({ message: 'O nome da categoria é obrigatório.' })
    .trim()
    .min(2, 'O nome da categoria deve ter no mínimo 2 caracteres.')
    .max(100, 'O nome da categoria deve ter no máximo 100 caracteres.');

const expenseCategoryDescriptionSchema = optionalTrimmedText(300, 'A descrição');

export const createExpenseCategorySchema = z.object({
    name: expenseCategoryNameSchema,
    description: expenseCategoryDescriptionSchema,
    isActive: z.boolean({ message: 'Valor inválido para o status.' }).optional(),
});

export const updateExpenseCategorySchema = z
    .object({
        name: expenseCategoryNameSchema.optional(),
        description: expenseCategoryDescriptionSchema,
        isActive: z.boolean({ message: 'Valor inválido para o status.' }).optional(),
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Informe ao menos um campo para atualização.',
    });

// ---------------------------------------------------------------------------
// Despesas e pagamentos
// ---------------------------------------------------------------------------

export const financialExpensesListQuerySchema = createPaginationSchema(20, 100, 500)
    .extend({
        search: optionalTrimmedQuery(150, 'A busca'),
        status: z
            .enum(['pending', 'partial', 'paid', 'cancelled', 'overdue', 'open'], {
                message: 'Situação da despesa inválida.',
            })
            .optional(),
        supplierId: z.uuid('O ID do fornecedor não é um UUID válido.').optional(),
        categoryId: z.uuid('O ID da categoria não é um UUID válido.').optional(),
        professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
        departmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
        origin: z.enum(financialExpenseOrigin.enumValues, { message: 'Origem da despesa inválida.' }).optional(),
        dueFrom: isoCalendarDateSchema('A data inicial').optional(),
        dueTo: isoCalendarDateSchema('A data final').optional(),
        orderBy: z.enum(['due_asc', 'due_desc', 'created_desc']).optional(),
    })
    .superRefine((data, ctx) => {
        if (data.dueFrom && data.dueTo && data.dueFrom > data.dueTo) {
            ctx.addIssue({
                code: 'custom',
                path: ['dueTo'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
        }
    });

const initialExpensePaymentSchema = z.object({
    amountCents: moneyCentsSchema('O valor do pagamento'),
    paidAt: strictIsoDateSchema,
    paymentMethodId: z.uuid('O ID do meio de pagamento não é um UUID válido.').nullable().optional(),
    notes: optionalTrimmedText(300, 'As observações do pagamento'),
});

const expenseFields = {
    description: z
        .string({ message: 'A descrição da despesa é obrigatória.' })
        .trim()
        .min(2, 'A descrição da despesa deve ter no mínimo 2 caracteres.')
        .max(200, 'A descrição da despesa deve ter no máximo 200 caracteres.'),
    supplierId: z.uuid('O ID do fornecedor não é um UUID válido.').nullable().optional(),
    categoryId: z.uuid('Selecione uma categoria de despesa válida.').optional(),
    professionalId: z.uuid('O ID do profissional não é um UUID válido.').nullable().optional(),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
    amountCents: moneyCentsSchema('O valor da despesa'),
    dueDate: isoCalendarDateSchema('O vencimento'),
    notes: optionalTrimmedText(500, 'As observações'),
};

export const createFinancialExpenseSchema = z
    .object({
        ...expenseFields,
        categoryId: z.uuid('Selecione uma categoria de despesa válida.'),
        initialPayment: initialExpensePaymentSchema.nullable().optional(),
    })
    .superRefine((data, ctx) => {
        if (data.initialPayment && data.initialPayment.amountCents > data.amountCents) {
            ctx.addIssue({
                code: 'custom',
                path: ['initialPayment', 'amountCents'],
                message: 'O valor do pagamento não pode ser maior que o valor da despesa.',
            });
        }
    });

export const updateFinancialExpenseSchema = z
    .object({
        description: expenseFields.description.optional(),
        supplierId: expenseFields.supplierId,
        categoryId: expenseFields.categoryId,
        professionalId: expenseFields.professionalId,
        departmentId: expenseFields.departmentId,
        amountCents: expenseFields.amountCents.optional(),
        dueDate: expenseFields.dueDate.optional(),
        notes: expenseFields.notes,
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Informe ao menos um campo para atualização.',
    });

export const addExpensePaymentSchema = z.object({
    amountCents: moneyCentsSchema('O valor do pagamento'),
    paidAt: strictIsoDateSchema.optional(),
    paymentMethodId: z.uuid('O ID do meio de pagamento não é um UUID válido.').nullable().optional(),
    notes: optionalTrimmedText(300, 'As observações do pagamento'),
});

export const cancelFinancialExpenseSchema = z.object({
    cancellationReason: optionalTrimmedText(300, 'O motivo do cancelamento'),
});

// ---------------------------------------------------------------------------
// Despesas recorrentes
// ---------------------------------------------------------------------------

export const recurringExpensesListQuerySchema = createPaginationSchema(20, 100, 500).extend({
    search: optionalTrimmedQuery(150, 'A busca'),
    isActive: optionalBooleanQuery,
    supplierId: z.uuid('O ID do fornecedor não é um UUID válido.').optional(),
    categoryId: z.uuid('O ID da categoria não é um UUID válido.').optional(),
    professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
});

const recurringFields = {
    description: z
        .string({ message: 'A descrição da despesa recorrente é obrigatória.' })
        .trim()
        .min(2, 'A descrição da despesa recorrente deve ter no mínimo 2 caracteres.')
        .max(200, 'A descrição da despesa recorrente deve ter no máximo 200 caracteres.'),
    supplierId: z.uuid('O ID do fornecedor não é um UUID válido.').nullable().optional(),
    categoryId: z.uuid('Selecione uma categoria de despesa válida.').optional(),
    professionalId: z.uuid('O ID do profissional não é um UUID válido.').nullable().optional(),
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').nullable().optional(),
    amountCents: moneyCentsSchema('O valor mensal'),
    dayOfMonth: z
        .number({ message: 'O dia do vencimento é obrigatório.' })
        .int('O dia do vencimento deve ser um número inteiro.')
        .min(1, 'O dia do vencimento deve estar entre 1 e 31.')
        .max(31, 'O dia do vencimento deve estar entre 1 e 31.'),
    startDate: isoCalendarDateSchema('A data de início'),
    endDate: optionalIsoCalendarDateSchema('A data de término'),
    isActive: z.boolean({ message: 'Valor inválido para o status.' }).optional(),
    notes: optionalTrimmedText(500, 'As observações'),
};

export const createRecurringExpenseSchema = z
    .object({
        ...recurringFields,
        categoryId: z.uuid('Selecione uma categoria de despesa válida.'),
        isActive: z.boolean({ message: 'Valor inválido para o status.' }).optional().default(true),
    })
    .superRefine((data, ctx) => {
        if (data.endDate && data.endDate < data.startDate) {
            ctx.addIssue({
                code: 'custom',
                path: ['endDate'],
                message: 'A data de término não pode ser anterior à data de início.',
            });
        }
    });

export const updateRecurringExpenseSchema = z
    .object({
        description: recurringFields.description.optional(),
        supplierId: recurringFields.supplierId,
        categoryId: recurringFields.categoryId,
        professionalId: recurringFields.professionalId,
        departmentId: recurringFields.departmentId,
        amountCents: recurringFields.amountCents.optional(),
        dayOfMonth: recurringFields.dayOfMonth.optional(),
        startDate: recurringFields.startDate.optional(),
        endDate: recurringFields.endDate,
        isActive: recurringFields.isActive,
        notes: recurringFields.notes,
    })
    .refine((data) => Object.values(data).some((value) => value !== undefined), {
        message: 'Informe ao menos um campo para atualização.',
    });

export const generateRecurringExpenseSchema = z.object({
    competenceMonth: z.string({ message: 'Informe a competência no formato AAAA-MM.' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Informe a competência no formato AAAA-MM.'),
});

// ---------------------------------------------------------------------------
// Fluxo de caixa
// ---------------------------------------------------------------------------

export const cashFlowSummaryQuerySchema = z
    .object({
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

export type FinancialPartnersListQuery = z.infer<typeof financialPartnersListQuerySchema>;
export type PartnerOptionsQuery = z.infer<typeof partnerOptionsQuerySchema>;
export type ExpenseCategoriesListQuery = z.infer<typeof expenseCategoriesListQuerySchema>;
export type FinancialExpensesListQuery = z.infer<typeof financialExpensesListQuerySchema>;
export type RecurringExpensesListQuery = z.infer<typeof recurringExpensesListQuerySchema>;
export type CashFlowSummaryQuery = z.infer<typeof cashFlowSummaryQuerySchema>;
