import type { SavedPrescriptionMedication } from '@/features/patients/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedMedicationsPickerModal } from '../SavedMedicationsPickerModal';

const mocks = vi.hoisted(() => ({
    usePrescriptionMedications: vi.fn(),
    useDeletePrescriptionMedication: vi.fn(),
    addToast: vi.fn(),
}));

vi.mock('@/shared/stores/appStore', () => ({
    useAppStore: (selector: (state: { addToast: typeof mocks.addToast }) => unknown) =>
        selector({ addToast: mocks.addToast }),
}));

vi.mock('@/features/patients/api/prescriptionMedicationsApi', () => ({
    usePrescriptionMedications: mocks.usePrescriptionMedications,
    useDeletePrescriptionMedication: mocks.useDeletePrescriptionMedication,
}));

const dipirona: SavedPrescriptionMedication = {
    id: 'med-1',
    medication: 'Dipirona sódica',
    dosage: '500 mg',
    route: 'Via oral',
    frequency: '1 comprimido de 6/6h',
    duration: '5 dias',
    quantity: '1 caixa (20 comprimidos)',
    instructions: 'Tomar após as refeições',
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
};

const amoxicilina: SavedPrescriptionMedication = {
    id: 'med-2',
    medication: 'Amoxicilina',
    dosage: '500 mg',
    route: 'Via oral',
    frequency: '1 cápsula de 8/8h',
    duration: '7 dias',
    quantity: null,
    instructions: null,
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
};

function listResult(
    medications: SavedPrescriptionMedication[],
    overrides: Partial<ReturnType<typeof mocks.usePrescriptionMedications>> = {},
) {
    return {
        data: {
            medications,
            meta: { page: 1, limit: 10, total: medications.length, totalPages: 1 },
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    };
}

describe('[UNIT TEST]: Modal de medicamentos salvos do receituário', () => {
    let deleteMutate: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        deleteMutate = vi.fn().mockResolvedValue('med-1');
        mocks.usePrescriptionMedications.mockReturnValue(listResult([dipirona, amoxicilina]));
        mocks.useDeletePrescriptionMedication.mockReturnValue({
            isPending: false,
            mutateAsync: deleteMutate,
        });
    });

    it('lista, busca e adiciona múltiplos medicamentos selecionados', async () => {
        const onAdd = vi.fn();
        const onClose = vi.fn();
        render(
            <SavedMedicationsPickerModal
                open
                onClose={onClose}
                onAdd={onAdd}
                maxSelectable={5}
            />,
        );

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('Dipirona sódica')).toBeInTheDocument();
        expect(screen.getByText('Amoxicilina')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Adicionar selecionados/ })).toBeDisabled();

        fireEvent.change(screen.getByLabelText('Buscar medicamentos salvos'), {
            target: { value: 'amox' },
        });
        await waitFor(() => {
            expect(mocks.usePrescriptionMedications).toHaveBeenLastCalledWith(
                { page: 1, limit: 10, search: 'amox' },
                true,
            );
        });

        fireEvent.click(screen.getByRole('checkbox', { name: /Dipirona sódica/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Amoxicilina/ }));
        const addButton = screen.getByRole('button', { name: 'Adicionar selecionados (2)' });
        expect(addButton).toBeEnabled();

        fireEvent.click(addButton);
        expect(onAdd).toHaveBeenCalledWith([dipirona, amoxicilina]);
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('respeita o limite de medicamentos que ainda cabem na receita', () => {
        const onAdd = vi.fn();
        render(
            <SavedMedicationsPickerModal open onClose={vi.fn()} onAdd={onAdd} maxSelectable={1} />,
        );

        const amoxicilinaCheckbox = screen.getByRole('checkbox', { name: /Amoxicilina/ });
        expect(amoxicilinaCheckbox).toBeEnabled();

        fireEvent.click(screen.getByRole('checkbox', { name: /Dipirona sódica/ }));
        expect(amoxicilinaCheckbox).toBeDisabled();
        expect(
            screen.getByText(/Você selecionou o limite de 1 medicamento que ainda cabem/),
        ).toBeInTheDocument();

        fireEvent.click(amoxicilinaCheckbox);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar selecionados (1)' }));
        expect(onAdd).toHaveBeenCalledWith([dipirona]);
    });

    it('confirma a remoção definitiva de um medicamento salvo', async () => {
        render(
            <SavedMedicationsPickerModal
                open
                onClose={vi.fn()}
                onAdd={vi.fn()}
                maxSelectable={5}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Remover Dipirona sódica dos medicamentos salvos',
            }),
        );
        expect(screen.getByText('Remover medicamento salvo?')).toBeInTheDocument();
        expect(
            screen.getByText(/deixará de aparecer em futuras prescrições/),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Remover' }));

        await waitFor(() => {
            expect(deleteMutate).toHaveBeenCalledWith('med-1');
        });
        await waitFor(() => {
            expect(mocks.addToast).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Medicamento removido' }),
            );
        });
    });

    it('mostra estado vazio e estado de erro com tentar novamente', () => {
        mocks.usePrescriptionMedications.mockReturnValue(listResult([]));
        const { rerender } = render(
            <SavedMedicationsPickerModal
                open
                onClose={vi.fn()}
                onAdd={vi.fn()}
                maxSelectable={5}
            />,
        );
        expect(screen.getByText('Nenhum medicamento salvo ainda')).toBeInTheDocument();

        const refetch = vi.fn();
        mocks.usePrescriptionMedications.mockReturnValue(
            listResult([], {
                isError: true,
                error: new Error('Falha ao carregar'),
                refetch,
            }),
        );
        rerender(
            <SavedMedicationsPickerModal
                open
                onClose={vi.fn()}
                onAdd={vi.fn()}
                maxSelectable={5}
            />,
        );
        expect(screen.getByText('Não foi possível carregar os medicamentos salvos')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        expect(refetch).toHaveBeenCalledOnce();
    });
});
