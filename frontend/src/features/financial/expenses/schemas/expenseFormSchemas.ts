import { parseInputToCents } from '../../utils/money';
import { isValidDocumentForPersonType } from '../utils/expenses';
import { z } from 'zod';

const optionalTrimmed = z.string().trim();

const moneyField = (label: string) =>
    z
        .string()
        .trim()
        .min(1, `${label} é obrigatório.`)
        .refine((value) => {
            const cents = parseInputToCents(value);
            return cents !== null && cents > 0;
        }, `${label} deve ser maior que zero.`);

export const partnerFormSchema = z
    .object({
        kind: z.enum(['client', 'supplier', 'both']),
        personType: z.enum(['individual', 'company']),
        name: z
            .string()
            .trim()
            .min(2, 'O nome deve ter no mínimo 2 caracteres.')
            .max(180, 'O nome deve ter no máximo 180 caracteres.'),
        document: optionalTrimmed,
        email: optionalTrimmed,
        phone: optionalTrimmed,
        notes: optionalTrimmed,
        isActive: z.boolean(),
    })
    .superRefine((data, ctx) => {
        if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
            ctx.addIssue({ code: 'custom', path: ['email'], message: 'Informe um e-mail válido.' });
        }
        if (data.document) {
            const digits = data.document.replace(/\D/g, '');
            if (data.personType === 'individual' && digits.length !== 11) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['document'],
                    message: 'Informe um CPF válido.',
                });
            } else if (data.personType === 'company' && digits.length !== 14) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['document'],
                    message: 'Informe um CNPJ válido.',
                });
            } else if (!isValidDocumentForPersonType(data.document, data.personType)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['document'],
                    message: 'Informe um documento válido.',
                });
            }
        }
        if (data.notes.length > 500) {
            ctx.addIssue({
                code: 'custom',
                path: ['notes'],
                message: 'As observações devem ter no máximo 500 caracteres.',
            });
        }
    });

export type PartnerFormValues = z.infer<typeof partnerFormSchema>;

export const categoryFormSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, 'O nome da categoria deve ter no mínimo 2 caracteres.')
        .max(100, 'O nome da categoria deve ter no máximo 100 caracteres.'),
    description: z.string().trim().max(300, 'A descrição deve ter no máximo 300 caracteres.'),
    isActive: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export const expenseFormSchema = z
    .object({
        description: z
            .string()
            .trim()
            .min(2, 'A descrição deve ter no mínimo 2 caracteres.')
            .max(200, 'A descrição deve ter no máximo 200 caracteres.'),
        supplierId: z.string(),
        categoryId: z.string().min(1, 'Selecione uma categoria.'),
        professionalId: z.string(),
        departmentId: z.string(),
        amount: moneyField('O valor'),
        dueDate: z.string().min(1, 'Informe o vencimento.'),
        notes: z.string().trim().max(500, 'As observações devem ter no máximo 500 caracteres.'),
        registerInitialPayment: z.boolean(),
        initialPaymentAmount: z.string(),
        initialPaymentDate: z.string(),
        initialPaymentMethodId: z.string(),
    })
    .superRefine((data, ctx) => {
        if (!data.registerInitialPayment) return;
        const total = parseInputToCents(data.amount) ?? 0;
        const paid = parseInputToCents(data.initialPaymentAmount);
        if (paid === null || paid <= 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['initialPaymentAmount'],
                message: 'Informe um valor de pagamento maior que zero.',
            });
        } else if (paid > total) {
            ctx.addIssue({
                code: 'custom',
                path: ['initialPaymentAmount'],
                message: 'O pagamento não pode ser maior que o valor da despesa.',
            });
        }
        if (!data.initialPaymentDate) {
            ctx.addIssue({
                code: 'custom',
                path: ['initialPaymentDate'],
                message: 'Informe a data do pagamento.',
            });
        }
    });

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export const expensePaymentFormSchema = z.object({
    amount: moneyField('O valor do pagamento'),
    paidAt: z.string().min(1, 'Informe a data do pagamento.'),
    paymentMethodId: z.string(),
    notes: z.string().trim().max(300, 'As observações devem ter no máximo 300 caracteres.'),
});

export type ExpensePaymentFormValues = z.infer<typeof expensePaymentFormSchema>;

export const recurringExpenseFormSchema = z
    .object({
        description: z
            .string()
            .trim()
            .min(2, 'A descrição deve ter no mínimo 2 caracteres.')
            .max(200, 'A descrição deve ter no máximo 200 caracteres.'),
        supplierId: z.string(),
        categoryId: z.string().min(1, 'Selecione uma categoria.'),
        professionalId: z.string(),
        departmentId: z.string(),
        amount: moneyField('O valor mensal'),
        dayOfMonth: z
            .string()
            .trim()
            .refine((value) => {
                const day = Number(value);
                return Number.isInteger(day) && day >= 1 && day <= 31;
            }, 'Informe um dia entre 1 e 31.'),
        startDate: z.string().min(1, 'Informe a data de início.'),
        endDate: z.string(),
        isActive: z.boolean(),
        notes: z.string().trim().max(500, 'As observações devem ter no máximo 500 caracteres.'),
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

export type RecurringExpenseFormValues = z.infer<typeof recurringExpenseFormSchema>;
