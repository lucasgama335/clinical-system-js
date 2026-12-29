import type { ApiPatientDocument } from '@/features/patients/types';
import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientDocumentsTab } from '../PatientDocumentsTab';

const mocks = vi.hoisted(() => ({
    fetchForPrint: vi.fn(),
    printDocument: vi.fn(),
}));

const patient = {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    rg: '12.345.678-9',
    birthDate: '1990-05-10',
    biologicalSex: 'female',
    isIncapable: false,
    phone: '11988887777',
    email: 'maria@example.com',
    coverageType: 'particular',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
};

const prescription: ApiPatientDocument = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: patient.id,
    type: 'prescription',
    title: 'Receituário Simples (1 item)',
    issuedAt: '2026-12-29T12:00:00.000Z',
    professional: { id: 'doctor-1', name: 'Dra. Ana Cardoso', council: 'CRM-SP 12345' },
    department: null,
    payload: {
        prescriptionKind: 'simple',
        items: [
            {
                medication: 'Dipirona sódica',
                dosage: '500 mg',
                route: 'Via oral',
                frequency: '1 cp de 6/6h',
                duration: '5 dias',
                quantity: '1 caixa',
                instructions: null,
            },
        ],
        generalInstructions: null,
    },
    updatedBy: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    updatedAt: '2026-12-29T12:00:00.000Z',
    signature: null,
};

vi.mock('@/features/patients/pages/patientRecordContext', () => ({
    usePatientRecordContext: () => ({
        patient,
        canUpdateClinical: true,
        canViewClinical: true,
    }),
}));

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: () => ({ data: { id: 'doctor-1' } }),
    useMyDepartments: () => ({ data: [] }),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: () => ({ can: () => false }),
}));

vi.mock('@/features/patients/api/patientDocumentsApi', () => ({
    usePatientDocuments: () => ({
        data: {
            documents: [prescription],
            meta: {
                total: 1,
                countsByType: {
                    medical_certificate: 0,
                    prescription: 1,
                    attendance_declaration: 0,
                    companion_declaration: 0,
                },
            },
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
    }),
    useDeletePatientDocument: () => ({ isPending: false, mutateAsync: vi.fn() }),
    fetchPatientDocumentForPrint: mocks.fetchForPrint,
}));

vi.mock('@/features/patients/utils/printPatientDocument', () => ({
    printPatientDocument: mocks.printDocument,
}));

function renderTab() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter
                initialEntries={[buildRoute('patientRecordDocuments', { patientId: patient.id, documentSlug: 'receitas' })]}
            >
                <Routes>
                    <Route path={APP_ROUTES.patientRecordDocuments} element={<PatientDocumentsTab />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('[UNIT TEST]: Aba de documentos - opção de papel do receituário', () => {
    beforeEach(() => {
        mocks.fetchForPrint.mockReset().mockResolvedValue(prescription);
        mocks.printDocument.mockReset().mockResolvedValue(undefined);
    });

    it('abre a escolha de formato ao imprimir receita e imprime em A5', async () => {
        renderTab();

        fireEvent.click(screen.getByRole('button', { name: 'Imprimir PDF' }));
        expect(screen.getByText('Imprimir receituário')).toBeInTheDocument();
        expect(mocks.fetchForPrint).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /A5 — Folha de receituário/ }));

        await waitFor(() => {
            expect(mocks.fetchForPrint).toHaveBeenCalledWith(patient.id, prescription.id);
        });
        await waitFor(() => {
            expect(mocks.printDocument).toHaveBeenCalledWith(patient, prescription, {
                format: 'a5',
            });
        });
    });

    it('permite imprimir em A4 pelo mesmo seletor', async () => {
        renderTab();

        fireEvent.click(screen.getByRole('button', { name: 'Imprimir PDF' }));
        fireEvent.click(screen.getByRole('button', { name: /A4 — Folha comum/ }));

        await waitFor(() => {
            expect(mocks.printDocument).toHaveBeenCalledWith(patient, prescription, {
                format: 'a4',
            });
        });
    });
});
