import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinancialExpense } from '../../types';
import { ExpenseFormModal } from '../ExpenseFormModal';

const mocks = vi.hoisted(() => ({
    useExpenseOptions: vi.fn(),
    useFinancialPartnerOptions: vi.fn(),
    useExpenseCategoryOptions: vi.fn(),
    useCreateFinancialExpense: vi.fn(),
    useUpdateFinancialExpense: vi.fn(),
}));

vi.mock('../../api/expensesApi', () => ({
    useExpenseOptions: mocks.useExpenseOptions,
    useFinancialPartnerOptions: mocks.useFinancialPartnerOptions,
    useExpenseCategoryOptions: mocks.useExpenseCategoryOptions,
    useCreateFinancialExpense: mocks.useCreateFinancialExpense,
    useUpdateFinancialExpense: mocks.useUpdateFinancialExpense,
}));

vi.mock('../PartnerFormModal', () => ({ PartnerFormModal: () => null }));
vi.mock('../ExpenseCategoryFormModal', () => ({ ExpenseCategoryFormModal: () => null }));

const EXISTING_EXPENSE: ApiFinancialExpense = {
    id: 'expense-1',
    description: 'Energia existente',
    supplierId: 'p1',
    supplierName: 'Fornecedor Alpha',
    categoryId: 'c1',
    categoryName: 'Energia',
    professionalId: null,
    professionalName: null,
    departmentId: null,
    departmentName: null,
    amountCents: 10000,
    paidTotalCents: 0,
    remainingCents: 10000,
    status: 'pending',
    isOverdue: false,
    origin: 'one_off',
    dueDate: '2027-01-15',
    competenceDate: null,
    recurringExpenseId: null,
    notes: null,
    cancelledAt: null,
    cancelledById: null,
    cancellationReason: null,
    createdById: 'u-admin',
    updatedById: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
};

describe('[INTEGRATION TEST]: ExpenseFormModal', () => {
    let createExpense: ReturnType<typeof vi.fn>;
    let updateExpense: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        createExpense = vi.fn().mockResolvedValue({ ...EXISTING_EXPENSE, id: 'novo' });
        updateExpense = vi.fn().mockResolvedValue(EXISTING_EXPENSE);
        mocks.useExpenseOptions.mockReturnValue({
            data: {
                departments: [{ id: 'd1', name: 'Recepção' }],
                professionals: [{ id: 'u1', name: 'Dra. Ana' }],
                paymentMethods: [{ id: 'pm1', name: 'Pix' }],
            },
            isLoading: false,
        });
        mocks.useFinancialPartnerOptions.mockReturnValue({
            data: [{ id: 'p1', name: 'Fornecedor Alpha', kind: 'supplier', document: null }],
            isLoading: false,
        });
        mocks.useExpenseCategoryOptions.mockReturnValue({
            data: [
                { id: 'c1', name: 'Energia', isActive: true },
                { id: 'c2', name: 'Aluguel', isActive: true },
                { id: 'c3', name: 'Inativa', isActive: false },
            ],
            isLoading: false,
        });
        mocks.useCreateFinancialExpense.mockReturnValue({
            mutateAsync: createExpense,
            isPending: false,
        });
        mocks.useUpdateFinancialExpense.mockReturnValue({
            mutateAsync: updateExpense,
            isPending: false,
        });
    });

    it('valida campos, vincula profissional/departamento e registra pagamento inicial', async () => {
        const onClose = vi.fn();
        render(<ExpenseFormModal open expense={null} onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar despesa' }));
        expect(
            await screen.findByText('A descrição deve ter no mínimo 2 caracteres.'),
        ).toBeInTheDocument();
        expect(screen.getByText('Selecione uma categoria.')).toBeInTheDocument();
        expect(createExpense).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/^Descrição/), {
            target: { value: '  Conta de energia  ' },
        });
        fireEvent.change(screen.getByLabelText('Fornecedor (opcional)'), {
            target: { value: 'p1' },
        });
        fireEvent.change(screen.getByLabelText(/^Categoria/), { target: { value: 'c1' } });
        fireEvent.change(screen.getByLabelText('Profissional relacionado (opcional)'), {
            target: { value: 'u1' },
        });
        fireEvent.change(screen.getByLabelText('Departamento (opcional)'), {
            target: { value: 'd1' },
        });
        fireEvent.change(screen.getByLabelText(/^Valor/), { target: { value: '12345' } });
        fireEvent.change(screen.getByLabelText(/^Vencimento/), {
            target: { value: '2027-01-15' },
        });

        fireEvent.click(screen.getByRole('switch', { name: 'Registrar pagamento agora' }));
        fireEvent.change(screen.getByLabelText('Forma (opcional)'), { target: { value: 'pm1' } });

        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar despesa' }));

        await waitFor(() =>
            expect(createExpense).toHaveBeenCalledWith(
                expect.objectContaining({
                    description: 'Conta de energia',
                    supplierId: 'p1',
                    categoryId: 'c1',
                    professionalId: 'u1',
                    departmentId: 'd1',
                    amountCents: 12345,
                    dueDate: '2027-01-15',
                    initialPayment: expect.objectContaining({
                        amountCents: 12345,
                        paymentMethodId: 'pm1',
                        paidAt: expect.any(String),
                    }),
                }),
            ),
        );
        expect(onClose).toHaveBeenCalled();
    });

    it('carrega despesa existente e envia atualização sem pagamento inicial', async () => {
        const onClose = vi.fn();
        render(<ExpenseFormModal open expense={EXISTING_EXPENSE} onClose={onClose} />);

        expect(screen.getByLabelText(/^Descrição/)).toHaveValue('Energia existente');
        expect(screen.getByLabelText('Fornecedor (opcional)')).toHaveValue('p1');
        expect(screen.getByLabelText(/^Categoria/)).toHaveValue('c1');
        expect(screen.getByLabelText(/^Valor/)).toHaveValue('R$ 100,00');
        expect(
            screen.queryByRole('switch', { name: 'Registrar pagamento agora' }),
        ).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/^Descrição/), {
            target: { value: 'Energia atualizada' },
        });
        fireEvent.change(screen.getByLabelText(/^Valor/), { target: { value: '15050' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

        await waitFor(() =>
            expect(updateExpense).toHaveBeenCalledWith({
                id: 'expense-1',
                payload: expect.objectContaining({
                    description: 'Energia atualizada',
                    amountCents: 15050,
                    supplierId: 'p1',
                    categoryId: 'c1',
                }),
            }),
        );
        expect(updateExpense.mock.calls[0]?.[0]?.payload).not.toHaveProperty('initialPayment');
        expect(onClose).toHaveBeenCalled();
    });
});
