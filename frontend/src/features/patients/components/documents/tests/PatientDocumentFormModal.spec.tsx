import type { SavedPrescriptionMedication } from '@/features/patients/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientDocumentFormModal } from '../PatientDocumentFormModal';

const mocks = vi.hoisted(() => ({
    useCurrentUser: vi.fn(),
    useCreatePatientDocument: vi.fn(),
    useUpdatePatientDocument: vi.fn(),
    useCreatePrescriptionMedication: vi.fn(),
    useUpdatePrescriptionMedication: vi.fn(),
    fetchPrescriptionMedications: vi.fn(),
    usePrescriptionMedications: vi.fn(),
    useDeletePrescriptionMedication: vi.fn(),
    addToast: vi.fn(),
    createDocumentMutate: vi.fn(),
    updateDocumentMutate: vi.fn(),
    createMedicationMutate: vi.fn(),
    updateMedicationMutate: vi.fn(),
    deleteMedicationMutate: vi.fn(),
}));

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: mocks.useCurrentUser,
}));

vi.mock('@/features/patients/api/patientDocumentsApi', () => ({
    useCreatePatientDocument: mocks.useCreatePatientDocument,
    useUpdatePatientDocument: mocks.useUpdatePatientDocument,
}));

vi.mock('@/features/patients/api/prescriptionMedicationsApi', () => ({
    useCreatePrescriptionMedication: mocks.useCreatePrescriptionMedication,
    useUpdatePrescriptionMedication: mocks.useUpdatePrescriptionMedication,
    fetchPrescriptionMedications: mocks.fetchPrescriptionMedications,
    usePrescriptionMedications: mocks.usePrescriptionMedications,
    useDeletePrescriptionMedication: mocks.useDeletePrescriptionMedication,
}));

vi.mock('@/shared/stores/appStore', () => ({
    useAppStore: (selector: (state: { addToast: typeof mocks.addToast }) => unknown) =>
        selector({ addToast: mocks.addToast }),
}));

const savedMedication: SavedPrescriptionMedication = {
    id: 'med-1',
    medication: 'Dipirona sódica',
    dosage: '500 mg',
    route: 'Via oral',
    frequency: '1 comprimido de 6/6h',
    duration: '5 dias',
    quantity: '1 caixa',
    instructions: 'Após as refeições',
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
};

function renderModal() {
    return render(
        <MemoryRouter>
            <PatientDocumentFormModal
                open
                patientId="patient-1"
                patientName="Maria Oliveira"
                documentType="prescription"
                editingDocument={null}
                departments={[]}
                onClose={vi.fn()}
            />
        </MemoryRouter>,
    );
}

function fillPrescriptionItem() {
    fireEvent.change(screen.getByLabelText(/^Medicamento/), {
        target: { value: 'Dipirona sódica' },
    });
    fireEvent.change(screen.getByLabelText(/^Dosagem/), { target: { value: '500 mg' } });
    fireEvent.change(screen.getByLabelText(/^Via/), { target: { value: 'Via oral' } });
    fireEvent.change(screen.getByLabelText(/^Posologia/), {
        target: { value: '1 comprimido de 6/6h' },
    });
    fireEvent.change(screen.getByLabelText(/^Duração/), { target: { value: '5 dias' } });
    fireEvent.change(screen.getByLabelText(/^Quantidade/), { target: { value: '1 caixa' } });
    fireEvent.change(screen.getByLabelText(/^Orientações do item/), {
        target: { value: 'Após as refeições' },
    });
}

describe('[UNIT TEST]: Formulário de receituário - medicamentos salvos', () => {
    beforeEach(() => {
        mocks.useCurrentUser.mockReturnValue({
            data: {
                id: 'doctor-1',
                firstName: 'Ana',
                lastName: 'Cardoso',
                professionalCouncilType: 'CRM',
                professionalCouncilState: 'SP',
                professionalCouncilNumber: '12345',
            },
        });
        mocks.useCreatePatientDocument.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.createDocumentMutate,
        });
        mocks.useUpdatePatientDocument.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.updateDocumentMutate,
        });
        mocks.useCreatePrescriptionMedication.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.createMedicationMutate,
        });
        mocks.useUpdatePrescriptionMedication.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.updateMedicationMutate,
        });
        mocks.useDeletePrescriptionMedication.mockReturnValue({
            isPending: false,
            mutateAsync: mocks.deleteMedicationMutate,
        });
        mocks.usePrescriptionMedications.mockReturnValue({
            data: {
                medications: [],
                meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
            },
            isLoading: false,
            isFetching: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        mocks.fetchPrescriptionMedications.mockResolvedValue({
            medications: [],
            meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
        mocks.createMedicationMutate.mockImplementation(async (payload: Record<string, unknown>) => ({
            ...savedMedication,
            ...payload,
            id: 'med-new',
        }));
        mocks.updateMedicationMutate.mockImplementation(
            async ({ medicationId, payload }: { medicationId: string; payload: Record<string, unknown> }) => ({
                ...savedMedication,
                ...payload,
                id: medicationId,
            }),
        );
    });

    it('salva o medicamento preenchido no item sem emitir a receita', async () => {
        renderModal();
        fillPrescriptionItem();

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Salvar medicamento 1 nos medicamentos salvos',
            }),
        );

        await waitFor(() => {
            expect(mocks.createMedicationMutate).toHaveBeenCalledWith({
                medication: 'Dipirona sódica',
                dosage: '500 mg',
                route: 'Via oral',
                frequency: '1 comprimido de 6/6h',
                duration: '5 dias',
                quantity: '1 caixa',
                instructions: 'Após as refeições',
            });
        });
        expect(mocks.createDocumentMutate).not.toHaveBeenCalled();
        expect(mocks.addToast).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Medicamento salvo' }),
        );
    });

    it('impede salvar item incompleto e exibe os erros de validação', async () => {
        renderModal();

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Salvar medicamento 1 nos medicamentos salvos',
            }),
        );

        expect(await screen.findByText('Informe o nome do medicamento.')).toBeInTheDocument();
        expect(screen.getByText('Informe a dosagem.')).toBeInTheDocument();
        expect(screen.getByText('Informe a posologia.')).toBeInTheDocument();
        expect(screen.getByText('Informe a duração.')).toBeInTheDocument();
        expect(mocks.fetchPrescriptionMedications).not.toHaveBeenCalled();
        expect(mocks.createMedicationMutate).not.toHaveBeenCalled();
    });

    it('pede confirmação e atualiza o medicamento salvo equivalente', async () => {
        mocks.fetchPrescriptionMedications.mockResolvedValue({
            medications: [savedMedication],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
        renderModal();
        fillPrescriptionItem();

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Salvar medicamento 1 nos medicamentos salvos',
            }),
        );

        expect(await screen.findByText('Atualizar medicamento salvo?')).toBeInTheDocument();
        expect(mocks.createMedicationMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));

        await waitFor(() => {
            expect(mocks.updateMedicationMutate).toHaveBeenCalledWith({
                medicationId: 'med-1',
                payload: {
                    medication: 'Dipirona sódica',
                    dosage: '500 mg',
                    route: 'Via oral',
                    frequency: '1 comprimido de 6/6h',
                    duration: '5 dias',
                    quantity: '1 caixa',
                    instructions: 'Após as refeições',
                    expectedUpdatedAt: savedMedication.updatedAt,
                },
            });
        });
    });

    it('adiciona medicamento salvo substituindo o item em branco inicial', async () => {
        mocks.usePrescriptionMedications.mockReturnValue({
            data: {
                medications: [savedMedication],
                meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
            },
            isLoading: false,
            isFetching: false,
            isError: false,
            error: null,
            refetch: vi.fn(),
        });
        renderModal();

        fireEvent.click(screen.getByRole('button', { name: 'Medicamentos salvos' }));
        expect(await screen.findByRole('checkbox', { name: /Dipirona sódica/ })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('checkbox', { name: /Dipirona sódica/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar selecionados (1)' }));

        await waitFor(() => {
            expect(screen.getByLabelText(/^Medicamento/)).toHaveValue('Dipirona sódica');
        });
        expect(screen.getAllByLabelText(/^Medicamento/)).toHaveLength(1);
        expect(screen.getByLabelText(/^Dosagem/)).toHaveValue('500 mg');
        expect(screen.getByLabelText(/^Via/)).toHaveValue('Via oral');
        expect(screen.getByLabelText(/^Posologia/)).toHaveValue('1 comprimido de 6/6h');
        expect(screen.getByLabelText(/^Duração/)).toHaveValue('5 dias');
    });
});
