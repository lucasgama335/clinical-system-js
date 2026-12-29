import { describe, expect, it } from 'vitest';
import {
    budgetContractTemplatesListQuerySchema,
    createBudgetContractTemplateSchema,
    updateBudgetContractTemplateSchema,
} from '../budget-contract-templates.schemas';
import { createPatientBudgetSchema, savePatientBudgetContractSchema, updatePatientBudgetSchema } from '../patient-budgets.schemas';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const PROFESSIONAL_ID = '22222222-2222-4222-8222-222222222222';

const validBase = {
    description: 'Plano de tratamento',
    issueDate: '2026-01-10',
    dueDate: '2026-02-10',
    notes: null,
    responsibleProfessionalId: PROFESSIONAL_ID,
    discountCents: 0,
    items: [
        {
            serviceId: SERVICE_ID,
            professionalId: PROFESSIONAL_ID,
            singleValueForRegions: true,
            totalPriceCents: 15000,
            regions: [],
        },
    ],
};

describe('[UNIT TEST]: Orçamentos do paciente - schemas', () => {
    it('aceita orçamento válido e aplica desconto padrão', () => {
        const parsed = createPatientBudgetSchema.parse({ ...validBase, discountCents: undefined });
        expect(parsed.discountCents).toBe(0);
        expect(parsed.items).toHaveLength(1);
    });

    it('rejeita vencimento anterior à data do orçamento e regiões duplicadas', () => {
        expect(() => createPatientBudgetSchema.parse({ ...validBase, dueDate: '2026-01-09' })).toThrow();
        expect(() =>
            createPatientBudgetSchema.parse({
                ...validBase,
                items: [
                    {
                        ...validBase.items[0],
                        regions: [
                            { kind: 'tooth', code: '11', priceCents: null },
                            { kind: 'tooth', code: '11', priceCents: null },
                        ],
                    },
                ],
            }),
        ).toThrow();
    });

    it('exige valor por região quando valor único está desativado', () => {
        expect(() =>
            createPatientBudgetSchema.parse({
                ...validBase,
                items: [
                    {
                        ...validBase.items[0],
                        singleValueForRegions: false,
                        totalPriceCents: null,
                        regions: [{ kind: 'tooth', code: '11', priceCents: null }],
                    },
                ],
            }),
        ).toThrow();
    });

    it('valida documento rich text e campos do contrato, preenchendo padrões', () => {
        const parsed = savePatientBudgetContractSchema.parse({
            title: 'Contrato de adesão',
            content: {
                type: 'doc',
                content: [
                    {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Paciente %paciente%', marks: [{ type: 'bold' }] }],
                    },
                ],
            },
            snapshot: {
                patient: { name: 'Maria' },
                guardian: {},
                professional: { name: 'Dr. João' },
                clinic: { name: 'Clínica' },
            },
        });
        expect(parsed.allowPatientSignature).toBe(false);
        expect(parsed.allowProfessionalSignature).toBe(false);
        expect(parsed.snapshot.patient.cpf).toBe('');
        expect(parsed.snapshot.clinic.address).toBe('');
    });

    it('rejeita rich text com tipo de nó não suportado ou marca inválida', () => {
        expect(() =>
            savePatientBudgetContractSchema.parse({
                title: 'Contrato',
                content: { type: 'doc', content: [{ type: 'script', text: 'alert(1)' }] },
                snapshot: { patient: {}, guardian: {}, professional: {}, clinic: {} },
            }),
        ).toThrow();
        expect(() =>
            savePatientBudgetContractSchema.parse({
                title: 'Contrato',
                content: {
                    type: 'doc',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'strike' }] }] }],
                },
                snapshot: { patient: {}, guardian: {}, professional: {}, clinic: {} },
            }),
        ).toThrow();
    });

    it('update aceita expectedUpdatedAt ISO', () => {
        const parsed = updatePatientBudgetSchema.parse({
            ...validBase,
            expectedUpdatedAt: '2026-01-10T12:00:00.000Z',
        });
        expect(parsed.expectedUpdatedAt).toBe('2026-01-10T12:00:00.000Z');
    });

    it('valida schemas de modelos de contrato com preferências padrão', () => {
        const content = {
            type: 'doc' as const,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato %paciente%' }] }],
        };
        const created = createBudgetContractTemplateSchema.parse({
            name: 'Modelo',
            title: 'Contrato',
            content,
        });
        expect(created).toMatchObject({
            allowPatientSignature: false,
            allowProfessionalSignature: false,
            isDefault: false,
        });
        expect(
            budgetContractTemplatesListQuerySchema.parse({ page: '2', limit: '10', search: '  ' }),
        ).toMatchObject({ page: 2, limit: 10, search: undefined });
        expect(() =>
            updateBudgetContractTemplateSchema.parse({ expectedUpdatedAt: '2026-01-10T12:00:00.000Z' }),
        ).toThrow();
        expect(
            updateBudgetContractTemplateSchema.parse({
                title: 'Novo título',
                expectedUpdatedAt: '2026-01-10T12:00:00.000Z',
            }).title,
        ).toBe('Novo título');
    });
});
