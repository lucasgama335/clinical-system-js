import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiProfessionalCommission } from '../../types';
import { ProfessionalCommissionsSection } from '../ProfessionalCommissionsSection';

const mocks = vi.hoisted(() => ({
    useProfessionalCommissionsList: vi.fn(),
    useMyPermissions: vi.fn(),
}));

vi.mock('../../api/financialApi', () => ({
    useProfessionalCommissionsList: mocks.useProfessionalCommissionsList,
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: mocks.useMyPermissions,
}));

vi.mock('../ProfessionalCommissionModal', () => ({
    ProfessionalCommissionModal: () => null,
}));

const COMMISSION: ApiProfessionalCommission = {
    professional: {
        id: '22222222-2222-4222-8222-222222222221',
        name: 'Dra. Ana Paula',
        email: 'ana@clinica.com',
        isActive: true,
        professionalCouncilType: 'CRO',
        professionalCouncilState: 'SP',
        professionalCouncilNumber: '12345',
        departments: [{ id: 'd1', name: 'Odontologia' }],
    },
    rule: {
        id: 'default-22222222-2222-4222-8222-222222222221',
        defaultPercentageBps: 7000,
        commissionBase: 'net',
        updatedAt: new Date(0).toISOString(),
    },
    serviceExceptions: [],
};

function mockList(overrides: Record<string, unknown> = {}) {
    mocks.useProfessionalCommissionsList.mockReturnValue({
        data: {
            commissions: [COMMISSION],
            meta: { page: 1, limit: 15, total: 16, totalPages: 2 },
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    });
}

describe('[UNIT TEST]: Regras de repasse por profissional', () => {
    beforeEach(() => {
        mocks.useMyPermissions.mockReturnValue({
            can: () => true,
            canAll: () => true,
            canAny: () => true,
        });
        mockList();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('exibe regra padrão de 70% líquido e envia a próxima página ao paginar', () => {
        render(<ProfessionalCommissionsSection />);

        expect(screen.getByText('Dra. Ana Paula')).toBeInTheDocument();
        expect(screen.getByText('70,00%')).toBeInTheDocument();
        expect(screen.getAllByText('Líquido').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));

        expect(mocks.useProfessionalCommissionsList).toHaveBeenLastCalledWith({
            page: 2,
            limit: 15,
            search: undefined,
        });
    });

    it('reinicia para a primeira página e envia busca com debounce ao digitar', async () => {
        vi.useFakeTimers();
        render(<ProfessionalCommissionsSection />);

        fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
        fireEvent.change(screen.getByPlaceholderText(/Buscar profissional/i), {
            target: { value: 'Ana' },
        });

        expect(mocks.useProfessionalCommissionsList).toHaveBeenLastCalledWith({
            page: 1,
            limit: 15,
            search: undefined,
        });

        await act(async () => {
            vi.advanceTimersByTime(350);
        });

        expect(mocks.useProfessionalCommissionsList).toHaveBeenLastCalledWith({
            page: 1,
            limit: 15,
            search: 'Ana',
        });
    });
});
