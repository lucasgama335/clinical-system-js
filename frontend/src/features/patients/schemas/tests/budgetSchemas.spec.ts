import { describe, expect, it } from 'vitest';
import {
    budgetContractTemplateResponseSchema,
    budgetContractTemplatesListResponseSchema,
    patientBudgetContractResponseSchema,
    patientBudgetResponseSchema,
    patientBudgetsListResponseSchema,
} from '../budgetSchemas';

const baseSummary = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: '11111111-1111-4111-8111-111111111111',
    number: 1,
    description: 'Tratamento',
    issueDate: '2026-12-28',
    dueDate: null,
    notes: null,
    status: 'approved',
    responsibleProfessional: { id: '22222222-2222-4222-8222-222222222222', name: 'Dr. João' },
    subtotalCents: 10000,
    discountCents: 1000,
    totalCents: 9000,
    itemsCount: 1,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    approvedAt: '2026-12-28T12:00:00.000Z',
    approvedBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Dr. João' },
    sourceBudgetId: null,
    createdById: '33333333-3333-4333-8333-333333333333',
    createdByName: 'Carla',
    createdAt: '2026-12-28T12:00:00.000Z',
    updatedAt: '2026-12-28T12:00:00.000Z',
    financialOrder: { id: 'order-1', status: 'pending', grossTotalCents: 9000, totalPaidCents: 0 },
    capabilities: { canView: true, canManage: true },
    odontogramId: null,
    hasDentalItems: false,
    dentalFollowupCount: 0,
    contract: null,
};

describe('[UNIT TEST]: Orçamentos no frontend - schemas de resposta', () => {
    it('valida lista de orçamentos', () => {
        const parsed = patientBudgetsListResponseSchema.parse({ budgets: [baseSummary] });
        expect(parsed.budgets[0]?.number).toBe(1);
        expect(parsed.budgets[0]?.contract).toBeNull();
    });

    it('valida detalhe com item odontológico e regiões', () => {
        const parsed = patientBudgetResponseSchema.parse({
            budget: {
                ...baseSummary,
                items: [
                    {
                        id: 'item-1',
                        sortOrder: 0,
                        serviceId: 'service-1',
                        serviceName: 'Restauração',
                        category: 'procedure',
                        serviceType: 'odontologia',
                        professionalId: '22222222-2222-4222-8222-222222222222',
                        professionalName: 'Dr. João',
                        singleValueForRegions: false,
                        totalPriceCents: 10000,
                        regions: [
                            { kind: 'tooth', code: '11', priceCents: 4000 },
                            { kind: 'region', code: 'face', priceCents: 6000 },
                        ],
                    },
                ],
                contract: null,
            },
        });
        expect(parsed.budget.items[0]?.regions).toHaveLength(2);
        expect(parsed.budget.items[0]?.singleValueForRegions).toBe(false);
    });

    it('valida contrato com snapshot e assinatura nula', () => {
        const parsed = patientBudgetContractResponseSchema.parse({
            contract: {
                id: 'contract-1',
                budgetId: baseSummary.id,
                patientId: baseSummary.patientId,
                title: 'Contrato de adesão',
                content: {
                    type: 'doc',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paciente %paciente%' }] }],
                },
                snapshot: {
                    patient: { name: 'Maria', cpf: '123.456.789-01', rg: '123', birthDate: '1990-01-01', age: 36, email: '', phone: '', address: '' },
                    guardian: { name: '', cpf: '', phone: '' },
                    professional: { name: 'Dr. João', cpf: '', councilRegistration: 'CRO-SP 1' },
                    clinic: { name: 'Clínica', cnpj: '', phone: '', address: '' },
                    budget: {
                        number: 1,
                        description: 'Tratamento',
                        issueDate: '2026-12-28',
                        dueDate: null,
                        subtotalCents: 10000,
                        discountCents: 1000,
                        totalCents: 9000,
                        treatments: [],
                        generatedAt: '2026-12-28T12:00:00.000Z',
                    },
                },
                allowPatientSignature: true,
                allowProfessionalSignature: false,
                pdfUploadId: 'upload-1',
                pdfUrl: '/api/uploads/upload-1/content',
                generatedAt: '2026-12-28T12:00:00.000Z',
                createdAt: '2026-12-28T12:00:00.000Z',
                updatedAt: '2026-12-28T12:00:00.000Z',
                signature: null,
            },
        });
        expect(parsed.contract?.signature).toBeNull();
        expect(parsed.contract?.pdfUrl).toContain('upload-1');
    });

    it('rejeita payload de orçamento com status inválido', () => {
        expect(() => patientBudgetsListResponseSchema.parse({ budgets: [{ ...baseSummary, status: 'cancelled' }] })).toThrow();
    });

    it('valida listagem e detalhe de modelos de contrato', () => {
        const summary = {
            id: 'template-1',
            name: 'Modelo padrão',
            title: 'Contrato',
            allowPatientSignature: true,
            allowProfessionalSignature: false,
            isDefault: true,
            createdAt: '2026-12-28T12:00:00.000Z',
            updatedAt: '2026-12-28T12:00:00.000Z',
        };
        const list = budgetContractTemplatesListResponseSchema.parse({
            templates: [summary],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
        expect(list.templates[0]?.isDefault).toBe(true);

        const detail = budgetContractTemplateResponseSchema.parse({
            template: {
                ...summary,
                content: {
                    type: 'doc',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato' }] }],
                },
            },
        });
        expect(detail.template.content.type).toBe('doc');
    });
});
