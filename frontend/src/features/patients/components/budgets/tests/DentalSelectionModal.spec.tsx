import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DentalSelectionModal } from '../DentalSelectionModal';

function renderModal(onConfirm = vi.fn()) {
    render(
        <DentalSelectionModal
            open
            onClose={vi.fn()}
            serviceName="Restauração"
            value={{ regions: [], singleValueForRegions: true, totalPriceCents: 0 }}
            onConfirm={onConfirm}
        />,
    );
    return { onConfirm };
}

describe('[UNIT TEST]: Seletor odontológico do orçamento', () => {
    it('seleciona dentes, regiões e valor único e confirma', () => {
        const { onConfirm } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: /Dente 11/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Face' }));
        fireEvent.click(screen.getByRole('button', { name: 'Maxila' }));

        expect(screen.getByRole('button', { name: 'Remover Face' })).toBeInTheDocument();
        expect(screen.getByText('Selecionados: 11, Face, Maxila')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/Valor do serviço/), { target: { value: '25000' } });
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar seleção' }));

        expect(onConfirm).toHaveBeenCalledWith({
            regions: [
                { kind: 'tooth', code: '11', priceCents: null },
                { kind: 'region', code: 'face', priceCents: null },
                { kind: 'region', code: 'maxilla', priceCents: null },
            ],
            singleValueForRegions: true,
            totalPriceCents: 25000,
        });
    });

    it('desativa valor único, soma valores por região e alterna para dentes decíduos', () => {
        const { onConfirm } = renderModal();

        fireEvent.click(screen.getByRole('tab', { name: 'Decíduos' }));
        fireEvent.click(screen.getByRole('button', { name: /Dente 55/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Arcadas' }));
        fireEvent.click(screen.getByRole('switch', { name: 'Valor único para todas as regiões' }));

        fireEvent.change(screen.getByLabelText('Dente 55'), { target: { value: '3000' } });
        fireEvent.change(screen.getByLabelText('Arcadas'), { target: { value: '7000' } });
        expect(screen.getByText(/Total: R\$\s*100,00/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Confirmar seleção' }));
        expect(onConfirm).toHaveBeenCalledWith({
            regions: [
                { kind: 'tooth', code: '55', priceCents: 3000 },
                { kind: 'region', code: 'arches', priceCents: 7000 },
            ],
            singleValueForRegions: false,
            totalPriceCents: 10000,
        });
    });

    it('exige ao menos um dente ou região antes de confirmar', () => {
        const { onConfirm } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar seleção' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Selecione pelo menos um dente ou região');
        expect(onConfirm).not.toHaveBeenCalled();
    });
});
