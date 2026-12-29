import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BudgetContractModal } from '../BudgetContractModal';

const mocks = vi.hoisted(() => ({
    can: vi.fn((permission: string) =>
        ['budget-contract-templates:show', 'budget-contract-templates:manage'].includes(permission),
    ),
    useBudgetContractTemplates: vi.fn(),
    fetchBudgetContractTemplate: vi.fn(),
}));

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: () => ({ data: null }),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: () => ({ can: mocks.can }),
}));

vi.mock('@/features/patients/api/budgetsApi', () => ({
    useSavePatientBudgetContract: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock('@/features/patients/api/documentSignaturesApi', () => ({
    useDocumentSignature: () => ({ data: undefined }),
}));

vi.mock('@/features/patients/api/budgetContractTemplatesApi', () => ({
    useBudgetContractTemplates: mocks.useBudgetContractTemplates,
    fetchBudgetContractTemplate: mocks.fetchBudgetContractTemplate,
    useCreateBudgetContractTemplate: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUpdateBudgetContractTemplate: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useDeleteBudgetContractTemplate: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

const patient: ApiPatient = {
    id: '11111111-1111-4111-8111-111111111111',
    avatarUploadId: null,
    avatarUrl: null,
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
    insuranceName: null,
    insuranceCardNumber: null,
    insurancePlan: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    genderIdentity: null,
    genderIdentityOther: null,
    maritalStatus: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    zipCode: '01001000',
    street: 'Rua A',
    streetNumber: '10',
    neighborhood: 'Centro',
    city: 'São Paulo',
    state: 'SP',
    occupation: null,
    workplace: null,
    administrativeNotes: null,
    spouseName: null,
    spouseCpf: null,
    spouseBirthDate: null,
    spousePhone: null,
    legalGuardianName: null,
    legalGuardianRelationship: null,
    legalGuardianCpf: null,
    legalGuardianBirthDate: null,
    legalGuardianPhone: null,
    createdById: null,
    updatedById: null,
};

const budget: ApiPatientBudgetDetail = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: patient.id,
    number: 3,
    description: 'Reabilitação oral',
    issueDate: '2026-12-28',
    dueDate: null,
    notes: null,
    status: 'approved',
    responsibleProfessional: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Dr. João Silva',
        councilRegistration: 'CRO-SP 12345',
    },
    subtotalCents: 150000,
    discountCents: 10000,
    totalCents: 140000,
    itemsCount: 2,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    approvedAt: '2026-12-28T12:00:00.000Z',
    approvedBy: null,
    sourceBudgetId: null,
    createdById: '33333333-3333-4333-8333-333333333333',
    createdByName: 'Carla',
    createdAt: '2026-12-28T12:00:00.000Z',
    updatedAt: '2026-12-28T12:00:00.000Z',
    financialOrder: null,
    capabilities: { canView: true, canManage: true },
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
            totalPriceCents: 150000,
            regions: [
                { kind: 'tooth', code: '11', priceCents: null },
                { kind: 'region', code: 'face', priceCents: null },
            ],
        },
    ],
    contract: null,
};

function renderModal() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <BudgetContractModal open onClose={vi.fn()} patient={patient} budget={budget} canManage />
        </QueryClientProvider>,
    );
}

describe('[UNIT TEST]: Modal de contrato de adesão', () => {
    beforeEach(() => {
        mocks.can.mockImplementation((permission: string) =>
            ['budget-contract-templates:show', 'budget-contract-templates:manage'].includes(
                permission,
            ),
        );
        mocks.useBudgetContractTemplates.mockReturnValue({
            data: { templates: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } },
            isLoading: false,
            isError: false,
        });
        mocks.fetchBudgetContractTemplate.mockReset();
    });

    it('renderiza editor rico, variáveis, prefill do paciente e resumo do orçamento', () => {
        renderModal();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByLabelText(/Título do contrato/)).toHaveValue(
            'Contrato de Prestação de Serviços Odontológicos',
        );
        expect(screen.getByLabelText(/Nome do paciente/)).toHaveValue('Maria Oliveira');
        expect(screen.getByLabelText(/^RG/)).toHaveValue('12.345.678-9');
        const ageInput = screen.getByLabelText(/Idade/);
        expect(ageInput).toHaveAttribute('readonly');
        expect((ageInput as HTMLInputElement).value).toMatch(/anos?$/);
        expect(screen.getByLabelText(/Registro do conselho/)).toHaveValue('CRO-SP 12345');
        expect(screen.getByRole('textbox', { name: 'Conteúdo do contrato' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /%paciente%/ })).toBeInTheDocument();
        expect(screen.getAllByText(/Orçamento vinculado/).length).toBeGreaterThan(0);
        expect(screen.getByText(/#3 — Reabilitação oral/)).toBeInTheDocument();
        expect(screen.getByText(/Campos obrigatórios|termos\/campos obrigatórios/)).toBeInTheDocument();
    });

    it('aplica máscaras de CPF e telefone nos campos editáveis', () => {
        renderModal();
        const cpfInputs = screen.getAllByLabelText(/^CPF/);
        fireEvent.change(cpfInputs[0]!, { target: { value: '12345678901' } });
        expect(cpfInputs[0]).toHaveValue('123.456.789-01');

        const phoneInputs = screen.getAllByLabelText(/^Telefone/);
        fireEvent.change(phoneInputs[0]!, { target: { value: '11988887777' } });
        expect(phoneInputs[0]).toHaveValue('(11) 98888-7777');
    });

    it('abre aviso de termos obrigatórios pendentes ao tentar salvar sem dados obrigatórios', () => {
        renderModal();
        fireEvent.click(screen.getByRole('button', { name: /Salvar e gerar PDF/ }));
        expect(screen.getByText('Termos obrigatórios pendentes')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Salvar mesmo assim' })).toBeInTheDocument();
    });

    it('aplica automaticamente o modelo padrão em um contrato novo', async () => {
        mocks.useBudgetContractTemplates.mockReturnValue({
            data: {
                templates: [
                    {
                        id: 'template-default',
                        name: 'Modelo Implantação',
                        title: 'Contrato de Implantação',
                        allowPatientSignature: false,
                        allowProfessionalSignature: true,
                        isDefault: true,
                        createdAt: '2026-01-01T00:00:00.000Z',
                        updatedAt: '2026-01-01T00:00:00.000Z',
                    },
                ],
                meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
            },
            isLoading: false,
            isError: false,
        });
        mocks.fetchBudgetContractTemplate.mockResolvedValue({
            id: 'template-default',
            name: 'Modelo Implantação',
            title: 'Contrato de Implantação',
            allowPatientSignature: false,
            allowProfessionalSignature: true,
            isDefault: true,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Modelo personalizado %paciente%' }],
                    },
                ],
            },
        });

        renderModal();

        await waitFor(() => {
            expect(mocks.fetchBudgetContractTemplate).toHaveBeenCalledWith('template-default');
        });
        await waitFor(() => {
            expect(screen.getByLabelText(/Título do contrato/)).toHaveValue(
                'Contrato de Implantação',
            );
        });
        expect(screen.getByLabelText('Modelo de contrato')).toHaveValue('template-default');
        expect(
            screen.getByRole('textbox', { name: 'Conteúdo do contrato' }).textContent,
        ).toContain('Modelo personalizado %paciente%');
    });

    it('abre o formulário de salvar como modelo com os dados do contrato atual', () => {
        renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Salvar como modelo' }));
        expect(screen.getByLabelText(/Nome do modelo/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Salvar modelo' })).toBeInTheDocument();
    });

    it('oculta ações de modelos sem permissão específica', () => {
        mocks.can.mockReturnValue(false);
        renderModal();
        expect(screen.queryByLabelText('Modelo de contrato')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Gerenciar modelos/ })).not.toBeInTheDocument();
    });
});
