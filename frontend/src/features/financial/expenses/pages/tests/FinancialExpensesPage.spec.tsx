import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinancialExpense, ApiRecurringExpense } from '../../types';
import { FinancialExpensesPage } from '../FinancialExpensesPage';

const mocks = vi.hoisted(() => ({
    useMyPermissions: vi.fn(),
    useExpenseOptions: vi.fn(),
    useFinancialPartnerOptions: vi.fn(),
    useExpenseCategoryOptions: vi.fn(),
    useCashFlowSummary: vi.fn(),
    useFinancialExpensesList: vi.fn(),
    useDeleteFinancialExpense: vi.fn(),
    useCancelExpense: vi.fn(),
    useCreateFinancialExpense: vi.fn(),
    useUpdateFinancialExpense: vi.fn(),
    useFinancialExpenseDetail: vi.fn(),
    useAddExpensePayment: vi.fn(),
    useRemoveExpensePayment: vi.fn(),
    useCreateFinancialPartner: vi.fn(),
    useUpdateFinancialPartner: vi.fn(),
    useCreateExpenseCategory: vi.fn(),
    useUpdateExpenseCategory: vi.fn(),
    useRecurringExpensesList: vi.fn(),
    useCreateRecurringExpense: vi.fn(),
    useUpdateRecurringExpense: vi.fn(),
    useDeleteRecurringExpense: vi.fn(),
    useGenerateRecurringExpense: vi.fn(),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: mocks.useMyPermissions,
}));

vi.mock('../../api/expensesApi', () => ({
    useExpenseOptions: mocks.useExpenseOptions,
    useFinancialPartnerOptions: mocks.useFinancialPartnerOptions,
    useExpenseCategoryOptions: mocks.useExpenseCategoryOptions,
    useCashFlowSummary: mocks.useCashFlowSummary,
    useFinancialExpensesList: mocks.useFinancialExpensesList,
    useDeleteFinancialExpense: mocks.useDeleteFinancialExpense,
    useCancelExpense: mocks.useCancelExpense,
    useCreateFinancialExpense: mocks.useCreateFinancialExpense,
    useUpdateFinancialExpense: mocks.useUpdateFinancialExpense,
    useFinancialExpenseDetail: mocks.useFinancialExpenseDetail,
    useAddExpensePayment: mocks.useAddExpensePayment,
    useRemoveExpensePayment: mocks.useRemoveExpensePayment,
    useCreateFinancialPartner: mocks.useCreateFinancialPartner,
    useUpdateFinancialPartner: mocks.useUpdateFinancialPartner,
    useCreateExpenseCategory: mocks.useCreateExpenseCategory,
    useUpdateExpenseCategory: mocks.useUpdateExpenseCategory,
    useRecurringExpensesList: mocks.useRecurringExpensesList,
    useCreateRecurringExpense: mocks.useCreateRecurringExpense,
    useUpdateRecurringExpense: mocks.useUpdateRecurringExpense,
    useDeleteRecurringExpense: mocks.useDeleteRecurringExpense,
    useGenerateRecurringExpense: mocks.useGenerateRecurringExpense,
}));

const PENDING_EXPENSE: ApiFinancialExpense = {
    id: 'expense-pending',
    description: 'Conta de energia',
    supplierId: 'p1',
    supplierName: 'Fornecedor Alpha',
    categoryId: 'c1',
    categoryName: 'Energia',
    professionalId: 'u1',
    professionalName: 'Dra. Ana',
    departmentId: 'd1',
    departmentName: 'Recepção',
    amountCents: 10000,
    paidTotalCents: 0,
    remainingCents: 10000,
    status: 'pending',
    isOverdue: true,
    origin: 'one_off',
    dueDate: '2026-12-20',
    competenceDate: null,
    recurringExpenseId: null,
    notes: 'Conta do mês',
    cancelledAt: null,
    cancelledById: null,
    cancellationReason: null,
    createdById: 'u-admin',
    updatedById: null,
    createdAt: '2026-12-20T12:00:00.000Z',
    updatedAt: '2026-12-20T12:00:00.000Z',
};

const PAID_RECURRING_EXPENSE: ApiFinancialExpense = {
    ...PENDING_EXPENSE,
    id: 'expense-paid',
    description: 'Aluguel',
    status: 'paid',
    isOverdue: false,
    origin: 'recurring',
    recurringExpenseId: 'rec-1',
    competenceDate: '2026-12-01',
    amountCents: 150000,
    paidTotalCents: 150000,
    remainingCents: 0,
    dueDate: '2026-12-05',
};

const RECURRING_TEMPLATE: ApiRecurringExpense = {
    id: 'rec-1',
    description: 'Aluguel da clínica',
    supplierId: 'p1',
    supplierName: 'Fornecedor Alpha',
    categoryId: 'c1',
    categoryName: 'Aluguel',
    professionalId: null,
    professionalName: null,
    departmentId: 'd1',
    departmentName: 'Recepção',
    amountCents: 150000,
    dayOfMonth: 5,
    startDate: '2026-12-01',
    endDate: null,
    isActive: true,
    notes: null,
    createdById: 'u-admin',
    updatedById: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
};

function mutationMock(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
    return { mutateAsync, isPending: false };
}

function setPermissions(can: (code: string) => boolean) {
    mocks.useMyPermissions.mockReturnValue({ isLoading: false, can });
}

describe('[INTEGRATION TEST]: FinancialExpensesPage', () => {
    let generateRecurring: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        setPermissions((code) =>
            code === 'financial-expenses:show' || code === 'financial-expenses:manage'
                ? true
                : false,
        );
        const emptyMutation = () => mutationMock(vi.fn().mockResolvedValue(undefined));
        mocks.useExpenseOptions.mockReturnValue({
            data: {
                departments: [{ id: 'd1', name: 'Recepção' }],
                professionals: [{ id: 'u1', name: 'Dra. Ana' }],
                paymentMethods: [{ id: 'pm1', name: 'Pix' }],
            },
        });
        mocks.useFinancialPartnerOptions.mockReturnValue({
            data: [{ id: 'p1', name: 'Fornecedor Alpha', kind: 'supplier', document: null }],
        });
        mocks.useExpenseCategoryOptions.mockReturnValue({
            data: [
                { id: 'c1', name: 'Energia', isActive: true },
                { id: 'c2', name: 'Aluguel', isActive: true },
            ],
        });
        mocks.useCashFlowSummary.mockReturnValue({
            data: {
                periodStart: '2026-12-01',
                periodEnd: '2026-12-31',
                incomeReceivedCents: 200000,
                expensesPaidCents: 35000,
                netResultCents: 165000,
                openPayablesCents: 40000,
                overduePayablesCents: 10000,
                activeRecurringMonthlyCents: 150000,
            },
            isLoading: false,
        });
        mocks.useFinancialExpensesList.mockReturnValue({
            data: {
                expenses: [PENDING_EXPENSE, PAID_RECURRING_EXPENSE],
                summary: {
                    totalCount: 2,
                    totalAmountCents: 160000,
                    openCount: 1,
                    openTotalCents: 10000,
                    overdueCount: 1,
                    overdueTotalCents: 10000,
                    paidTotalCents: 150000,
                },
                meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
            },
            isLoading: false,
            isFetching: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        generateRecurring = vi.fn().mockResolvedValue({
            recurringExpenseId: 'rec-1',
            competenceDate: '2026-12-01',
            dueDate: '2026-12-05',
            created: true,
            expenseId: 'generated-1',
        });
        mocks.useRecurringExpensesList.mockReturnValue({
            data: {
                items: [RECURRING_TEMPLATE],
                meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
            },
            isLoading: false,
            isFetching: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        mocks.useDeleteFinancialExpense.mockReturnValue(emptyMutation());
        mocks.useCancelExpense.mockReturnValue(emptyMutation());
        mocks.useCreateFinancialExpense.mockReturnValue(emptyMutation());
        mocks.useUpdateFinancialExpense.mockReturnValue(emptyMutation());
        mocks.useFinancialExpenseDetail.mockReturnValue({
            data: undefined,
            isLoading: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        mocks.useAddExpensePayment.mockReturnValue(emptyMutation());
        mocks.useRemoveExpensePayment.mockReturnValue(emptyMutation());
        mocks.useCreateFinancialPartner.mockReturnValue(emptyMutation());
        mocks.useUpdateFinancialPartner.mockReturnValue(emptyMutation());
        mocks.useCreateExpenseCategory.mockReturnValue(emptyMutation());
        mocks.useUpdateExpenseCategory.mockReturnValue(emptyMutation());
        mocks.useCreateRecurringExpense.mockReturnValue(emptyMutation());
        mocks.useUpdateRecurringExpense.mockReturnValue(emptyMutation());
        mocks.useDeleteRecurringExpense.mockReturnValue(emptyMutation());
        mocks.useGenerateRecurringExpense.mockReturnValue({
            mutateAsync: generateRecurring,
            isPending: false,
        });
    });

    it('exibe resumo, contas a pagar e badges de atraso/recorrência', () => {
        render(<FinancialExpensesPage />);

        expect(
            screen.getByRole('heading', { name: 'Despesas e Contas a Pagar' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Contas em aberto')).toBeInTheDocument();
        expect(screen.getAllByText('R$ 400,00').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('R$ 350,00').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('R$ 1.650,00').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('R$ 1.500,00').length).toBeGreaterThanOrEqual(1);

        expect(screen.getAllByText('Conta de energia').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Aluguel').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Atrasada').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Recorrente').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Dra. Ana').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Recepção').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Fornecedor Alpha').length).toBeGreaterThanOrEqual(1);

        expect(
            screen.getAllByRole('button', {
                name: 'Registrar pagamento da despesa Conta de energia',
            }).length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByRole('button', { name: 'Editar despesa Conta de energia' }).length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByRole('button', { name: 'Cancelar despesa Conta de energia' }).length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByRole('button', { name: 'Excluir despesa Conta de energia' }).length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByRole('button', { name: 'Ver pagamentos da despesa Aluguel' }).length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.queryByRole('button', { name: 'Editar despesa Aluguel' }),
        ).not.toBeInTheDocument();
    });

    it('alimenta a listagem com filtros e alterna para todas as saídas', () => {
        render(<FinancialExpensesPage />);

        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            page: 1,
            status: 'open',
            orderBy: 'due_asc',
        });

        fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'overdue' } });
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            status: 'overdue',
            page: 1,
        });

        fireEvent.change(screen.getByLabelText('Fornecedor'), { target: { value: 'p1' } });
        fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'c1' } });
        fireEvent.change(screen.getByLabelText('Profissional'), { target: { value: 'u1' } });
        fireEvent.change(screen.getByLabelText('Departamento'), { target: { value: 'd1' } });
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            supplierId: 'p1',
            categoryId: 'c1',
            professionalId: 'u1',
            departmentId: 'd1',
        });

        fireEvent.change(screen.getByLabelText('Vencimento de'), {
            target: { value: '2026-12-01' },
        });
        fireEvent.change(screen.getByLabelText('Vencimento até'), {
            target: { value: '2026-12-31' },
        });
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            dueFrom: '2026-12-01',
            dueTo: '2026-12-31',
        });

        fireEvent.click(screen.getByRole('tab', { name: 'Todas as saídas' }));
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            page: 1,
            orderBy: 'created_desc',
        });
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).not.toHaveProperty('status');
    });

    it('permite escolher datas específicas de vencimento e bloqueia intervalo inválido', () => {
        render(<FinancialExpensesPage />);

        const dueFrom = screen.getByLabelText('Vencimento de');
        const dueTo = screen.getByLabelText('Vencimento até');
        expect(dueFrom).toHaveAttribute('type', 'date');
        expect(dueTo).toHaveAttribute('type', 'date');

        fireEvent.change(dueFrom, { target: { value: '2026-12-31' } });
        fireEvent.change(dueTo, { target: { value: '2026-12-01' } });

        expect(screen.getByRole('alert')).toHaveTextContent(
            'A data inicial não pode ser posterior à data final.',
        );
        expect(dueFrom).toHaveAttribute('aria-invalid', 'true');
        expect(dueTo).toHaveAttribute('aria-describedby', 'expenses-due-range-error');
        const invalidParams = mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0];
        expect(invalidParams).not.toHaveProperty('dueFrom');
        expect(invalidParams).not.toHaveProperty('dueTo');

        fireEvent.change(dueTo, { target: { value: '2027-01-15' } });
        expect(
            screen.queryByText('A data inicial não pode ser posterior à data final.'),
        ).not.toBeInTheDocument();
        expect(mocks.useFinancialExpensesList.mock.calls.at(-1)?.[0]).toMatchObject({
            dueFrom: '2026-12-31',
            dueTo: '2027-01-15',
        });
    });

    it('lista recorrentes e gera competência manualmente', async () => {
        render(<FinancialExpensesPage />);

        fireEvent.click(screen.getByRole('tab', { name: 'Recorrentes' }));
        expect(screen.getAllByText('Aluguel da clínica').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('Todo dia 5')).toBeInTheDocument();

        fireEvent.click(
            screen.getAllByRole('button', {
                name: 'Gerar competência para Aluguel da clínica',
            })[0]!,
        );
        expect(screen.getByRole('dialog')).toHaveTextContent('Gerar competência');
        fireEvent.click(screen.getByRole('button', { name: 'Gerar competência' }));

        await waitFor(() =>
            expect(generateRecurring).toHaveBeenCalledWith({
                id: 'rec-1',
                competenceMonth: expect.stringMatching(/^\d{4}-\d{2}$/),
            }),
        );
    });

    it('oculta ações de gerenciamento para usuário somente leitura e bloqueia sem permissão', () => {
        setPermissions((code) => code === 'financial-expenses:show');
        const { unmount } = render(<FinancialExpensesPage />);
        expect(screen.queryByRole('button', { name: 'Nova despesa' })).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: 'Registrar pagamento da despesa Conta de energia',
            }),
        ).not.toBeInTheDocument();
        unmount();

        setPermissions(() => false);
        render(<FinancialExpensesPage />);
        expect(screen.getByText('Acesso restrito')).toBeInTheDocument();
        expect(
            screen.getByText('Você não possui permissão para visualizar as despesas da clínica.'),
        ).toBeInTheDocument();
    });
});
