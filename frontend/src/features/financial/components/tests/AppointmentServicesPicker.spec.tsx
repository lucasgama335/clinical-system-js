import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentServicesPicker } from '../AppointmentServicesPicker';

const mocks = vi.hoisted(() => ({
    canSeeAllCatalogServices: true,
}));

vi.mock('../../hooks/useClinicalServiceSelectionOptions', () => ({
    useClinicalServiceSelectionOptions: () => ({
        services: [
            {
                id: 'svc-1',
                name: 'Limpeza',
                category: 'procedure',
                serviceType: 'odontologia',
                departmentId: 'dept-1',
                departmentName: 'Odontologia',
                departments: [{ id: 'dept-1', name: 'Odontologia' }],
                professionals: [{ id: 'prof-1', name: 'Dra. Ana' }],
                cashPriceCents: 15000,
                installmentPriceCents: 16000,
                defaultMaterialCostCents: 0,
                isActive: true,
                notes: null,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
            },
        ],
        isLoading: false,
        canSeeAllCatalogServices: mocks.canSeeAllCatalogServices,
    }),
}));

describe('[INTEGRATION TEST]: seletor de serviços do atendimento', () => {
    beforeEach(() => {
        mocks.canSeeAllCatalogServices = true;
    });

    it('exibe tipo e vínculos do serviço quando o usuário pode ver todo o catálogo', () => {
        const onChange = vi.fn();
        render(<AppointmentServicesPicker services={[]} onChange={onChange} />);

        const input = screen.getByRole('combobox', { name: 'Adicionar do catálogo' });
        fireEvent.change(input, { target: { value: 'Limpeza' } });

        expect(screen.getByText('Procedimento · Odontologia')).toBeInTheDocument();
        expect(
            screen.getByText('Profissional: Dra. Ana · Departamento: Odontologia'),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('option', { name: /Limpeza/ }));
        expect(onChange).toHaveBeenCalledWith([
            expect.objectContaining({
                serviceId: 'svc-1',
                serviceName: 'Limpeza',
            }),
        ]);
    });

    it('não exibe vínculos quando o usuário não possui services:show-all', () => {
        mocks.canSeeAllCatalogServices = false;
        render(<AppointmentServicesPicker services={[]} onChange={vi.fn()} />);

        const input = screen.getByRole('combobox', { name: 'Adicionar do catálogo' });
        fireEvent.change(input, { target: { value: 'Limpeza' } });

        expect(screen.getByText('Procedimento · Odontologia')).toBeInTheDocument();
        expect(
            screen.queryByText('Profissional: Dra. Ana · Departamento: Odontologia'),
        ).not.toBeInTheDocument();
    });
});
