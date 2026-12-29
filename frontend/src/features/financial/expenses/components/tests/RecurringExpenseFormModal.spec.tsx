import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringExpenseFormModal } from '../RecurringExpenseFormModal';

const mocks = vi.hoisted(() => ({
    useExpenseOptions: vi.fn(),
    useFinancialPartnerOptions: vi.fn(),
    useExpenseCategoryOptions: vi.fn(),
    useCreateRecurringExpense: vi.fn(),
    useUpdateRecurringExpense: vi.fn(),
}));

vi.mock('../../api/expensesApi', () => ({
    useExpenseOptions: mocks.useExpenseOptions,
    useFinancialPartnerOptions: mocks.useFinancialPartnerOptions,
    useExpenseCategoryOptions: mocks.useExpenseCategoryOptions,
    useCreateRecurringExpense: mocks.useCreateRecurringExpense,
    useUpdateRecurringExpense: mocks.useUpdateRecurringExpense,
}));

describe('[INTEGRATION TEST]: RecurringExpenseFormModal', () => {
    let createRecurring: ReturnType<typeof vi.fn>;
    let updateRecurring: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.clearAllMocks();
        createRecurring = vi.fn().mockResolvedValue({
            id: 'rec-new',
            description: 'Aluguel',
            supplierId: 'p1',
            supplierName: 'Fornecedor Alpha',
            categoryId: 'c1',
            categoryName: 'Aluguel',
            professionalId: 'u1',
            professionalName: 'Dra. Ana',
            departmentId: 'd1',
            departmentName: 'Recepção',
            amountCents: 150000,
            dayOfMonth: 31,
            startDate: '2027-01-01',
            endDate: null,
            isActive: false,
            notes: null,
            createdById: 'u-admin',
            updatedById: null,
            createdAt: '2026-12-29T12:00:00.000Z',
            updatedAt: '2026-12-29T12:00:00.000Z',
        });
        updateRecurring = vi.fn();
        mocks.useExpenseOptions.mockReturnValue({
            data: {
                departments: [
                    { id: 'd1', name: 'Recepção' },
                    { id: 'd2', name: 'Financeiro' },
                ],
                professionals: [
                    { id: 'u1', name: 'Dra. Ana Cardoso' },
                    { id: 'u2', name: 'Dr. João Silva' },
                ],
                paymentMethods: [],
            },
            isFetching: false,
        });
        mocks.useFinancialPartnerOptions.mockReturnValue({
            data: [{ id: 'p1', name: 'Fornecedor Alpha', kind: 'supplier', document: null }],
        });
        mocks.useExpenseCategoryOptions.mockReturnValue({
            data: [
                { id: 'c1', name: 'Aluguel', isActive: true },
                { id: 'c2', name: 'Energia', isActive: true },
            ],
        });
        mocks.useCreateRecurringExpense.mockReturnValue({
            mutateAsync: createRecurring,
            isPending: false,
        });
        mocks.useUpdateRecurringExpense.mockReturnValue({
            mutateAsync: updateRecurring,
            isPending: false,
        });
    });

    it('usa busca assíncrona para profissional e departamento e envia o payload completo', async () => {
        const onClose = vi.fn();
        render(<RecurringExpenseFormModal open recurring={null} onClose={onClose} />);

        fireEvent.change(screen.getByLabelText(/^Descrição/), {
            target: { value: '  Aluguel da clínica  ' },
        });
        fireEvent.change(screen.getByLabelText('Fornecedor (opcional)'), {
            target: { value: 'p1' },
        });
        fireEvent.change(screen.getByLabelText(/^Categoria/), { target: { value: 'c1' } });

        const professionalCombo = screen.getByRole('combobox', {
            name: /Profissional relacionado/,
        });
        fireEvent.focus(professionalCombo);
        fireEvent.change(professionalCombo, { target: { value: 'ana' } });
        expect(screen.queryByText('Dr. João Silva')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('option', { name: /Dra\. Ana Cardoso/ }));
        expect(screen.getByText('Dra. Ana Cardoso')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Limpar seleção de Dra. Ana Cardoso' }),
        ).toBeInTheDocument();

        const departmentCombo = screen.getByRole('combobox', { name: /Departamento/ });
        fireEvent.focus(departmentCombo);
        fireEvent.change(departmentCombo, { target: { value: 'recep' } });
        expect(screen.queryByText('Financeiro')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('option', { name: /Recepção/ }));
        expect(screen.getByText('Recepção')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/^Valor mensal/), {
            target: { value: '150000' },
        });
        fireEvent.change(screen.getByLabelText(/^Dia do vencimento/), {
            target: { value: '31' },
        });
        fireEvent.change(screen.getByLabelText(/^Início da vigência/), {
            target: { value: '2027-01-01' },
        });
        fireEvent.click(screen.getByRole('switch', { name: 'Despesa recorrente ativa' }));

        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar recorrente' }));

        await waitFor(() =>
            expect(createRecurring).toHaveBeenCalledWith({
                description: 'Aluguel da clínica',
                supplierId: 'p1',
                categoryId: 'c1',
                professionalId: 'u1',
                departmentId: 'd1',
                amountCents: 150000,
                dayOfMonth: 31,
                startDate: '2027-01-01',
                endDate: null,
                isActive: false,
                notes: null,
            }),
        );
        expect(onClose).toHaveBeenCalled();
    });

    it('permite limpar profissional e departamento selecionados', () => {
        render(<RecurringExpenseFormModal open recurring={null} onClose={vi.fn()} />);

        const professionalCombo = screen.getByRole('combobox', {
            name: /Profissional relacionado/,
        });
        fireEvent.focus(professionalCombo);
        fireEvent.change(professionalCombo, { target: { value: 'joão' } });
        fireEvent.click(screen.getByRole('option', { name: /Dr\. João Silva/ }));

        fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção de Dr. João Silva' }));
        expect(
            screen.getByRole('combobox', { name: /Profissional relacionado/ }),
        ).toBeInTheDocument();
    });
});
