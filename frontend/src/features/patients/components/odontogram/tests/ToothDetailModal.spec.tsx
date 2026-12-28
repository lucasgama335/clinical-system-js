import type { OdontogramToothData } from '@/features/patients/types';
import { createDefaultToothData } from '@/features/patients/utils/odontogram';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToothDetailModal } from '../ToothDetailModal';

function cleanTooth(): OdontogramToothData {
    return createDefaultToothData();
}

function changedTooth(): OdontogramToothData {
    const base = createDefaultToothData();
    return {
        ...base,
        surfaces: { ...base.surfaces, occlusal: 'caries' },
        notes: 'Sensibilidade térmica.',
    };
}

function renderModal(overrides: Partial<Parameters<typeof ToothDetailModal>[0]> = {}) {
    const props: Parameters<typeof ToothDetailModal>[0] = {
        open: true,
        code: '11',
        data: cleanTooth(),
        canEdit: true,
        initialSurface: null,
        onChangeStatus: vi.fn(),
        onChangeSurface: vi.fn(),
        onChangeNotes: vi.fn(),
        onResetTooth: vi.fn(),
        onClose: vi.fn(),
        ...overrides,
    };
    return { ...render(<ToothDetailModal {...props} />), props };
}

describe('[UNIT TEST]: ToothDetailModal', () => {
    it('não renderiza o diálogo quando está fechado', () => {
        renderModal({ open: false });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('exibe título, descrição, condição geral, cinco faces e observações do dente', () => {
        renderModal();

        expect(screen.getByRole('dialog')).toHaveAttribute(
            'aria-labelledby',
            expect.any(String),
        );
        expect(
            screen.getByRole('heading', {
                name: 'Dente 11 — Incisivo central superior direito',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByText(/As alterações são aplicadas ao rascunho do odontograma/),
        ).toBeInTheDocument();
        expect(screen.getByLabelText('Condição geral do dente')).toHaveValue('present');

        for (const face of ['Oclusal / Incisal', 'Vestibular', 'Lingual / Palatina', 'Mesial', 'Distal']) {
            expect(screen.getByLabelText(face)).toHaveValue('healthy');
        }
        expect(screen.getByLabelText('Observações do dente 11')).toHaveValue('');
    });

    it('propaga alterações de status, face e observações', () => {
        const { props } = renderModal();

        fireEvent.change(screen.getByLabelText('Condição geral do dente'), {
            target: { value: 'crown' },
        });
        expect(props.onChangeStatus).toHaveBeenCalledWith('crown');

        fireEvent.change(screen.getByLabelText('Oclusal / Incisal'), {
            target: { value: 'restoration' },
        });
        expect(props.onChangeSurface).toHaveBeenCalledWith('occlusal', 'restoration');

        fireEvent.change(screen.getByLabelText('Observações do dente 11'), {
            target: { value: 'Acompanhar sensibilidade.' },
        });
        expect(props.onChangeNotes).toHaveBeenCalledWith('Acompanhar sensibilidade.');
    });

    it('fecha ao clicar em Concluir', () => {
        const { props } = renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
        expect(props.onClose).toHaveBeenCalledOnce();
    });

    it('mantém Limpar dente desabilitado quando o dente já está limpo', () => {
        const { props } = renderModal();

        const resetButton = screen.getByRole('button', { name: 'Limpar dente' });
        expect(resetButton).toBeDisabled();
        fireEvent.click(resetButton);
        expect(props.onResetTooth).not.toHaveBeenCalled();
    });

    it('permite limpar dente quando há alterações registradas', () => {
        const { props } = renderModal({ data: changedTooth() });

        const resetButton = screen.getByRole('button', { name: 'Limpar dente' });
        expect(resetButton).toBeEnabled();
        fireEvent.click(resetButton);
        expect(props.onResetTooth).toHaveBeenCalledOnce();
    });

    it('destaca visualmente a face de origem informada', () => {
        renderModal({ initialSurface: 'vestibular' });

        const vestibularBox = screen.getByLabelText('Vestibular').parentElement;
        const occlusalBox = screen.getByLabelText('Oclusal / Incisal').parentElement;

        expect(vestibularBox?.className).toContain('ring-brand-500/20');
        expect(occlusalBox?.className).not.toContain('ring-brand-500/20');
    });

    it('em modo somente leitura desabilita os campos, oculta Limpar dente e mostra Fechar', () => {
        const { props } = renderModal({ canEdit: false, data: changedTooth() });

        expect(screen.getByLabelText('Condição geral do dente')).toBeDisabled();
        expect(screen.getByLabelText('Oclusal / Incisal')).toBeDisabled();
        expect(screen.getByLabelText('Observações do dente 11')).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Limpar dente' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(props.onClose).toHaveBeenCalledOnce();
    });
});
