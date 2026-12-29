import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinancialExpense } from '../../types';
import { ExpensePaymentModal } from '../ExpensePaymentModal';

const mocks = vi.hoisted(() => ({
    useFinancialExpenseDetail: vi.fn(),
    useExpenseOptions: vi.fn(),
    useAddExpensePayment: vi.fn(),
    useRemoveExpensePayment: vi.fn(),
}));

vi.mock('../../api/expensesApi', () => ({
    useFinancialExpenseDetail: mocks.useFinancialExpenseDetail,
    useExpenseOptions: mocks.useExpenseOptions,
    useAddExpensePayment: mocks.useAddExpensePayment,
    useRemoveExpensePayment: mocks.useRemoveExpensePayment,
}));

const PARTIAL_EXPENSE: ApiFinancialExpense = {
    id: 'expense-1',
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
    paidTotalCents: 3000,
    remainingCents: 7000,
    status: 'partial',
    isOverdue: true,
    origin: 'one_off',
    dueDate: '2026-12-20',
    competenceDate: null,
    recurringExpenseId: null,
    notes: 'Conta mensal',
    cancelledAt: null,
    cancelledById: null,
    cancellationReason: null,
    createdById: 'u-admin',
    updatedById: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
    payments: [
        {
            id: 'pay-1',
            expenseId: 'expense-1',
            amountCents: 3000,
            paidAt: '2026-12-28T12:00:00.000Z',
            paymentMethodId: 'pm1',
            paymentMethodName: 'Pix',
            notes: null,
            createdById: 'u-admin',
            createdAt: '2026-12-28T12:00:00.000Z',
        },
    ],
};

describe('[INTEGRATION TEST]: ExpensePaymentModal', () => {
    let addPayment: ReturnType<typeof vi.fn>;
    let removePayment: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        addPayment = vi.fn().mockResolvedValue({
            ...PARTIAL_EXPENSE,
            status: 'paid',
            paidTotalCents: 10000,
            remainingCents: 0,
        });
        removePayment = vi.fn().mockResolvedValue(PARTIAL_EXPENSE);
        mocks.useFinancialExpenseDetail.mockReturnValue({
            data: PARTIAL_EXPENSE,
            isLoading: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        mocks.useExpenseOptions.mockReturnValue({
            data: {
                departments: [],
                professionals: [],
                paymentMethods: [{ id: 'pm1', name: 'Pix' }],
            },
        });
        mocks.useAddExpensePayment.mockReturnValue({ mutateAsync: addPayment, isPending: false });
        mocks.useRemoveExpensePayment.mockReturnValue({
            mutateAsync: removePayment,
            isPending: false,
        });
    });

    it('exibe saldo, vínculos, histórico e registra pagamento do valor restante', async () => {
        const onClose = vi.fn();
        render(<ExpensePaymentModal open expenseId="expense-1" onClose={onClose} />);

        expect(screen.getByText('Conta de energia')).toBeInTheDocument();
        expect(screen.getByText('Atrasada')).toBeInTheDocument();
        expect(screen.getByText('Fornecedor Alpha')).toBeInTheDocument();
        expect(screen.getByText('Dra. Ana')).toBeInTheDocument();
        expect(screen.getByText('Recepção')).toBeInTheDocument();
        expect(screen.getByText(/Conta mensal/)).toBeInTheDocument();
        expect(screen.getAllByText('Pix').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByLabelText(/^Valor do pagamento/)).toHaveValue('R$ 70,00');

        fireEvent.change(screen.getByLabelText(/^Valor do pagamento/), {
            target: { value: '2500' },
        });
        fireEvent.change(screen.getByLabelText('Forma de pagamento'), {
            target: { value: 'pm1' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }));

        await waitFor(() =>
            expect(addPayment).toHaveBeenCalledWith({
                id: 'expense-1',
                payload: expect.objectContaining({
                    amountCents: 2500,
                    paymentMethodId: 'pm1',
                    paidAt: expect.any(String),
                }),
            }),
        );
    });

    it('desfaz pagamento existente após confirmação', async () => {
        render(<ExpensePaymentModal open expenseId="expense-1" onClose={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: /^Desfazer pagamento de R\$/ }));
        expect(screen.getByRole('heading', { name: 'Desfazer pagamento' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Desfazer pagamento' }));

        await waitFor(() =>
            expect(removePayment).toHaveBeenCalledWith({ id: 'expense-1', paymentId: 'pay-1' }),
        );
    });
});
