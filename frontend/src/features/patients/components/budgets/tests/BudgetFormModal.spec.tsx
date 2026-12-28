import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BudgetFormModal } from '../BudgetFormModal';

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: () => ({
        data: {
            id: 'u1',
            firstName: 'Ana',
            lastName: 'Cardoso',
            phone: '11999990000',
            professionalCouncilType: 'CRO',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '1234',
            email: 'ana@example.com',
        },
    }),
}));

vi.mock('@/features/financial/api/financialApi', () => ({
    useClinicalServicesList: () => ({
        data: {
            services: [
                {
                    id: 'service-1',
                    name: 'Limpeza',
                    category: 'procedure',
                    serviceType: null,
                    cashPriceCents: 15000,
                    installmentPriceCents: 16000,
                    isActive: true,
                },
                {
                    id: 'service-dental',
                    name: 'Restauração',
                    category: 'procedure',
                    serviceType: 'odontologia',
                    cashPriceCents: 20000,
                    installmentPriceCents: 22000,
                    isActive: true,
                },
            ],
        },
        isLoading: false,
    }),
    useFinancialLinkableProfessionals: () => ({
        data: [
            { id: 'u1', name: 'Ana Cardoso', departments: [] },
            { id: 'u2', name: 'Bruno Lima', departments: [] },
        ],
        isLoading: false,
    }),
}));

vi.mock('@/features/patients/api/budgetsApi', () => ({
    useCreatePatientBudget: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUpdatePatientBudget: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

function renderModal() {
    return render(
        <BudgetFormModal
            open
            onClose={vi.fn()}
            patientId="11111111-1111-4111-8111-111111111111"
            patientName="Maria Oliveira"
            editingBudget={null}
        />,
    );
}

describe('[UNIT TEST]: Modal de cadastro de orçamento em abas', () => {
    it('navega pelas etapas e exibe resumo financeiro na última aba', () => {
        renderModal();

        expect(screen.getByRole('tab', { name: /Dados gerais/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(screen.getByLabelText(/Descrição do orçamento/)).toBeInTheDocument();
        expect(screen.getByText(/Etapa 1 de 3/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Próxima etapa/ }));
        expect(screen.getByRole('tab', { name: /Serviços e valores/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(screen.getByLabelText(/Adicionar serviço do catálogo/)).toBeInTheDocument();
        expect(screen.getByText(/Etapa 2 de 3/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Próxima etapa/ }));
        expect(screen.getByRole('tab', { name: /Resumo e desconto/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(screen.getByText('Resumo financeiro')).toBeInTheDocument();
        expect(screen.getByLabelText(/Desconto \(R\$\)/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Criar orçamento/ })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Voltar/ }));
        expect(screen.getByRole('tab', { name: /Serviços e valores/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
    });

    it('preenche o valor único do serviço odontológico com o preço cadastrado e alterna à vista/a prazo', () => {
        renderModal();
        fireEvent.click(screen.getByRole('button', { name: /Próxima etapa/ }));

        const search = screen.getByRole('combobox', { name: /Adicionar serviço do catálogo/ });
        fireEvent.change(search, { target: { value: 'Restaura' } });
        fireEvent.click(screen.getByRole('option', { name: /Restauração/ }));

        const priceInput = screen.getByLabelText(/Valor único do serviço/);
        expect((priceInput as HTMLInputElement).value).toMatch(/200,00/);

        const cashButton = screen.getByRole('button', { name: /À vista/ });
        const installmentButton = screen.getByRole('button', { name: /A prazo/ });
        expect(cashButton).toHaveAttribute('aria-pressed', 'true');
        expect(installmentButton).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(installmentButton);
        expect((screen.getByLabelText(/Valor único do serviço/) as HTMLInputElement).value).toMatch(
            /220,00/,
        );
        expect(installmentButton).toHaveAttribute('aria-pressed', 'true');
    });

    it('usa autocomplete assíncrono para profissional responsável', () => {
        renderModal();

        const clearButton = screen.getByRole('button', { name: /Limpar seleção de Ana Cardoso/ });
        fireEvent.click(clearButton);

        const input = screen.getByRole('combobox', { name: /Profissional responsável/ });
        fireEvent.change(input, { target: { value: 'Bru' } });
        fireEvent.click(screen.getByRole('option', { name: /Bruno Lima/ }));

        expect(screen.getByText('Bruno Lima')).toBeInTheDocument();
    });

    it('ao tentar salvar com pendências, retorna para a primeira aba com erro', () => {
        renderModal();

        fireEvent.click(screen.getByRole('button', { name: /Próxima etapa/ }));
        fireEvent.click(screen.getByRole('button', { name: /Próxima etapa/ }));
        fireEvent.click(screen.getByRole('button', { name: /Criar orçamento/ }));

        expect(screen.getByRole('tab', { name: /Dados gerais/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(screen.getByText('Informe uma descrição para o orçamento.')).toBeInTheDocument();
    });
});
