import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BirthdaysCard } from '../BirthdaysCard';

const mocks = vi.hoisted(() => ({
    useDashboardBirthdays: vi.fn(),
}));

vi.mock('../../api/dashboardQueries', () => ({
    useDashboardBirthdays: mocks.useDashboardBirthdays,
}));

function queryResult(overrides: Record<string, unknown> = {}) {
    return {
        data: undefined,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
        ...overrides,
    };
}

function renderCard() {
    return render(
        <MemoryRouter>
            <BirthdaysCard />
        </MemoryRouter>,
    );
}

describe('[UNIT TEST]: BirthdaysCard', () => {
    beforeEach(() => {
        mocks.useDashboardBirthdays.mockReset();
    });

    it('não aplica glow enquanto está carregando', () => {
        mocks.useDashboardBirthdays.mockReturnValue(queryResult({ isLoading: true }));
        renderCard();

        const card = screen.getByRole('region', { name: 'Aniversariantes do dia' });
        expect(card).toHaveAttribute('data-has-birthdays', 'false');
        expect(card.className).not.toContain('birthday-card-glow');
        expect(screen.getByText('Carregando aniversariantes...')).toBeInTheDocument();
    });

    it('não aplica glow e inicia recolhido quando não há aniversariantes hoje', () => {
        mocks.useDashboardBirthdays.mockReturnValue(
            queryResult({
                data: { date: '2026-12-28', professionals: [], patients: [] },
            }),
        );
        renderCard();

        const card = screen.getByRole('region', { name: 'Aniversariantes do dia' });
        expect(card).toHaveAttribute('data-has-birthdays', 'false');
        expect(card.className).not.toContain('birthday-card-glow');
        expect(screen.getByText('Expandir')).toBeInTheDocument();
        expect(screen.queryByText('Nenhum aniversariante hoje')).not.toBeInTheDocument();
    });

    it('aplica glow e exibe aniversariantes quando há profissionais ou pacientes aniversariantes', () => {
        mocks.useDashboardBirthdays.mockReturnValue(
            queryResult({
                data: {
                    date: '2026-12-28',
                    professionals: [
                        {
                            id: 'prof-1',
                            name: 'Dra. Ana Souza',
                            avatarUrl: null,
                            turnsAge: 35,
                        },
                    ],
                    patients: [
                        {
                            id: 'patient-1',
                            name: 'Carlos Lima',
                            avatarUrl: null,
                            turnsAge: 0,
                        },
                    ],
                },
            }),
        );
        renderCard();

        const card = screen.getByRole('region', { name: 'Aniversariantes do dia' });
        expect(card).toHaveAttribute('data-has-birthdays', 'true');
        expect(card.className).toContain('birthday-card-glow');
        expect(card.className).toContain('border-pink-200/90');
        expect(screen.getByText(/2 aniversariantes hoje/)).toBeInTheDocument();
        expect(screen.getByText('Dra. Ana Souza')).toBeInTheDocument();
        expect(screen.getByText('Faz 35 anos hoje')).toBeInTheDocument();
        expect(screen.getByText('Carlos Lima')).toBeInTheDocument();
        expect(screen.getByText('Aniversário hoje')).toBeInTheDocument();
    });
});
