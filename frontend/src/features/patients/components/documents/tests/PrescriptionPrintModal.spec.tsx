import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PrescriptionPrintModal } from '../PrescriptionPrintModal';

describe('[UNIT TEST]: Modal de formato de impressão do receituário', () => {
    it('oferece A4 e A5 e retorna o formato escolhido', () => {
        const onSelect = vi.fn();
        render(
            <PrescriptionPrintModal
                open
                documentTitle="Receituário Simples"
                printingFormat={null}
                onClose={vi.fn()}
                onSelect={onSelect}
            />,
        );

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('Imprimir receituário')).toBeInTheDocument();
        expect(screen.getByText('A4 — Folha comum')).toBeInTheDocument();
        expect(screen.getByText('A5 — Folha de receituário')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /A4 — Folha comum/ }));
        expect(onSelect).toHaveBeenLastCalledWith('a4');

        fireEvent.click(screen.getByRole('button', { name: /A5 — Folha de receituário/ }));
        expect(onSelect).toHaveBeenLastCalledWith('a5');
    });

    it('bloqueia as opções e o cancelar durante a impressão', () => {
        const onClose = vi.fn();
        render(
            <PrescriptionPrintModal
                open
                documentTitle="Receituário Simples"
                printingFormat="a5"
                onClose={onClose}
                onSelect={vi.fn()}
            />,
        );

        expect(screen.getByRole('button', { name: /A4 — Folha comum/ })).toBeDisabled();
        const a5Button = screen.getByRole('button', { name: /A5 — Folha de receituário/ });
        expect(a5Button).toBeDisabled();
        expect(a5Button).toHaveAttribute('aria-busy', 'true');
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
        expect(onClose).not.toHaveBeenCalled();
    });
});
