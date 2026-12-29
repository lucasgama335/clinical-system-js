import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UnapprovedBudgetsCard } from '../UnapprovedBudgetsCard';

const mocks = vi.hoisted(() => ({
    useDentalFollowupUnapprovedBudgets: vi.fn(),
    useSendBudgetToDentalFollowup: vi.fn(),
    sendBudget: vi.fn(),
    addToast: vi.fn(),
}));

vi.mock('@/shared/stores/appStore', () => ({
    useAppStore: (selector: (state: { addToast: typeof mocks.addToast }) => unknown) =>
        selector({ addToast: mocks.addToast }),
}));

vi.mock('../../api/dentalFollowupsApi', () => ({
    useDentalFollowupUnapprovedBudgets: mocks.useDentalFollowupUnapprovedBudgets,
    useSendBudgetToDentalFollowup: mocks.useSendBudgetToDentalFollowup,
}));

const budget = {
    id: 'budget-1',
    patientId: 'patient-1',
    patientName: 'Maria Oliveira',
    number: 7,
    description: 'Reabilitação oral',
    issueDate: '2026-12-29',
    dueDate: null,
    responsibleProfessionalName: 'Dr. João Silva',
    totalCents: 150000,
    discountCents: 10000,
    itemsCount: 2,
    dentalItemsCount: 1,
    dentalItems: [
        {
            id: 'item-1',
            serviceId: 'service-1',
            serviceName: 'Restauração',
            professionalName: 'Dr. João Silva',
            toothCodes: ['11'],
            regions: ['Face'],
        },
    ],
    capabilities: { canView: true, canManage: true },
    canApprove: true,
};

function queryResult(overrides: Record<string, unknown> = {}) {
    return {
        data: {
            budgets: [budget],
            meta: { page: 1, limit: 5, total: 12, totalPages: 3 },
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    };
}

function renderCard(overrides: Partial<Parameters<typeof UnapprovedBudgetsCard>[0]> = {}) {
    return render(
        <UnapprovedBudgetsCard
            patient={undefined}
            treatment={undefined}
            pausedByUnsupportedFilters={false}
            canManageFollowups
            page={1}
            onPageChange={vi.fn()}
            {...overrides}
        />,
    );
}

describe('[UNIT TEST]: Card de orçamentos ainda não aprovados', () => {
    beforeEach(() => {
        mocks.useDentalFollowupUnapprovedBudgets.mockReturnValue(queryResult());
        mocks.sendBudget.mockResolvedValue({
            budget: { ...budget, status: 'approved' },
            createdCount: 1,
            existingCount: 0,
            approvedNow: true,
        });
        mocks.useSendBudgetToDentalFollowup.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.sendBudget,
        });
    });

    it('inicia colapsado com total no título e expande para listar', () => {
        renderCard();

        expect(
            screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (12)' }),
        ).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('Reabilitação oral')).not.toBeInTheDocument();
        expect(mocks.useDentalFollowupUnapprovedBudgets).toHaveBeenCalledWith(
            { page: 1, limit: 5, patient: undefined, treatment: undefined },
            true,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (12)' }));

        expect(screen.getByText('Reabilitação oral')).toBeInTheDocument();
        expect(screen.getByText('Maria Oliveira')).toBeInTheDocument();
        expect(screen.getByText('Restauração')).toBeInTheDocument();
        expect(screen.getByText('Dentes: 11 • Regiões: Face')).toBeInTheDocument();
        expect(screen.getByText('R$ 1.500,00')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Adicionar ao FollowUp Odontológico' }),
        ).toBeInTheDocument();
    });

    it('confirma e envia o orçamento ao FollowUp', async () => {
        renderCard();
        fireEvent.click(screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (12)' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Adicionar ao FollowUp Odontológico' }),
        );

        expect(screen.getByText('Adicionar orçamento ao FollowUp Odontológico?')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Aprovar e adicionar' }));

        await waitFor(() => {
            expect(mocks.sendBudget).toHaveBeenCalledWith({
                patientId: 'patient-1',
                budgetId: 'budget-1',
            });
        });
        await waitFor(() => {
            expect(mocks.addToast).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Orçamento aprovado e enviado ao FollowUp' }),
            );
        });
    });

    it('pausa a lista quando filtros de laboratório ou prazo estão ativos', () => {
        const onPageChange = vi.fn();
        renderCard({ pausedByUnsupportedFilters: true, page: 2, onPageChange });

        const header = screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (—)' });
        expect(mocks.useDentalFollowupUnapprovedBudgets).toHaveBeenCalledWith(
            expect.anything(),
            false,
        );
        fireEvent.click(header);
        expect(
            screen.getByText(/não se aplica aos filtros de Laboratório ou Prazo/),
        ).toBeInTheDocument();
    });

    it('pagina e desabilita ação sem permissão de aprovação', () => {
        const onPageChange = vi.fn();
        mocks.useDentalFollowupUnapprovedBudgets.mockReturnValue(
            queryResult({
                data: {
                    budgets: [{ ...budget, canApprove: false }],
                    meta: { page: 1, limit: 5, total: 12, totalPages: 3 },
                },
            }),
        );
        renderCard({ onPageChange });
        fireEvent.click(screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (12)' }));

        expect(
            screen.getByRole('button', { name: 'Adicionar ao FollowUp Odontológico' }),
        ).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
        expect(onPageChange).toHaveBeenCalledWith(2);
    });

    it('oculta ação para quem não gerencia o FollowUp e mostra estado vazio', () => {
        mocks.useDentalFollowupUnapprovedBudgets.mockReturnValue(
            queryResult({
                data: { budgets: [], meta: { page: 1, limit: 5, total: 0, totalPages: 1 } },
            }),
        );
        renderCard({ canManageFollowups: false });
        fireEvent.click(screen.getByRole('button', { name: 'Orçamentos Ainda Não Aprovados (0)' }));

        expect(screen.getByText('Nenhum orçamento em aberto com odontologia')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Adicionar ao FollowUp Odontológico' }),
        ).not.toBeInTheDocument();
    });
});
