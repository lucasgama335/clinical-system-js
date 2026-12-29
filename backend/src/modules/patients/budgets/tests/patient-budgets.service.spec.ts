import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
    CreateDentalFollowupsFromBudgetInput,
    IBudgetDentalFollowupGateway,
} from '../patient-budgets.dental-followup-gateway';
import type { CreateFinancialOrderFromBudgetInput, IBudgetFinancialOrderGateway } from '../patient-budgets.gateway';
import type { CreatePatientBudgetPersistenceInput, IPatientBudgetContractsRepository, IPatientBudgetsRepository, PatientBudgetStatusPatch, UpdatePatientBudgetPersistenceInput } from '../patient-budgets.repository';
import { createPatientBudgetSchema, rejectPatientBudgetSchema, savePatientBudgetContractSchema, updatePatientBudgetSchema } from '../patient-budgets.schemas';
import { PatientBudgetsService } from '../patient-budgets.service';
import type {
    BudgetContractUpsertPersistenceInput,
    BudgetSignatureAccessContext,
    PatientBudgetContractRow,
    PatientBudgetItemRow,
    PatientBudgetListRecord,
    PatientBudgetRow,
} from '../patient-budgets.types';

const PATIENT_ID = '11111111-1111-4111-8111-111111111111';
const CREATOR_ID = '22222222-2222-4222-8222-222222222222';
const RESPONSIBLE_ID = '33333333-3333-4333-8333-333333333333';
const REALIZANTE_ID = '44444444-4444-4444-8444-444444444444';
const OUTSIDER_ID = '55555555-5555-4555-8555-555555555555';
const MASTER_ID = '66666666-6666-4666-8666-666666666666';
const SERVICE_ID = '77777777-7777-4777-8777-777777777777';
const DENTAL_SERVICE_ID = '88888888-8888-4888-8888-888888888888';

const USERS: Record<string, { id: string; firstName: string; lastName: string; phone: string | null; professionalCouncilType: string | null; professionalCouncilState: string | null; professionalCouncilNumber: string | null }> = {
    [CREATOR_ID]: { id: CREATOR_ID, firstName: 'Carla', lastName: 'Criadora', phone: '11999990001', professionalCouncilType: null, professionalCouncilState: null, professionalCouncilNumber: null },
    [RESPONSIBLE_ID]: { id: RESPONSIBLE_ID, firstName: 'João', lastName: 'Responsável', phone: '11999990002', professionalCouncilType: 'CRO', professionalCouncilState: 'SP', professionalCouncilNumber: '123' },
    [REALIZANTE_ID]: { id: REALIZANTE_ID, firstName: 'Rita', lastName: 'Realizante', phone: '11999990003', professionalCouncilType: 'CRO', professionalCouncilState: 'SP', professionalCouncilNumber: '456' },
    [OUTSIDER_ID]: { id: OUTSIDER_ID, firstName: 'Otávio', lastName: 'Outro', phone: '11999990004', professionalCouncilType: null, professionalCouncilState: null, professionalCouncilNumber: null },
    [MASTER_ID]: { id: MASTER_ID, firstName: 'Marta', lastName: 'Mestre', phone: '11999990005', professionalCouncilType: null, professionalCouncilState: null, professionalCouncilNumber: null },
};

const PATIENT = {
    id: PATIENT_ID,
    fullName: 'Maria Oliveira',
    socialName: null,
    cpf: '12345678901',
    rg: '12.345.678-9',
    birthDate: '1990-05-10',
    isIncapable: false,
    phone: '11988887777',
    email: 'maria@example.com',
    zipCode: '01001000',
    street: 'Rua A',
    streetNumber: '10',
    neighborhood: 'Centro',
    city: 'São Paulo',
    state: 'SP',
    coverageType: 'particular' as const,
    legalGuardianName: null,
    legalGuardianCpf: null,
    legalGuardianPhone: null,
};

const SERVICES: Record<string, { id: string; name: string; category: 'consultation' | 'exam' | 'procedure' | 'session'; serviceType: string | null; cashPriceCents: number; installmentPriceCents: number }> = {
    [SERVICE_ID]: { id: SERVICE_ID, name: 'Limpeza', category: 'procedure', serviceType: null, cashPriceCents: 10000, installmentPriceCents: 11000 },
    [DENTAL_SERVICE_ID]: { id: DENTAL_SERVICE_ID, name: 'Restauração', category: 'procedure', serviceType: 'odontologia', cashPriceCents: 20000, installmentPriceCents: 22000 },
};

interface StoreState {
    budgets: PatientBudgetRow[];
    items: PatientBudgetItemRow[];
    contracts: PatientBudgetContractRow[];
    financialOrders: Map<string, NonNullable<PatientBudgetListRecord['financialOrder']>>;
}

class InMemoryBudgetsRepository implements IPatientBudgetsRepository {
    constructor(private readonly state: StoreState) {}

    private hydrate(budget: PatientBudgetRow): PatientBudgetListRecord {
        const items = this.state.items.filter((item) => item.budgetId === budget.id);
        const contract = this.state.contracts.find((row) => row.budgetId === budget.id);
        return {
            budget,
            items,
            financialOrder: this.state.financialOrders.get(budget.id) ?? null,
            contract: contract ? { id: contract.id, generatedAt: contract.generatedAt } : null,
            dentalFollowupCount: 0,
        };
    }

    async transaction<T>(fn: (tx: never) => Promise<T>): Promise<T> {
        return fn({} as never);
    }
    async lockPatientForNumbering(): Promise<boolean> {
        return true;
    }
    async nextNumber(patientId: string): Promise<number> {
        const max = this.state.budgets.filter((b) => b.patientId === patientId).reduce((acc, b) => Math.max(acc, b.number), 0);
        return max + 1;
    }
    async findManyByPatient(patientId: string, scope: { scope: 'all' } | { scope: 'scoped'; actorId: string }): Promise<PatientBudgetListRecord[]> {
        let budgets = this.state.budgets.filter((budget) => budget.patientId === patientId);
        if (scope.scope === 'scoped') {
            budgets = budgets.filter((budget) => {
                if (budget.createdById === scope.actorId || budget.responsibleProfessionalId === scope.actorId) return true;
                return this.state.items.some((item) => item.budgetId === budget.id && item.professionalId === scope.actorId);
            });
        }
        return budgets.sort((a, b) => b.number - a.number).map((budget) => this.hydrate(budget));
    }
    async findPendingDentalBudgets(filters: Parameters<IPatientBudgetsRepository['findPendingDentalBudgets']>[0]) {
        let records = this.state.budgets
            .filter((budget) => budget.status === 'pending')
            .map((budget) => this.hydrate(budget))
            .filter((record) => record.items.some((item) => item.serviceType === 'odontologia'));
        if (filters.scope.scope === 'scoped') {
            const actorId = filters.scope.actorId;
            records = records.filter(
                (record) =>
                    record.budget.createdById === actorId ||
                    record.budget.responsibleProfessionalId === actorId ||
                    record.items.some((item) => item.professionalId === actorId),
            );
        }
        if (filters.patient) {
            const needle = filters.patient.toLowerCase();
            if (!PATIENT.fullName.toLowerCase().includes(needle)) {
                records = [];
            }
        }
        if (filters.treatment) {
            const needle = filters.treatment.toLowerCase();
            records = records.filter(
                (record) =>
                    record.budget.description.toLowerCase().includes(needle) ||
                    record.items.some((item) => item.serviceType === 'odontologia' && item.serviceName.toLowerCase().includes(needle)),
            );
        }
        const total = records.length;
        const offset = (filters.page - 1) * filters.limit;
        return {
            rows: records.slice(offset, offset + filters.limit).map((record) => ({ record, patientName: PATIENT.fullName })),
            total,
        };
    }

    async findById(patientId: string, budgetId: string): Promise<PatientBudgetListRecord | null> {
        const budget = this.state.budgets.find((b) => b.id === budgetId && b.patientId === patientId);
        return budget ? this.hydrate(budget) : null;
    }
    async findRowByIdForUpdate(budgetId: string): Promise<PatientBudgetRow | null> {
        return this.state.budgets.find((b) => b.id === budgetId) ?? null;
    }
    async create(data: CreatePatientBudgetPersistenceInput, items: readonly Parameters<IPatientBudgetsRepository['create']>[1][number][]): Promise<PatientBudgetListRecord> {
        const now = new Date();
        const budget: PatientBudgetRow = {
            id: crypto.randomUUID(),
            patientId: data.patientId,
            number: data.number,
            description: data.description,
            issueDate: data.issueDate,
            dueDate: data.dueDate,
            notes: data.notes,
            status: 'pending',
            responsibleProfessionalId: data.responsibleProfessionalId,
            responsibleProfessionalName: data.responsibleProfessionalName,
            subtotalCents: data.subtotalCents,
            discountCents: data.discountCents,
            totalCents: data.totalCents,
            rejectionReason: null,
            rejectedAt: null,
            rejectedById: null,
            approvedAt: null,
            approvedById: null,
            sourceBudgetId: data.sourceBudgetId,
            odontogramId: null,
            createdById: data.createdById,
            updatedById: data.createdById,
            createdAt: now,
            updatedAt: now,
        };
        this.state.budgets.push(budget);
        for (const item of items) {
            this.state.items.push({
                id: crypto.randomUUID(),
                budgetId: budget.id,
                sortOrder: item.sortOrder,
                serviceId: item.serviceId,
                serviceName: item.serviceName,
                category: item.category,
                serviceType: item.serviceType,
                professionalId: item.professionalId,
                professionalName: item.professionalName,
                singleValueForRegions: item.singleValueForRegions,
                totalPriceCents: item.totalPriceCents,
                regions: item.regions,
                createdAt: now,
                updatedAt: now,
            });
        }
        return this.hydrate(budget);
    }
    async replace(budgetId: string, data: UpdatePatientBudgetPersistenceInput, items: readonly Parameters<IPatientBudgetsRepository['create']>[1][number][]): Promise<PatientBudgetListRecord> {
        const budget = this.state.budgets.find((b) => b.id === budgetId);
        if (!budget) throw new Error('not found');
        Object.assign(budget, {
            description: data.description,
            issueDate: data.issueDate,
            dueDate: data.dueDate,
            notes: data.notes,
            responsibleProfessionalId: data.responsibleProfessionalId,
            responsibleProfessionalName: data.responsibleProfessionalName,
            subtotalCents: data.subtotalCents,
            discountCents: data.discountCents,
            totalCents: data.totalCents,
            updatedById: data.updatedById,
            updatedAt: new Date(),
        });
        this.state.items = this.state.items.filter((item) => item.budgetId !== budgetId);
        const now = new Date();
        for (const item of items) {
            this.state.items.push({
                id: crypto.randomUUID(),
                budgetId,
                sortOrder: item.sortOrder,
                serviceId: item.serviceId,
                serviceName: item.serviceName,
                category: item.category,
                serviceType: item.serviceType,
                professionalId: item.professionalId,
                professionalName: item.professionalName,
                singleValueForRegions: item.singleValueForRegions,
                totalPriceCents: item.totalPriceCents,
                regions: item.regions,
                createdAt: now,
                updatedAt: now,
            });
        }
        return this.hydrate(budget);
    }
    async updateStatus(budgetId: string, patch: PatientBudgetStatusPatch): Promise<PatientBudgetRow | null> {
        const budget = this.state.budgets.find((b) => b.id === budgetId);
        if (!budget) return null;
        if (patch.status !== undefined) budget.status = patch.status;
        if (patch.rejectionReason !== undefined) budget.rejectionReason = patch.rejectionReason;
        if (patch.rejectedAt !== undefined) budget.rejectedAt = patch.rejectedAt;
        if (patch.rejectedById !== undefined) budget.rejectedById = patch.rejectedById;
        if (patch.approvedAt !== undefined) budget.approvedAt = patch.approvedAt;
        if (patch.approvedById !== undefined) budget.approvedById = patch.approvedById;
        if (patch.updatedById !== undefined) budget.updatedById = patch.updatedById;
        budget.updatedAt = new Date();
        return budget;
    }
    async linkOdontogram(patientId: string, budgetId: string, odontogramId: string): Promise<boolean> {
        const budget = this.state.budgets.find((b) => b.id === budgetId && b.patientId === patientId);
        if (!budget || budget.odontogramId) return false;
        budget.odontogramId = odontogramId;
        return true;
    }
    async delete(budgetId: string): Promise<void> {
        this.state.budgets = this.state.budgets.filter((b) => b.id !== budgetId);
        this.state.items = this.state.items.filter((item) => item.budgetId !== budgetId);
        this.state.contracts = this.state.contracts.filter((c) => c.budgetId !== budgetId);
    }
}

class InMemoryContractsRepository implements IPatientBudgetContractsRepository {
    constructor(private readonly state: StoreState) {}

    private context(contract: PatientBudgetContractRow): BudgetSignatureAccessContext | null {
        const budget = this.state.budgets.find((b) => b.id === contract.budgetId);
        if (!budget) return null;
        return {
            contractId: contract.id,
            budgetId: budget.id,
            patientId: contract.patientId,
            budget: {
                createdById: budget.createdById,
                responsibleProfessionalId: budget.responsibleProfessionalId,
                realizanteProfessionalIds: this.state.items.filter((i) => i.budgetId === budget.id && i.professionalId).map((i) => i.professionalId!),
            },
            contract,
        };
    }
    async findByBudgetId(patientId: string, budgetId: string) {
        return this.state.contracts.find((c) => c.patientId === patientId && c.budgetId === budgetId) ?? null;
    }
    async findById(contractId: string) {
        return this.state.contracts.find((c) => c.id === contractId) ?? null;
    }
    async findAccessContextById(contractId: string) {
        const contract = await this.findById(contractId);
        return contract ? this.context(contract) : null;
    }
    async findAccessContextByBudgetId(patientId: string, budgetId: string) {
        const contract = await this.findByBudgetId(patientId, budgetId);
        return contract ? this.context(contract) : null;
    }
    async findAccessContextByPdfUploadId() {
        return null;
    }
    async upsert(data: BudgetContractUpsertPersistenceInput) {
        const existing = this.state.contracts.find((c) => c.budgetId === data.budgetId);
        const now = new Date();
        if (existing) {
            Object.assign(existing, data, { generatedAt: now, updatedAt: now });
            return existing;
        }
        const created: PatientBudgetContractRow = {
            id: crypto.randomUUID(),
            ...data,
            generatedAt: now,
            createdById: data.generatedById,
            updatedById: data.generatedById,
            createdAt: now,
            updatedAt: now,
        };
        this.state.contracts.push(created);
        return created;
    }
    async delete(contractId: string) {
        this.state.contracts = this.state.contracts.filter((c) => c.id !== contractId);
    }
}

function makeHarness(permissionsByUser: Record<string, string[]> = {}, state?: StoreState) {
    const store: StoreState = state ?? { budgets: [], items: [], contracts: [], financialOrders: new Map() };
    const budgetsRepository = new InMemoryBudgetsRepository(store);
    const contractsRepository = new InMemoryContractsRepository(store);
    const createdOrders: CreateFinancialOrderFromBudgetInput[] = [];
    const dentalFollowupCalls: CreateDentalFollowupsFromBudgetInput[] = [];
    const deletedBudgetIds: string[] = [];
    const deletedOdontogramIds: string[] = [];
    const uploads = { counter: 0 };
    let orderDeleteError: AppError | null = null;
    let orderDeleteForce = false;
    let signatureBlocked = false;
    const signatureGuard = {
        assertCanDeleteTarget: vi.fn(
            async (
                _patientId: string,
                _targetType: string,
                _targetId: string,
                options?: { allowSigned?: boolean },
            ) => {
                if (!signatureBlocked) return undefined;
                if (options?.allowSigned) {
                    return { autentiqueDocumentIdToDelete: 'autentique-doc-1' };
                }
                throw new AppError('Assinatura digital registrada ou pendente.', 409, 'DOCUMENT_SIGNATURE_LOCKED');
            },
        ),
        releaseUploadsForDeletedTarget: vi.fn(async () => []),
        deleteReleasedUploads: vi.fn(async () => undefined),
        deleteExternalDocumentBestEffort: vi.fn(async () => undefined),
    };
    const gateway: IBudgetFinancialOrderGateway = {
        async createFromBudget(_tx, input) {
            createdOrders.push(input);
            store.financialOrders.set(input.budgetId, {
                id: 'order-1',
                status: 'pending',
                grossTotalCents: input.items.reduce((sum, item) => sum + item.unitPriceCents, 0) - input.discountCents,
                totalPaidCents: 0,
            });
            return { id: 'order-1' };
        },
        async deleteForBudgetInTransaction(_tx, budgetId, _actorId, options) {
            orderDeleteForce = options?.force === true;
            if (orderDeleteError && !orderDeleteForce) throw orderDeleteError;
            deletedBudgetIds.push(budgetId);
        },
    };
    const dentalFollowupGateway: IBudgetDentalFollowupGateway = {
        async createFromBudget(_tx, input) {
            dentalFollowupCalls.push(input);
            return { createdCount: input.items.length, existingCount: 0 };
        },
    };
    const odontogramRepository = {
        delete: vi.fn(async (odontogramId: string) => {
            deletedOdontogramIds.push(odontogramId);
            return true;
        }),
    };
    const timelineEvents: { action: string }[] = [];
    const auditActions: string[] = [];
    const service = new PatientBudgetsService({
        budgetsRepository,
        contractsRepository,
        patientsRepository: { findById: async (id) => (id === PATIENT_ID ? (PATIENT as never) : null) },
        usersRepository: { findById: async (id) => (USERS[id] as never) ?? null },
        clinicalServicesRepository: {
            findById: async (id) => {
                const service = SERVICES[id];
                if (!service) return null;
                return {
                    id: service.id,
                    name: service.name,
                    category: service.category,
                    serviceType: service.serviceType,
                    departmentId: null,
                    departmentName: null,
                    departments: [],
                    professionals: [],
                    cashPriceCents: service.cashPriceCents,
                    installmentPriceCents: service.installmentPriceCents,
                    defaultMaterialCostCents: 0,
                    isActive: true,
                    notes: null,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                } as never;
            },
        },
        userPermissionsProvider: {
            getPermissions: async (id: string) => permissionsByUser[id] ?? [],
        } as never,
        auditLogger: {
            record: async (input: { action: string }) => {
                auditActions.push(String(input.action));
            },
            recordBestEffort: async (input: { action: string }) => {
                auditActions.push(String(input.action));
            },
        },
        timelineRecorder: {
            record: async (input: { action: string }) => {
                timelineEvents.push({ action: String(input.action) });
            },
        },
        uploadsService: {
            storeGeneratedFile: async (input: { purpose: string }) => {
                uploads.counter += 1;
                return { id: `upload-${uploads.counter}`, purpose: input.purpose } as never;
            },
            releaseUpload: async ({ uploadId }: { uploadId: string }) => ({ id: uploadId, storageDriver: 'local', storageKey: `key-${uploadId}` }),
            deleteObjectAfterCommit: vi.fn(async () => undefined),
        } as never,
        financialOrderGateway: gateway,
        dentalFollowupGateway,
        signatureDeleteGuard: signatureGuard as never,
        odontogramRepository: odontogramRepository as never,
        now: () => new Date('2026-12-28T15:00:00.000Z'),
    });
    return {
        service,
        store,
        createdOrders,
        dentalFollowupCalls,
        deletedBudgetIds,
        deletedOdontogramIds,
        odontogramRepository,
        timelineEvents,
        auditActions,
        uploads,
        signatureGuard,
        getOrderDeleteForce: () => orderDeleteForce,
        setOrderDeleteError: (error: AppError | null) => {
            orderDeleteError = error;
        },
        setSignatureBlocked: (blocked: boolean) => {
            signatureBlocked = blocked;
        },
    };
}

const defaultPermissions = {
    [CREATOR_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.FINANCIAL_DISCOUNT],
    [RESPONSIBLE_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.FINANCIAL_DISCOUNT],
    [REALIZANTE_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE],
    [OUTSIDER_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE],
    [MASTER_ID]: [PERMISSIONS.BUDGETS_MANAGE_ALL],
};

const createPayload = createPatientBudgetSchema.parse({
    description: 'Tratamento completo',
    issueDate: '2026-12-28',
    dueDate: '2027-01-28',
    notes: 'Observação',
    responsibleProfessionalId: RESPONSIBLE_ID,
    discountCents: 2000,
    items: [
        {
            serviceId: SERVICE_ID,
            professionalId: REALIZANTE_ID,
            singleValueForRegions: true,
            totalPriceCents: 10000,
            regions: [],
        },
        {
            serviceId: DENTAL_SERVICE_ID,
            professionalId: RESPONSIBLE_ID,
            singleValueForRegions: false,
            regions: [
                { kind: 'tooth', code: '11', priceCents: 4000 },
                { kind: 'region', code: 'face', priceCents: 6000 },
            ],
        },
    ],
});

const approvedContractPayload = savePatientBudgetContractSchema.parse({
    title: 'Contrato de adesão',
    content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paciente %paciente% CPF %paciente-cpf% RG %paciente-rg% endereço %paciente-endereco% profissional %profissional% total %orcamento-total%' }] }],
    },
    allowPatientSignature: true,
    allowProfessionalSignature: true,
    snapshot: {
        patient: { name: 'Maria Oliveira', cpf: '123.456.789-01', rg: '12.345.678-9', birthDate: '1990-05-10', email: 'maria@example.com', phone: '11988887777', address: 'Rua A, 10' },
        guardian: { name: '', cpf: '', phone: '' },
        professional: { name: 'Dr. João', cpf: '987.654.321-00', councilRegistration: 'CRO-SP 123' },
        clinic: { name: 'Clínica X', cnpj: '12.345.678/0001-90', phone: '1133334444', address: 'Av. B, 20' },
    },
});

describe('[UNIT TEST]: Orçamentos do paciente - serviço', () => {
    let harness: ReturnType<typeof makeHarness>;

    beforeEach(() => {
        harness = makeHarness(defaultPermissions);
    });

    async function createApprovedBudget() {
        const created = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const approved = await harness.service.approve(PATIENT_ID, created.budget.id, RESPONSIBLE_ID);
        return { created: created.budget, approved: approved.budget };
    }

    it('cria orçamento calculando subtotal por região, desconto e total, e registra timeline/auditoria', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        expect(budget.number).toBe(1);
        expect(budget.subtotalCents).toBe(20000);
        expect(budget.discountCents).toBe(2000);
        expect(budget.totalCents).toBe(18000);
        expect(budget.items[0]).toMatchObject({ serviceName: 'Limpeza', professionalName: 'Rita Realizante', totalPriceCents: 10000 });
        expect(budget.items[1]).toMatchObject({
            serviceName: 'Restauração',
            totalPriceCents: 10000,
            singleValueForRegions: false,
        });
        expect(budget.items[1]?.regions).toEqual([
            { kind: 'tooth', code: '11', priceCents: 4000 },
            { kind: 'region', code: 'face', priceCents: 6000 },
        ]);
        expect(budget.capabilities).toEqual({ canView: true, canManage: true });
        expect(budget.hasDentalItems).toBe(true);
        expect(budget.odontogramId).toBeNull();
        expect(budget.responsibleProfessional).toEqual({
            id: RESPONSIBLE_ID,
            name: 'João Responsável',
            councilRegistration: 'CRO-SP 123',
        });
        expect(budget.createdByName).toBe('Carla Criadora');
        expect(harness.timelineEvents.some((e) => e.action === 'patient_budget.created')).toBe(true);
        expect(harness.auditActions).toContain('patient.budget_created');
    });

    it('aplica visibilidade por vínculo e bloqueia gestão por profissional realizante', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);

        const realizanteList = await harness.service.list(PATIENT_ID, REALIZANTE_ID);
        expect(realizanteList.budgets).toHaveLength(1);
        expect(realizanteList.budgets[0]?.capabilities).toEqual({ canView: true, canManage: false });
        await expect(harness.service.update(PATIENT_ID, budget.id, updatePatientBudgetSchema.parse({ ...createPayload, items: createPayload.items.map((i) => ({ ...i, totalPriceCents: i.totalPriceCents ?? 1000 })) }), REALIZANTE_ID)).rejects.toMatchObject({ statusCode: 403 });

        const outsiderList = await harness.service.list(PATIENT_ID, OUTSIDER_ID);
        expect(outsiderList.budgets).toHaveLength(0);
        await expect(harness.service.show(PATIENT_ID, budget.id, OUTSIDER_ID)).rejects.toMatchObject({ statusCode: 403 });

        const masterList = await harness.service.list(PATIENT_ID, MASTER_ID);
        expect(masterList.budgets).toHaveLength(1);
        expect(masterList.budgets[0]?.capabilities).toEqual({ canView: true, canManage: true });
        await expect(harness.service.show(PATIENT_ID, budget.id, MASTER_ID)).resolves.toMatchObject({ budget: { id: budget.id } });

        const creatorList = await harness.service.list(PATIENT_ID, CREATOR_ID);
        expect(creatorList.budgets[0]?.capabilities.canManage).toBe(true);
    });

    it('aprova orçamento em aberto criando lançamento financeiro e bloqueando edição/status', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const approved = await harness.service.approve(PATIENT_ID, budget.id, RESPONSIBLE_ID);
        expect(approved.budget.status).toBe('approved');
        expect(approved.budget.totalCents).toBe(18000);
        expect(harness.createdOrders).toHaveLength(1);
        expect(harness.createdOrders[0]).toMatchObject({
            budgetId: budget.id,
            patientId: PATIENT_ID,
            billingType: 'private',
            discountCents: 2000,
        });
        expect(harness.createdOrders[0]?.items).toHaveLength(2);
        expect(harness.createdOrders[0]?.items[0]).toMatchObject({ professionalId: REALIZANTE_ID, unitPriceCents: 10000 });
        expect(harness.createdOrders[0]?.items[1]).toMatchObject({ professionalId: RESPONSIBLE_ID, unitPriceCents: 10000 });

        await expect(
            harness.service.update(PATIENT_ID, budget.id, updatePatientBudgetSchema.parse(createPayload), CREATOR_ID),
        ).rejects.toMatchObject({ statusCode: 409, code: 'BUDGET_LOCKED' });
        await expect(harness.service.reject(PATIENT_ID, budget.id, rejectPatientBudgetSchema.parse({ reason: null }), CREATOR_ID)).rejects.toMatchObject({
            statusCode: 409,
        });
        await expect(harness.service.approve(PATIENT_ID, budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({ statusCode: 409 });
    });

    it('exige permissão de desconto para aprovar orçamento com desconto', async () => {
        const noDiscountHarness = makeHarness({
            ...defaultPermissions,
            [RESPONSIBLE_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE],
        });
        const created = await noDiscountHarness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await expect(noDiscountHarness.service.approve(PATIENT_ID, created.budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 403,
            code: 'FINANCIAL_DISCOUNT_FORBIDDEN',
        });
        expect(noDiscountHarness.createdOrders).toHaveLength(0);
    });

    it('envia orçamento pendente com odontologia ao FollowUp aprovando automaticamente', async () => {
        const created = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const result = await harness.service.sendToDentalFollowup(PATIENT_ID, created.budget.id, RESPONSIBLE_ID);

        expect(result.approvedNow).toBe(true);
        expect(result.createdCount).toBe(1);
        expect(result.existingCount).toBe(0);
        expect(result.budget.status).toBe('approved');
        expect(harness.createdOrders).toHaveLength(1);
        expect(harness.dentalFollowupCalls).toHaveLength(1);
        expect(harness.dentalFollowupCalls[0]).toMatchObject({
            patientId: PATIENT_ID,
            patientName: 'Maria Oliveira',
            budgetId: created.budget.id,
            budgetNumber: 1,
            budgetDescription: 'Tratamento completo',
            financialOrderId: 'order-1',
            actorId: RESPONSIBLE_ID,
            items: [
                {
                    budgetItemId: expect.any(String),
                    serviceId: DENTAL_SERVICE_ID,
                    serviceName: 'Restauração',
                    professionalId: RESPONSIBLE_ID,
                    toothCodes: ['11'],
                    regions: ['Face'],
                },
            ],
        });
        expect(harness.auditActions).toContain('patient.budget_approved');
        expect(harness.timelineEvents.some((e) => e.action === 'patient_budget.approved')).toBe(true);
    });

    it('envia orçamento já aprovado ao FollowUp sem criar novo lançamento financeiro', async () => {
        const { created: budget } = await createApprovedBudget();
        expect(harness.createdOrders).toHaveLength(1);

        const result = await harness.service.sendToDentalFollowup(PATIENT_ID, budget.id, RESPONSIBLE_ID);

        expect(result.approvedNow).toBe(false);
        expect(result.createdCount).toBe(1);
        expect(harness.createdOrders).toHaveLength(1);
        expect(harness.dentalFollowupCalls).toHaveLength(1);
        expect(harness.dentalFollowupCalls[0]?.financialOrderId).toBe('order-1');
    });

    it('bloqueia envio ao FollowUp sem item odontológico, reprovado ou sem permissão de desconto', async () => {
        const nonDentalPayload = createPatientBudgetSchema.parse({
            ...createPayload,
            discountCents: 0,
            items: [createPayload.items[0]],
        });
        const nonDental = await harness.service.create(PATIENT_ID, nonDentalPayload, CREATOR_ID);
        await expect(harness.service.sendToDentalFollowup(PATIENT_ID, nonDental.budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 400,
            code: 'BUDGET_WITHOUT_DENTAL_ITEMS',
        });
        expect(harness.createdOrders).toHaveLength(0);
        expect(harness.dentalFollowupCalls).toHaveLength(0);

        const noDiscountHarness = makeHarness({
            ...defaultPermissions,
            [RESPONSIBLE_ID]: [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE],
        });
        const withDiscount = await noDiscountHarness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await expect(noDiscountHarness.service.sendToDentalFollowup(PATIENT_ID, withDiscount.budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 403,
            code: 'FINANCIAL_DISCOUNT_FORBIDDEN',
        });
        expect(noDiscountHarness.createdOrders).toHaveLength(0);

        const rejected = await harness.service.reject(
            PATIENT_ID,
            nonDental.budget.id,
            rejectPatientBudgetSchema.parse({ reason: 'Paciente desistiu' }),
            RESPONSIBLE_ID,
        );
        await expect(harness.service.sendToDentalFollowup(PATIENT_ID, rejected.budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'BUDGET_INVALID_STATUS',
        });
    });

    it('reprova, bloqueia edição e restaura orçamento reprovado', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const rejected = await harness.service.reject(PATIENT_ID, budget.id, rejectPatientBudgetSchema.parse({ reason: 'Paciente desistiu' }), RESPONSIBLE_ID);
        expect(rejected.budget.status).toBe('rejected');
        expect(rejected.budget.rejectionReason).toBe('Paciente desistiu');
        await expect(
            harness.service.update(PATIENT_ID, budget.id, updatePatientBudgetSchema.parse(createPayload), RESPONSIBLE_ID),
        ).rejects.toMatchObject({ statusCode: 409 });
        await expect(harness.service.approve(PATIENT_ID, budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({ statusCode: 409 });

        const restored = await harness.service.restore(PATIENT_ID, budget.id, RESPONSIBLE_ID);
        expect(restored.budget.status).toBe('pending');
        expect(restored.budget.rejectionReason).toBeNull();
        expect(restored.budget.rejectedAt).toBeNull();
    });

    it('duplica orçamento copiando itens, valores e profissionais com novo número em aberto', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const duplicate = await harness.service.duplicate(PATIENT_ID, budget.id, RESPONSIBLE_ID);
        expect(duplicate.budget.number).toBe(2);
        expect(duplicate.budget.status).toBe('pending');
        expect(duplicate.budget.sourceBudgetId).toBe(budget.id);
        expect(duplicate.budget.description).toBe('Duplicata de: Tratamento completo');
        expect(duplicate.budget.subtotalCents).toBe(20000);
        expect(duplicate.budget.items).toHaveLength(2);
        expect(duplicate.budget.items[1]?.regions).toEqual(budget.items[1]?.regions);
        expect(duplicate.budget.capabilities.canManage).toBe(true);
    });

    it('exclui orçamento aprovado removendo lançamento financeiro frágil e bloqueia quando gateway recusa', async () => {
        const { created: budget } = await createApprovedBudget();
        harness.setOrderDeleteError(new AppError('Lançamento com pagamentos.', 409, 'BUDGET_FINANCIAL_ORDER_IN_USE'));
        await expect(harness.service.delete(PATIENT_ID, budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({ statusCode: 409 });
        expect(harness.store.budgets).toHaveLength(1);

        harness.setOrderDeleteError(null);
        await harness.service.delete(PATIENT_ID, budget.id, RESPONSIBLE_ID);
        expect(harness.deletedBudgetIds).toEqual([budget.id]);
        expect(harness.getOrderDeleteForce()).toBe(false);
        expect(harness.store.budgets).toHaveLength(0);
    });

    it('permite usuário com permissão financeira excluir orçamento com financeiro fechado e força a exclusão da comanda', async () => {
        const superHarness = makeHarness({
            ...defaultPermissions,
            [MASTER_ID]: [PERMISSIONS.ALL],
        });
        const created = await superHarness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await superHarness.service.approve(PATIENT_ID, created.budget.id, RESPONSIBLE_ID);
        superHarness.setOrderDeleteError(new AppError('Lançamento com pagamentos.', 409, 'BUDGET_FINANCIAL_ORDER_IN_USE'));

        await superHarness.service.delete(PATIENT_ID, created.budget.id, MASTER_ID);

        expect(superHarness.deletedBudgetIds).toEqual([created.budget.id]);
        expect(superHarness.getOrderDeleteForce()).toBe(true);
        expect(superHarness.store.budgets).toHaveLength(0);

        const financialDeleteHarness = makeHarness({
            ...defaultPermissions,
            [RESPONSIBLE_ID]: [...defaultPermissions[RESPONSIBLE_ID], PERMISSIONS.FINANCIAL_DELETE],
        });
        const createdFinancial = await financialDeleteHarness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await financialDeleteHarness.service.approve(PATIENT_ID, createdFinancial.budget.id, RESPONSIBLE_ID);
        financialDeleteHarness.setOrderDeleteError(new AppError('Lançamento com pagamentos.', 409, 'BUDGET_FINANCIAL_ORDER_IN_USE'));

        await financialDeleteHarness.service.delete(PATIENT_ID, createdFinancial.budget.id, RESPONSIBLE_ID);
        expect(financialDeleteHarness.getOrderDeleteForce()).toBe(true);
        expect(financialDeleteHarness.store.budgets).toHaveLength(0);
    });

    it('exclui o odontograma vinculado ao excluir o orçamento', async () => {
        const created = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        const ODONTOGRAM_ID = '55555555-5555-4555-8555-555555555555';
        const stored = harness.store.budgets.find((item) => item.id === created.budget.id);
        if (!stored) throw new Error('Orçamento não encontrado no harness.');
        stored.odontogramId = ODONTOGRAM_ID;

        await harness.service.delete(PATIENT_ID, created.budget.id, CREATOR_ID);

        expect(harness.deletedOdontogramIds).toEqual([ODONTOGRAM_ID]);
        expect(harness.auditActions).toContain('patient.odontogram_deleted');
        expect(harness.store.budgets).toHaveLength(0);
    });

    it('salva contrato apenas no orçamento aprovado, gera PDF e snapshot com idade', async () => {
        const { budget } = await harness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await expect(harness.service.saveContract(PATIENT_ID, budget.id, approvedContractPayload, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'BUDGET_NOT_APPROVED',
        });

        await harness.service.approve(PATIENT_ID, budget.id, RESPONSIBLE_ID);
        const saved = await harness.service.saveContract(PATIENT_ID, budget.id, approvedContractPayload, RESPONSIBLE_ID);
        expect(saved.contract.pdfUploadId).toBe('upload-1');
        expect(saved.contract.pdfUrl).toContain('upload-1');
        expect(saved.contract.snapshot.budget.number).toBe(1);
        expect(saved.contract.snapshot.budget.totalCents).toBe(18000);
        expect(saved.contract.snapshot.patient.age).toBe(36);
        expect(saved.contract.snapshot.budget.treatments).toHaveLength(2);
        expect(saved.contract.allowPatientSignature).toBe(true);
        expect(saved.contract.allowProfessionalSignature).toBe(true);
        expect(harness.uploads.counter).toBe(1);

        // Regenerar lança novo upload e libera o anterior
        const resaved = await harness.service.saveContract(PATIENT_ID, budget.id, approvedContractPayload, RESPONSIBLE_ID);
        expect(resaved.contract.pdfUploadId).toBe('upload-2');
        expect(harness.uploads.counter).toBe(2);

        const contractView = await harness.service.getContract(PATIENT_ID, budget.id, REALIZANTE_ID);
        expect(contractView.contract?.id).toBe(saved.contract.id);
    });

    it('exige permissão específica para excluir orçamento com contrato assinado e permite superadmin', async () => {
        const { created: budget } = await createApprovedBudget();
        await harness.service.saveContract(PATIENT_ID, budget.id, approvedContractPayload, RESPONSIBLE_ID);
        harness.setSignatureBlocked(true);

        await expect(harness.service.delete(PATIENT_ID, budget.id, RESPONSIBLE_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'DOCUMENT_SIGNATURE_LOCKED',
        });
        expect(harness.store.budgets).toHaveLength(1);

        const superHarness = makeHarness({
            ...defaultPermissions,
            [MASTER_ID]: [PERMISSIONS.ALL],
        });
        superHarness.setSignatureBlocked(true);
        const created = await superHarness.service.create(PATIENT_ID, createPayload, CREATOR_ID);
        await superHarness.service.approve(PATIENT_ID, created.budget.id, RESPONSIBLE_ID);
        await superHarness.service.saveContract(PATIENT_ID, created.budget.id, approvedContractPayload, RESPONSIBLE_ID);

        await superHarness.service.delete(PATIENT_ID, created.budget.id, MASTER_ID);
        expect(superHarness.store.budgets).toHaveLength(0);
        expect(superHarness.signatureGuard.deleteExternalDocumentBestEffort).toHaveBeenCalledWith('autentique-doc-1');
    });

    it('valida regras odontológicas e de serviço no backend', async () => {
        const dentalWithoutRegions = createPatientBudgetSchema.parse({
            ...createPayload,
            items: [{ serviceId: DENTAL_SERVICE_ID, professionalId: RESPONSIBLE_ID, singleValueForRegions: true, totalPriceCents: 10000, regions: [] }],
        });
        await expect(harness.service.create(PATIENT_ID, dentalWithoutRegions, CREATOR_ID)).rejects.toMatchObject({ statusCode: 400 });

        const nonDentalWithRegions = createPatientBudgetSchema.parse({
            ...createPayload,
            items: [
                {
                    serviceId: SERVICE_ID,
                    professionalId: RESPONSIBLE_ID,
                    totalPriceCents: 10000,
                    regions: [{ kind: 'tooth', code: '11', priceCents: null }],
                },
            ],
        });
        await expect(harness.service.create(PATIENT_ID, nonDentalWithRegions, CREATOR_ID)).rejects.toMatchObject({ statusCode: 400 });

        const invalidTooth = createPatientBudgetSchema.parse({
            ...createPayload,
            items: [
                {
                    serviceId: DENTAL_SERVICE_ID,
                    professionalId: RESPONSIBLE_ID,
                    singleValueForRegions: true,
                    totalPriceCents: 10000,
                    regions: [{ kind: 'tooth', code: '99', priceCents: null }],
                },
            ],
        });
        await expect(harness.service.create(PATIENT_ID, invalidTooth, CREATOR_ID)).rejects.toMatchObject({ statusCode: 400 });

        const discountTooHigh = createPatientBudgetSchema.parse({ ...createPayload, discountCents: 30000 });
        await expect(harness.service.create(PATIENT_ID, discountTooHigh, CREATOR_ID)).rejects.toMatchObject({ statusCode: 400 });
    });
});
