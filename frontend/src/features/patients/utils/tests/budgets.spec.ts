import { describe, expect, it } from 'vitest';
import type { ApiPatientBudgetDetail } from '@/features/patients/types/budgets';
import type { ApiPatient } from '@/features/patients/types/patient';
import {
    buildEditableContractSnapshot,
    DEFAULT_CONTRACT_CONTENT,
    extractUsedContractVariables,
    formatBudgetRegions,
    getBudgetSummaryCounts,
    getDentalRegionLabel,
    hasSignedContract,
    isBudgetFinanciallyPending,
    isBudgetFinanciallySettled,
    isGuardianRequiredForPatient,
    validateContractForSave,
} from '../budgets';

const patient: ApiPatient = {
    id: '11111111-1111-4111-8111-111111111111',
    avatarUploadId: null,
    avatarUrl: null,
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    rg: '12.345.678-9',
    birthDate: '2010-05-10',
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
    legalGuardianName: 'José Oliveira',
    legalGuardianRelationship: 'Pai',
    legalGuardianCpf: '10987654321',
    legalGuardianBirthDate: null,
    legalGuardianPhone: '11888887777',
    createdById: null,
    updatedById: null,
};

const budget: ApiPatientBudgetDetail = {
    id: '99999999-9999-4999-8999-999999999999',
    patientId: patient.id,
    number: 5,
    description: 'Tratamento',
    issueDate: '2026-12-28',
    dueDate: null,
    notes: null,
    status: 'approved',
    responsibleProfessional: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Dr. João',
        councilRegistration: 'CRO-SP 12345',
    },
    subtotalCents: 10000,
    discountCents: 0,
    totalCents: 10000,
    itemsCount: 1,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    approvedAt: '2026-12-28T12:00:00.000Z',
    approvedBy: null,
    sourceBudgetId: null,
    createdById: patient.id,
    createdByName: null,
    createdAt: '2026-12-28T12:00:00.000Z',
    updatedAt: '2026-12-28T12:00:00.000Z',
    financialOrder: null,
    capabilities: { canView: true, canManage: true },
    odontogramId: null,
    hasDentalItems: false,
    dentalFollowupCount: 0,
    items: [],
    contract: null,
};

describe('[UNIT TEST]: Orçamentos no frontend - utilitários', () => {
    it('formata regiões odontológicas e calcula resumo por status', () => {
        expect(getDentalRegionLabel({ kind: 'tooth', code: '32' })).toBe('32');
        expect(getDentalRegionLabel({ kind: 'region', code: 'upper_arch' })).toBe('Arcada superior');
        expect(
            formatBudgetRegions([
                { kind: 'tooth', code: '32', priceCents: null },
                { kind: 'tooth', code: '33', priceCents: null },
                { kind: 'region', code: 'face', priceCents: null },
                { kind: 'region', code: 'arches', priceCents: null },
            ]),
        ).toBe('32, 33, Face, Arcadas');

        const counts = getBudgetSummaryCounts([
            { ...budget, status: 'pending' },
            { ...budget, status: 'approved' },
            { ...budget, status: 'rejected' },
            { ...budget, status: 'rejected' },
        ]);
        expect(counts).toEqual({ total: 4, pending: 1, approved: 1, rejected: 2 });
    });

    it('classifica pendência financeira e contrato assinado digitalmente', () => {
        expect(isBudgetFinanciallyPending({ ...budget, financialOrder: null })).toBe(false);
        expect(
            isBudgetFinanciallyPending({
                ...budget,
                financialOrder: { id: 'o1', status: 'pending', grossTotalCents: 10000, totalPaidCents: 4000 },
            }),
        ).toBe(true);
        expect(
            isBudgetFinanciallyPending({
                ...budget,
                financialOrder: { id: 'o1', status: 'paid', grossTotalCents: 10000, totalPaidCents: 10000 },
            }),
        ).toBe(false);
        expect(
            isBudgetFinanciallySettled({
                ...budget,
                financialOrder: { id: 'o1', status: 'partial', grossTotalCents: 10000, totalPaidCents: 10000 },
            }),
        ).toBe(true);
        expect(
            isBudgetFinanciallySettled({
                ...budget,
                financialOrder: { id: 'o1', status: 'cancelled', grossTotalCents: 10000, totalPaidCents: 0 },
            }),
        ).toBe(false);

        expect(hasSignedContract({ ...budget, contract: null })).toBe(false);
        expect(
            hasSignedContract({
                ...budget,
                contract: {
                    id: 'c1',
                    generatedAt: '2026-12-28T12:00:00.000Z',
                    signature: {
                        id: 's1',
                        targetType: 'budget_contract',
                        targetId: budget.id,
                        documentType: 'budget_contract',
                        method: 'autentique',
                        status: 'signed',
                        title: 'Contrato',
                        originalFilename: 'contrato.pdf',
                        autentiqueSandbox: false,
                        whatsappDeliveryMode: 'system',
                        signedAt: '2026-12-28T13:00:00.000Z',
                        lastError: null,
                        createdAt: '2026-12-28T12:00:00.000Z',
                        updatedAt: '2026-12-28T13:00:00.000Z',
                        files: { originalUrl: null, signedUrl: null, certificateUrl: null },
                        signers: [],
                    },
                },
            }),
        ).toBe(true);
    });

    it('identifica responsável legal quando paciente é menor ou incapaz', () => {
        expect(isGuardianRequiredForPatient(patient)).toBe(true);
        expect(isGuardianRequiredForPatient({ ...patient, birthDate: '1990-01-01' })).toBe(false);
        expect(isGuardianRequiredForPatient({ ...patient, birthDate: '1990-01-01', isIncapable: true })).toBe(true);
    });

    it('pré-preenche snapshot do contrato com paciente, responsável, profissional e clínica', () => {
        const snapshot = buildEditableContractSnapshot({
            patient,
            budget,
            currentUser: {
                id: budget.responsibleProfessional.id!,
                avatarUploadId: null,
                avatarUrl: null,
                firstName: 'João',
                lastName: 'Silva',
                phone: '11999990000',
                birthDate: null,
                professionalCouncilType: 'CRO',
                professionalCouncilState: 'SP',
                professionalCouncilNumber: '12345',
                professionalRqe: null,
                email: 'joao@example.com',
                isEmailConfirmed: true,
                isSuperUser: false,
                isActive: true,
                defaultDashboard: 'professional',
                isTwoFactorEnabled: false,
                tokensRevokedAt: null,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
                lastLoginAt: null,
            },
            responsibleProfessionalName: budget.responsibleProfessional.name,
        });
        expect(snapshot.patient.name).toBe('Maria Oliveira');
        expect(snapshot.patient.cpf).toBe('123.456.789-01');
        expect(snapshot.patient.rg).toBe('12.345.678-9');
        expect(snapshot.patient.address).toContain('Rua A, 10');
        expect(snapshot.guardian.name).toBe('José Oliveira');
        expect(snapshot.professional.name).toBe('Dr. João');
        expect(snapshot.professional.councilRegistration).toBe('CRO-SP 12345');

        const snapshotFromResponsibleProfile = buildEditableContractSnapshot({
            patient,
            budget,
            currentUser: null,
            responsibleProfessionalName: budget.responsibleProfessional.name,
        });
        expect(snapshotFromResponsibleProfile.professional.councilRegistration).toBe(
            'CRO-SP 12345',
        );
    });

    it('lista variáveis usadas e aponta campos/termos obrigatórios pendentes', () => {
        const used = extractUsedContractVariables(DEFAULT_CONTRACT_CONTENT);
        expect(used.has('paciente')).toBe(true);
        expect(used.has('orcamento-total')).toBe(true);
        expect(used.has('profissional')).toBe(true);
        expect(used.has('orcamento-condicao-pagamento')).toBe(true);
        expect(used.has('data-contrato')).toBe(true);
        expect(used.has('data-geracao')).toBe(false);

        const fullSnapshot = buildEditableContractSnapshot({ patient, budget, currentUser: null, responsibleProfessionalName: 'Dr. João' });
        const withAllFields = {
            ...fullSnapshot,
            patient: { ...fullSnapshot.patient, cpf: '123.456.789-01', rg: '123', address: 'Rua A', birthDate: '1990-01-01' },
            professional: { name: 'Dr. João', cpf: '123.456.789-01', councilRegistration: 'CRO-SP 1' },
            clinic: { ...fullSnapshot.clinic, cnpj: '123', phone: '1133', address: 'Rua B' },
        };
        const complete = validateContractForSave({
            content: DEFAULT_CONTRACT_CONTENT,
            snapshot: withAllFields,
            guardianRequired: false,
        });
        expect(complete).toEqual({ missingFields: [], missingVariables: [] });

        const incomplete = validateContractForSave({
            content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contrato sem variáveis' }] }] },
            snapshot: { ...withAllFields, guardian: { name: '', cpf: '', phone: '' } },
            guardianRequired: true,
        });
        expect(incomplete.missingVariables).toContain('paciente');
        expect(incomplete.missingVariables).toContain('orcamento-total');
        expect(incomplete.missingFields.map((issue) => issue.field)).toEqual(
            expect.arrayContaining(['snapshot.guardian.name', 'snapshot.guardian.cpf', 'snapshot.guardian.phone']),
        );
    });
});
