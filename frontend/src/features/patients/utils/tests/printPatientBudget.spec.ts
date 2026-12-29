import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBudgetPrintHtml } from '../printPatientBudget';

const brandPrintMock = vi.hoisted(() => ({
    getBrandPrintLogoUrl: vi.fn(() => null as string | null),
}));

vi.mock('@/shared/config/branding', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/shared/config/branding')>();
    return {
        ...actual,
        getBrandPrintLogoUrl: brandPrintMock.getBrandPrintLogoUrl,
    };
});

const patient = {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    rg: '12.345.678-9',
    birthDate: '1990-05-10',
    phone: '11988887777',
    email: 'maria@example.com',
    street: 'Rua A',
    streetNumber: '10',
    neighborhood: 'Centro',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01001000',
} as ApiPatient;

const budget: ApiPatientBudgetDetail = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: patient.id,
    number: 3,
    description: 'Plano único',
    issueDate: '2026-12-28',
    dueDate: null,
    notes: null,
    status: 'approved',
    responsibleProfessional: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Dr. João Silva',
        councilRegistration: 'CRO-SP 12345',
    },
    subtotalCents: 20000,
    discountCents: 5000,
    totalCents: 15000,
    itemsCount: 1,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    approvedAt: '2026-12-28T12:00:00.000Z',
    approvedBy: null,
    sourceBudgetId: null,
    createdById: null,
    createdByName: null,
    createdAt: '2026-12-28T12:00:00.000Z',
    updatedAt: '2026-12-28T12:00:00.000Z',
    financialOrder: null,
    capabilities: { canView: true, canManage: true },
    odontogramId: null,
    hasDentalItems: false,
    dentalFollowupCount: 0,
    items: [
        {
            id: 'item-1',
            sortOrder: 0,
            serviceId: null,
            serviceName: 'Limpeza',
            category: 'procedure',
            serviceType: null,
            professionalId: '22222222-2222-4222-8222-222222222222',
            professionalName: 'Dr. João Silva',
            singleValueForRegions: true,
            totalPriceCents: 20000,
            regions: [],
        },
    ],
    contract: null,
};

describe('[UNIT TEST]: Impressão do orçamento - opções', () => {
    beforeEach(() => {
        brandPrintMock.getBrandPrintLogoUrl.mockReturnValue(null);
    });

    it('inclui imagem do logo no cabeçalho quando disponível', () => {
        brandPrintMock.getBrandPrintLogoUrl.mockReturnValue('https://app.clinica.test/assets/brand/logo.png');

        const html = buildBudgetPrintHtml(patient, budget);

        expect(html).toContain(
            '<img class="brand-logo" src="https://app.clinica.test/assets/brand/logo.png"',
        );
        expect(html).toContain('alt="Vértice"');
    });

    it('mantém o cabeçalho apenas com o nome da clínica quando não há imagem', () => {
        const html = buildBudgetPrintHtml(patient, budget);

        expect(html).not.toContain('class="brand-logo"');
        expect(html).toContain('class="clinic-name"');
    });

    it('inclui descrição, valor de cada procedimento e totais por padrão', () => {
        const html = buildBudgetPrintHtml(patient, budget);
        expect(html).toContain('Plano único');
        expect(html).toContain('class="money"');
        expect(html).toContain('class="totals"');
        expect(html).toContain('Subtotal');
    });

    it('omite descrição, coluna de valores e totais quando desmarcados', () => {
        const html = buildBudgetPrintHtml(patient, budget, {
            showDescription: false,
            showItemValues: false,
            showTotal: false,
        });
        expect(html).not.toContain('Plano único');
        expect(html).not.toContain('class="money"');
        expect(html).not.toContain('class="totals"');
        expect(html).not.toContain('Subtotal');
        expect(html).not.toContain('>Valor</th>');
        expect(html).toContain('Limpeza');
    });
});
