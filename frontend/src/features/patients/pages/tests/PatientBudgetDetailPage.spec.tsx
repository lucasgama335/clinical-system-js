import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientBudgetDetailPage } from '../PatientBudgetDetailPage';

const state = vi.hoisted(() => ({
    budget: null as ApiPatientBudgetDetail | null,
    createOdontogram: vi.fn(),
    sendBudget: vi.fn(),
    canManageDentalFollowups: false,
}));

vi.mock('@/features/patients/pages/patientRecordContext', () => ({
    usePatientRecordContext: () => ({
        patient: {
            id: '11111111-1111-4111-8111-111111111111',
            fullName: 'Maria Oliveira',
            socialName: null,
            cpf: '12345678901',
            birthDate: '1990-05-10',
            phone: '11988887777',
            email: 'maria@example.com',
            coverageType: 'particular',
        },
        canViewClinical: true,
        canUpdateClinical: true,
    }),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: () => ({
        canAny: () => true,
        can: (permission: string) =>
            permission === 'dental-followups:manage' ? state.canManageDentalFollowups : false,
    }),
}));

vi.mock('@/features/dental-followups/api/dentalFollowupsApi', () => ({
    useSendBudgetToDentalFollowup: () => ({
        isPending: false,
        mutateAsync: state.sendBudget,
    }),
}));

vi.mock('@/features/patients/api/budgetsApi', () => ({
    usePatientBudget: () => ({
        data: state.budget,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
    }),
    useSavePatientBudgetContract: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock('@/features/patients/api/patientOdontogramApi', () => ({
    useCreatePatientOdontogram: () => ({
        isPending: false,
        mutateAsync: state.createOdontogram,
    }),
}));

function baseBudget(): ApiPatientBudgetDetail {
    return {
        id: '99999999-9999-4999-8999-999999999999',
        patientId: '11111111-1111-4111-8111-111111111111',
        number: 3,
        description: 'Reabilitação oral',
        issueDate: '2026-12-28',
        dueDate: null,
        notes: 'Paciente com sensibilidade.',
        status: 'approved',
        responsibleProfessional: {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Dr. João Silva',
            councilRegistration: 'CRO-SP 12345',
        },
        subtotalCents: 15000,
        discountCents: 5000,
        totalCents: 10000,
        itemsCount: 1,
        rejectionReason: null,
        rejectedAt: null,
        rejectedBy: null,
        approvedAt: '2026-12-28T12:00:00.000Z',
        approvedBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Dr. João Silva' },
        sourceBudgetId: null,
        createdById: '33333333-3333-4333-8333-333333333333',
        createdByName: 'Carla',
        createdAt: '2026-12-28T12:00:00.000Z',
        updatedAt: '2026-12-28T12:00:00.000Z',
        financialOrder: {
            id: 'order-1',
            status: 'partial',
            grossTotalCents: 10000,
            totalPaidCents: 4000,
        },
        capabilities: { canView: true, canManage: false },
        odontogramId: null,
        hasDentalItems: true,
        dentalFollowupCount: 0,
        items: [
            {
                id: 'item-1',
                sortOrder: 0,
                serviceId: 'service-1',
                serviceName: 'Restauração',
                category: 'procedure',
                serviceType: 'odontologia',
                professionalId: '22222222-2222-4222-8222-222222222222',
                professionalName: 'Dr. João Silva',
                singleValueForRegions: true,
                totalPriceCents: 15000,
                regions: [
                    { kind: 'tooth', code: '11', priceCents: null },
                    { kind: 'region', code: 'face', priceCents: null },
                ],
            },
        ],
        contract: {
            id: 'contract-1',
            budgetId: '99999999-9999-4999-8999-999999999999',
            patientId: '11111111-1111-4111-8111-111111111111',
            title: 'Contrato de adesão',
            content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato' }] }] },
            snapshot: {
                patient: { name: 'Maria', cpf: '', rg: '', birthDate: '1990-05-10', age: 36, email: '', phone: '', address: '' },
                guardian: { name: '', cpf: '', phone: '' },
                professional: { name: 'Dr. João Silva', cpf: '', councilRegistration: 'CRO-SP 12345' },
                clinic: { name: 'Clínica', cnpj: '', phone: '', address: '' },
                budget: {
                    number: 3,
                    description: 'Reabilitação oral',
                    issueDate: '2026-12-28',
                    dueDate: null,
                    subtotalCents: 15000,
                    discountCents: 5000,
                    totalCents: 10000,
                    treatments: [],
                    generatedAt: '2026-12-28T12:00:00.000Z',
                },
            },
            allowPatientSignature: true,
            allowProfessionalSignature: true,
            pdfUploadId: 'upload-1',
            pdfUrl: '/api/uploads/upload-1/content',
            generatedAt: '2026-12-28T12:00:00.000Z',
            createdAt: '2026-12-28T12:00:00.000Z',
            updatedAt: '2026-12-28T12:00:00.000Z',
            signature: {
                id: 'sig-1',
                targetType: 'budget_contract',
                targetId: 'contract-1',
                documentType: 'budget_contract',
                method: 'autentique',
                status: 'signed',
                title: 'Contrato de adesão — Orçamento #3',
                originalFilename: 'contrato.pdf',
                autentiqueSandbox: false,
                whatsappDeliveryMode: 'system',
                signedAt: '2026-12-28T13:00:00.000Z',
                lastError: null,
                createdAt: '2026-12-28T12:30:00.000Z',
                updatedAt: '2026-12-28T13:00:00.000Z',
                files: { originalUrl: null, signedUrl: '/api/uploads/signed/content', certificateUrl: null },
                signers: [
                    {
                        id: 'signer-1',
                        role: 'patient',
                        name: 'Maria Oliveira',
                        phoneLast4: '7777',
                        status: 'signed',
                        signatureUrl: null,
                        waMeUrl: null,
                        sentAt: null,
                        viewedAt: null,
                        signedAt: '2026-12-28T13:00:00.000Z',
                        rejectedAt: null,
                        rejectionReason: null,
                    },
                ],
            },
        },
    };
}

function renderPage() {
    return render(
        <MemoryRouter
            initialEntries={['/app/pacientes/11111111-1111-4111-8111-111111111111/prontuario/orcamentos/99999999-9999-4999-8999-999999999999']}
        >
            <Routes>
                <Route
                    path="/app/pacientes/:patientId/prontuario/orcamentos/:budgetId"
                    element={<PatientBudgetDetailPage />}
                />
                <Route
                    path="/app/pacientes/:patientId/prontuario/ferramentas/odontograma"
                    element={<div>Página do odontograma</div>}
                />
            </Routes>
        </MemoryRouter>,
    );
}

describe('[UNIT TEST]: Página de detalhes do orçamento', () => {
    beforeEach(() => {
        state.budget = baseBudget();
        state.createOdontogram.mockReset();
        state.createOdontogram.mockResolvedValue({ id: 'odontogram-created' });
        state.sendBudget.mockReset();
        state.sendBudget.mockResolvedValue({
            budget: baseBudget(),
            createdCount: 1,
            existingCount: 0,
            approvedNow: false,
        });
        state.canManageDentalFollowups = false;
    });

    it('exibe detalhes completos, pendência financeira, pagamento e contrato assinado', () => {
        renderPage();

        expect(screen.getByRole('heading', { name: 'Orçamento nº 3' })).toBeInTheDocument();
        expect(screen.getAllByText('Contrato assinado digitalmente').length).toBeGreaterThan(0);
        expect(screen.getByText('Pendência financeira')).toBeInTheDocument();
        expect(screen.getByText('Restauração')).toBeInTheDocument();
        expect(screen.getAllByText('Dr. João Silva').length).toBeGreaterThan(0);
        expect(screen.getByText('CRO-SP 12345')).toBeInTheDocument();
        expect(screen.getByText('Paciente com sensibilidade.')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', { name: /Progresso de pagamento/ })).toHaveAttribute(
            'aria-valuenow',
            '40',
        );
        expect(screen.getAllByRole('button', { name: /Registrar pagamento/ }).length).toBeGreaterThan(0);
        expect(screen.getByRole('button', { name: /Visualizar contrato/ })).toBeInTheDocument();
        expect(screen.getByText(/Assinado em/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Criar odontograma/ })).toBeInTheDocument();
    });

    it('abre as opções de impressão antes de imprimir', () => {
        renderPage();
        fireEvent.click(screen.getByRole('button', { name: /^Imprimir$/ }));

        expect(
            screen.getByRole('heading', { name: 'Imprimir orçamento nº 3' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('switch', { name: /Exibir descrição do orçamento/ }),
        ).toBeChecked();
        expect(
            screen.getByRole('switch', { name: /Exibir valor de cada procedimento/ }),
        ).toBeChecked();
        expect(screen.getByRole('switch', { name: /Exibir valor total/ })).toBeChecked();
    });

    it('cria odontograma vinculado ao orçamento e redireciona para a página do odontograma', async () => {
        renderPage();
        fireEvent.click(screen.getByRole('button', { name: /Criar odontograma/ }));

        await waitFor(() => {
            expect(state.createOdontogram).toHaveBeenCalledWith({
                budgetId: '99999999-9999-4999-8999-999999999999',
                teeth: {},
                generalNotes: null,
            });
        });
        expect(await screen.findByText('Página do odontograma')).toBeInTheDocument();
    });

    it('abre o odontograma já vinculado ao orçamento', async () => {
        state.budget = {
            ...baseBudget(),
            odontogramId: 'odontogram-linked',
        };
        renderPage();

        expect(screen.queryByRole('button', { name: /Criar odontograma/ })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Abrir odontograma/ }));
        expect(await screen.findByText('Página do odontograma')).toBeInTheDocument();
    });

    it('exibe motivo e bloqueio para orçamento reprovado sem lançamento financeiro', () => {
        state.budget = {
            ...baseBudget(),
            status: 'rejected',
            rejectionReason: 'Paciente desistiu',
            rejectedAt: '2026-12-28T14:00:00.000Z',
            rejectedBy: { id: 'u1', name: 'Carla' },
            financialOrder: null,
            contract: null,
            approvedAt: null,
            approvedBy: null,
        };
        renderPage();

        expect(screen.getByText('Orçamento reprovado — somente visualização')).toBeInTheDocument();
        expect(screen.getByText(/Paciente desistiu/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Registrar pagamento/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Criar odontograma/ })).not.toBeInTheDocument();
        expect(screen.getByText(/criado automaticamente quando o orçamento é aprovado/)).toBeInTheDocument();
    });

    it('oculta a criação de odontograma para orçamento em aberto', () => {
        state.budget = {
            ...baseBudget(),
            status: 'pending',
            financialOrder: null,
            contract: null,
            approvedAt: null,
            approvedBy: null,
        };
        renderPage();

        expect(screen.queryByRole('button', { name: /Criar odontograma/ })).not.toBeInTheDocument();
    });

    it('exibe Enviar ao FollowUp apenas para orçamento aprovado com odontologia e permissões', async () => {
        state.budget = {
            ...baseBudget(),
            capabilities: { canView: true, canManage: true },
        };
        state.canManageDentalFollowups = true;
        renderPage();

        const button = screen.getByRole('button', { name: /Enviar ao FollowUp Odontológico/ });
        expect(button).toBeEnabled();
        fireEvent.click(button);

        expect(screen.getByText('Enviar orçamento ao FollowUp Odontológico?')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Enviar ao FollowUp' }));

        await waitFor(() => {
            expect(state.sendBudget).toHaveBeenCalledWith({
                patientId: '11111111-1111-4111-8111-111111111111',
                budgetId: '99999999-9999-4999-8999-999999999999',
            });
        });
    });

    it('oculta Enviar ao FollowUp sem permissão, em orçamento em aberto ou sem item odontológico', () => {
        state.budget = {
            ...baseBudget(),
            capabilities: { canView: true, canManage: true },
        };
        state.canManageDentalFollowups = false;
        const first = renderPage();
        expect(screen.queryByRole('button', { name: /Enviar ao FollowUp/ })).not.toBeInTheDocument();
        first.unmount();

        state.canManageDentalFollowups = true;
        state.budget = {
            ...baseBudget(),
            status: 'pending',
            capabilities: { canView: true, canManage: true },
        };
        const second = renderPage();
        expect(screen.queryByRole('button', { name: /Enviar ao FollowUp/ })).not.toBeInTheDocument();
        second.unmount();

        state.budget = {
            ...baseBudget(),
            capabilities: { canView: true, canManage: true },
            hasDentalItems: false,
            items: [],
            dentalFollowupCount: 0,
        };
        renderPage();
        expect(screen.queryByRole('button', { name: /Enviar ao FollowUp/ })).not.toBeInTheDocument();
    });

    it('mostra estado de já enviado ao FollowUp quando todos os itens odontológicos foram vinculados', () => {
        state.budget = {
            ...baseBudget(),
            capabilities: { canView: true, canManage: true },
            dentalFollowupCount: 1,
        };
        state.canManageDentalFollowups = true;
        renderPage();

        const button = screen.getByRole('button', { name: /Enviado ao FollowUp Odontológico/ });
        expect(button).toBeDisabled();
    });
});
