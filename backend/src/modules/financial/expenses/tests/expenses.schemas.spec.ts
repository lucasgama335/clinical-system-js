import { describe, expect, it } from 'vitest';
import {
    addExpensePaymentSchema,
    cancelFinancialExpenseSchema,
    cashFlowSummaryQuerySchema,
    createExpenseCategorySchema,
    createFinancialExpenseSchema,
    createFinancialPartnerSchema,
    createRecurringExpenseSchema,
    financialExpensesListQuerySchema,
    generateRecurringExpenseSchema,
    updateFinancialExpenseSchema,
    updateFinancialPartnerSchema,
    updateRecurringExpenseSchema,
} from '../expenses.schemas';

const UUID = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('[UNIT TEST]: Módulo de Despesas - Schemas Zod', () => {
    it('valida e normaliza parceiro financeiro', () => {
        const parsed = createFinancialPartnerSchema.parse({
            name: '  Clínica Fornecedora Ltda  ',
            email: '  Contato@Fornecedor.com ',
            phone: '  (79) 99999-0000 ',
        });

        expect(parsed.name).toBe('Clínica Fornecedora Ltda');
        expect(parsed.email).toBe('contato@fornecedor.com');
        expect(parsed.phone).toBe('(79) 99999-0000');
        expect(parsed.kind).toBe('supplier');
        expect(parsed.personType).toBe('company');

        expect(() => createFinancialPartnerSchema.parse({ name: 'A' })).toThrow();
        expect(() => createFinancialPartnerSchema.parse({ name: 'Fornecedor', email: 'invalido' })).toThrow();
        expect(() => updateFinancialPartnerSchema.parse({})).toThrow('Informe ao menos um campo para atualização.');
        expect(updateFinancialPartnerSchema.parse({ isActive: false }).isActive).toBe(false);
    });

    it('valida categoria de despesa', () => {
        expect(createExpenseCategorySchema.parse({ name: '  Energia  ' }).name).toBe('Energia');
        expect(() => createExpenseCategorySchema.parse({ name: ' ' })).toThrow();
        expect(() => createExpenseCategorySchema.parse({ name: 'X' })).toThrow();
    });

    it('valida despesa, pagamento inicial e vencimento', () => {
        const parsed = createFinancialExpenseSchema.parse({
            description: '  Conta de energia  ',
            categoryId: UUID,
            supplierId: UUID_2,
            professionalId: UUID,
            departmentId: UUID_2,
            amountCents: 45000,
            dueDate: '2027-01-15',
            initialPayment: {
                amountCents: 20000,
                paidAt: '2026-12-29T12:00:00.000Z',
                paymentMethodId: UUID,
            },
        });
        expect(parsed.description).toBe('Conta de energia');
        expect(parsed.amountCents).toBe(45000);
        expect(parsed.initialPayment?.paidAt).toBeInstanceOf(Date);

        expect(() =>
            createFinancialExpenseSchema.parse({
                description: 'Conta',
                categoryId: UUID,
                amountCents: 1000,
                dueDate: '2027-01-15',
                initialPayment: { amountCents: 2000, paidAt: '2026-12-29T12:00:00.000Z' },
            }),
        ).toThrow('O valor do pagamento não pode ser maior que o valor da despesa.');
        expect(() =>
            createFinancialExpenseSchema.parse({
                description: 'Conta',
                categoryId: UUID,
                amountCents: 1000,
                dueDate: '2027-02-30',
            }),
        ).toThrow();
        expect(() =>
            createFinancialExpenseSchema.parse({
                description: 'Conta',
                categoryId: UUID,
                amountCents: 0,
                dueDate: '2027-01-15',
            }),
        ).toThrow();
        expect(() => updateFinancialExpenseSchema.parse({})).toThrow();
        expect(() => addExpensePaymentSchema.parse({ amountCents: 0 })).toThrow();
        expect(addExpensePaymentSchema.parse({ amountCents: 100 }).paidAt).toBeUndefined();
        expect(cancelFinancialExpenseSchema.parse({ cancellationReason: '  Duplicada ' }).cancellationReason).toBe('Duplicada');
    });

    it('valida filtros da listagem de despesas e fluxo de caixa', () => {
        const parsed = financialExpensesListQuerySchema.parse({
            page: '2',
            limit: '10',
            status: 'overdue',
            supplierId: UUID,
            professionalId: UUID_2,
            dueFrom: '2026-12-01',
            dueTo: '2026-12-31',
            orderBy: 'due_asc',
        });
        expect(parsed.page).toBe(2);
        expect(parsed.status).toBe('overdue');
        expect(parsed.dueFrom).toBe('2026-12-01');
        expect(() => financialExpensesListQuerySchema.parse({ status: 'invalido' })).toThrow();
        expect(() => financialExpensesListQuerySchema.parse({ dueFrom: '2026-12-31', dueTo: '2026-12-01' })).toThrow();
        expect(() => financialExpensesListQuerySchema.parse({ dueFrom: '2026-13-01' })).toThrow();

        const period = cashFlowSummaryQuerySchema.parse({ startDate: '2026-12-01', endDate: '2026-12-31' });
        expect(period.startDate).toBeInstanceOf(Date);
        expect(period.endDate).toBeInstanceOf(Date);
        expect(() => cashFlowSummaryQuerySchema.parse({ startDate: '2026-12-31', endDate: '2026-12-01' })).toThrow();
    });

    it('valida despesa recorrente e geração de competência', () => {
        const parsed = createRecurringExpenseSchema.parse({
            description: 'Aluguel',
            categoryId: UUID,
            amountCents: 150000,
            dayOfMonth: 31,
            startDate: '2026-12-01',
            endDate: '2027-12-31',
            departmentId: UUID_2,
        });
        expect(parsed.isActive).toBe(true);
        expect(parsed.dayOfMonth).toBe(31);
        expect(() =>
            createRecurringExpenseSchema.parse({
                description: 'Aluguel',
                categoryId: UUID,
                amountCents: 100,
                dayOfMonth: 0,
                startDate: '2026-12-01',
            }),
        ).toThrow();
        expect(() =>
            createRecurringExpenseSchema.parse({
                description: 'Aluguel',
                categoryId: UUID,
                amountCents: 100,
                dayOfMonth: 10,
                startDate: '2026-12-10',
                endDate: '2026-12-01',
            }),
        ).toThrow();
        expect(() => updateRecurringExpenseSchema.parse({})).toThrow();
        expect(generateRecurringExpenseSchema.parse({ competenceMonth: '2026-12' }).competenceMonth).toBe('2026-12');
        expect(() => generateRecurringExpenseSchema.parse({ competenceMonth: '2026-13' })).toThrow();
    });
});
