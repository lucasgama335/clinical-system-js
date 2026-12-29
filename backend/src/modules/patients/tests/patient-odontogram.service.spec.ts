import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPatientOdontogramSchema } from '../odontogram/patient-odontogram.schemas';
import { PatientOdontogramService } from '../odontogram/patient-odontogram.service';
import { IPatientsRepository } from '../registration/patients.repository';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { Patient } from '../registration/patients.types';
import { IPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import type { PatientBudgetListRecord } from '../budgets/patient-budgets.types';
import { InMemoryPatientOdontogramRepository } from './repositories/in-memory-patient-odontogram.repository';

const PATIENT_A_ID = '11111111-1111-4111-8111-111111111111';
const BUDGET_A_ID = '33333333-3333-4333-8333-333333333333';

function makeBudgetRecord(serviceType: string | null = 'odontologia', toothCode = '55'): PatientBudgetListRecord {
    const now = new Date();
    return {
        budget: {
            id: BUDGET_A_ID,
            patientId: PATIENT_A_ID,
            number: 7,
            description: 'Plano odontol��gico',
            issueDate: '2026-12-28',
            dueDate: null,
            notes: null,
            status: 'approved',
            responsibleProfessionalId: DENTIST_A_ID,
            responsibleProfessionalName: 'Dra. Carla Lima',
            subtotalCents: 10000,
            discountCents: 0,
            totalCents: 10000,
            rejectionReason: null,
            rejectedAt: null,
            rejectedById: null,
            approvedAt: now,
            approvedById: DENTIST_A_ID,
            sourceBudgetId: null,
            odontogramId: null,
            createdById: DENTIST_A_ID,
            updatedById: DENTIST_A_ID,
            createdAt: now,
            updatedAt: now,
        },
        dentalFollowupCount: 0,
        items: [
            {
                id: '44444444-4444-4444-8444-444444444444',
                budgetId: BUDGET_A_ID,
                sortOrder: 0,
                serviceId: null,
                serviceName: 'Restauração',
                category: 'procedure',
                serviceType: serviceType as never,
                professionalId: DENTIST_A_ID,
                professionalName: 'Dra. Carla Lima',
                singleValueForRegions: true,
                totalPriceCents: 10000,
                regions: toothCode ? [{ kind: 'tooth', code: toothCode, priceCents: null }] : [],
                createdAt: now,
                updatedAt: now,
            },
        ],
        financialOrder: null,
        contract: null,
    };
}
const DENTIST_A_ID = '22222222-2222-4222-8222-222222222221';
const DENTIST_B_ID = '22222222-2222-4222-8222-222222222223';
const READONLY_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '22222222-2222-4222-8222-222222222229';

describe('[UNIT TEST]: Módulo de Pacientes - PatientOdontogramService (1:N)', () => {
    let odontogramRepo: InMemoryPatientOdontogramRepository;
    let auditLogsRepo: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let patientsById: Map<string, Patient>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string }>;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let viewDedupeCache: IPatientViewDedupeCache;
    let service: PatientOdontogramService;
    let budgetRecord: PatientBudgetListRecord | null;
    let budgetsRepo: {
        findById: ReturnType<typeof vi.fn>;
        linkOdontogram: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
        odontogramRepo = new InMemoryPatientOdontogramRepository();
        auditLogsRepo = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepo);

        permissionsByUser = new Map([
            [DENTIST_A_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
            [DENTIST_B_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
            [READONLY_ID, ['patients:show', 'medical-records:show']],
            [ADMIN_ID, ['*']],
        ]);

        const now = new Date();
        patientsById = new Map([
            [
                PATIENT_A_ID,
                {
                    id: PATIENT_A_ID,
                    fullName: 'Maria Silva',
                    socialName: null,
                    cpf: '12345678909',
                    birthDate: '1990-05-15',
                    biologicalSex: 'female',
                    genderIdentity: null,
                    genderIdentityOther: null,
                    maritalStatus: null,
                    isIncapable: false,
                    phone: '11999999999',
                    email: null,
                    emergencyContactName: null,
                    emergencyContactPhone: null,
                    zipCode: null,
                    street: null,
                    streetNumber: null,
                    neighborhood: null,
                    city: null,
                    state: null,
                    coverageType: 'particular',
                    insuranceName: null,
                    insuranceCardNumber: null,
                    insurancePlan: null,
                    occupation: null,
                    workplace: null,
                    administrativeNotes: null,
                    avatarUploadId: null,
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
                    createdAt: now,
                    updatedAt: now,
                },
            ],
        ]);
        usersById = new Map([
            [DENTIST_A_ID, { id: DENTIST_A_ID, firstName: 'Dra. Carla', lastName: 'Lima' }],
            [DENTIST_B_ID, { id: DENTIST_B_ID, firstName: 'Dr. Bruno', lastName: 'Costa' }],
            [ADMIN_ID, { id: ADMIN_ID, firstName: 'Admin', lastName: 'Sistema' }],
        ]);

        timelineRecorder = { record: vi.fn().mockResolvedValue(undefined) };
        viewDedupeCache = { set: vi.fn().mockResolvedValue('OK') } as unknown as IPatientViewDedupeCache;

        const userPermissionsProvider: IUserPermissionsProvider = {
            getPermissions: async (userId: string) => permissionsByUser.get(userId) ?? [],
        } as unknown as IUserPermissionsProvider;
        const patientsRepo: Pick<IPatientsRepository, 'findById' | 'findByIdForUpdate'> = {
            findById: async (id: string) => patientsById.get(id) ?? null,
            findByIdForUpdate: async (id: string) => patientsById.get(id) ?? null,
        };
        const usersRepo: Pick<IUsersRepository, 'findById'> = {
            findById: async (id: string) => (usersById.get(id) ?? null) as never,
        };

        budgetRecord = null;
        budgetsRepo = {
            findById: vi.fn(async (_patientId: string, budgetId: string) =>
                budgetRecord?.budget.id === budgetId ? budgetRecord : null,
            ),
            linkOdontogram: vi.fn(async (_patientId: string, budgetId: string, odontogramId: string) => {
                if (!budgetRecord || budgetRecord.budget.id !== budgetId || budgetRecord.budget.odontogramId) {
                    return false;
                }
                budgetRecord = {
                    ...budgetRecord,
                    budget: { ...budgetRecord.budget, odontogramId },
                };
                return true;
            }),
        };

        service = new PatientOdontogramService(
            odontogramRepo,
            patientsRepo,
            userPermissionsProvider,
            auditLogsService,
            viewDedupeCache,
            timelineRecorder as unknown as IPatientTimelineRecorder,
            usersRepo,
            undefined,
            undefined,
            budgetsRepo as never,
        );
    });

    it('deve permitir criar múltiplos odontogramas para o mesmo paciente e listar em ordem decrescente de data', async () => {
        expect(await service.list(PATIENT_A_ID, READONLY_ID)).toEqual([]);

        const first = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({
                title: 'Avaliação Inicial',
                recordedAt: '2026-12-01T10:00:00.000Z',
                dentitionMode: 'permanent',
                teeth: {
                    '11': {
                        status: 'present',
                        surfaces: { occlusal: 'healthy', vestibular: 'healthy', lingual: 'healthy', mesial: 'healthy', distal: 'healthy' },
                        notes: null,
                    },
                    '46': {
                        status: 'present',
                        surfaces: { occlusal: 'caries', vestibular: 'healthy', lingual: 'healthy', mesial: 'healthy', distal: 'healthy' },
                        notes: 'Cárie oclusal',
                    },
                },
            }),
            DENTIST_A_ID,
        );

        const second = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({
                title: 'Reavaliação Pós-Restauração',
                recordedAt: '2026-12-10T14:00:00.000Z',
                dentitionMode: 'permanent',
                teeth: {
                    '46': {
                        status: 'present',
                        surfaces: { occlusal: 'restoration', vestibular: 'healthy', lingual: 'healthy', mesial: 'healthy', distal: 'healthy' },
                        notes: 'Restaurado em resina',
                    },
                },
            }),
            DENTIST_B_ID,
        );

        expect(first.title).toBe('Avaliação Inicial');
        expect(Object.keys(first.teeth)).toEqual(['46']);
        expect(first.teeth['46'].surfaces.occlusal).toBe('caries');

        const listed = await service.list(PATIENT_A_ID, READONLY_ID);
        expect(listed).toHaveLength(2);
        expect(listed[0].id).toBe(second.id);
        expect(listed[1].id).toBe(first.id);

        expect(timelineRecorder.record).toHaveBeenCalledWith(
            expect.objectContaining({
                patientId: PATIENT_A_ID,
                category: 'clinical',
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_ODONTOGRAM_CREATED,
            }),
            expect.anything(),
        );
        expect(auditLogsRepo.items.filter((l) => l.action === AUDIT_ACTIONS.PATIENT_ODONTOGRAM_CREATED)).toHaveLength(2);
    });

    it('deve atualizar um odontograma específico sem alterar os demais', async () => {
        const first = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({
                title: 'Odontograma 1',
                recordedAt: '2026-12-01T10:00:00.000Z',
                dentitionMode: 'permanent',
                teeth: { '18': { status: 'missing' } },
            }),
            DENTIST_A_ID,
        );
        const second = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({
                title: 'Odontograma 2',
                recordedAt: '2026-12-10T10:00:00.000Z',
                dentitionMode: 'deciduous',
                teeth: { '55': { status: 'extraction_indicated' } },
            }),
            DENTIST_A_ID,
        );

        const updatedFirst = await service.update(
            PATIENT_A_ID,
            first.id,
            createPatientOdontogramSchema.parse({
                title: 'Odontograma 1 Revisado',
                dentitionMode: 'permanent',
                teeth: { '18': { status: 'missing' }, '28': { status: 'unerupted' } },
                generalNotes: 'Terceiros molares avaliados.',
            }),
            DENTIST_B_ID,
        );

        expect(updatedFirst.title).toBe('Odontograma 1 Revisado');
        expect(Object.keys(updatedFirst.teeth)).toEqual(['18', '28']);
        expect(updatedFirst.updatedBy?.name).toBe('Dr. Bruno Costa');

        const untouchedSecond = await service.show(PATIENT_A_ID, second.id, READONLY_ID);
        expect(untouchedSecond.title).toBe('Odontograma 2');
        expect(Object.keys(untouchedSecond.teeth)).toEqual(['55']);
    });

    it('deve restringir exclusão ao criador ou administrador e bloquear escrita sem medical-records:update', async () => {
        const created = await service.create(PATIENT_A_ID, createPatientOdontogramSchema.parse({ dentitionMode: 'permanent', teeth: {} }), DENTIST_A_ID);

        await expect(service.create(PATIENT_A_ID, createPatientOdontogramSchema.parse({ dentitionMode: 'deciduous', teeth: {} }), READONLY_ID)).rejects.toMatchObject({
            statusCode: 403,
        });

        await expect(service.delete(PATIENT_A_ID, created.id, DENTIST_B_ID)).rejects.toMatchObject({ statusCode: 403 });

        await service.delete(PATIENT_A_ID, created.id, ADMIN_ID);
        expect(await service.list(PATIENT_A_ID, ADMIN_ID)).toEqual([]);
        expect(auditLogsRepo.items.some((l) => l.action === AUDIT_ACTIONS.PATIENT_ODONTOGRAM_DELETED)).toBe(true);
    });

    it('deve rejeitar código FDI inválido no schema', () => {
        const invalid = createPatientOdontogramSchema.safeParse({
            dentitionMode: 'permanent',
            teeth: {
                '99': { status: 'missing' },
            },
        });
        expect(invalid.success).toBe(false);
        expect(createPatientOdontogramSchema.safeParse({ budgetId: 'nao-e-uuid' }).success).toBe(false);
    });

    it('deve usar nome padrão do profissional quando o usuário ator não é encontrado no cadastro', async () => {
        const UNKNOWN_ACTOR_ID = '22222222-2222-4222-8222-2222222222ff';
        permissionsByUser.set(UNKNOWN_ACTOR_ID, ['patients:show', 'medical-records:show', 'medical-records:update']);

        const created = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({ dentitionMode: 'permanent', teeth: { '11': { status: 'present' } } }),
            UNKNOWN_ACTOR_ID,
        );

        expect(created.createdBy?.name).toBe('Profissional da equipe');
        expect(timelineRecorder.record).toHaveBeenLastCalledWith(
            expect.objectContaining({
                actorId: UNKNOWN_ACTOR_ID,
                actorName: 'Profissional da equipe',
            }),
            expect.anything(),
        );

        const updated = await service.update(
            PATIENT_A_ID,
            created.id,
            createPatientOdontogramSchema.parse({ dentitionMode: 'permanent', teeth: { '11': { status: 'missing' } } }),
            UNKNOWN_ACTOR_ID,
        );

        expect(updated.updatedBy?.name).toBe('Profissional da equipe');
    });

    it('cria odontograma vinculado ao orçamento com procedimentos odontológicos e infere dentição decídua', async () => {
        permissionsByUser.set(DENTIST_A_ID, [
            'patients:show',
            'medical-records:show',
            'medical-records:update',
            'budgets:show',
        ]);
        budgetRecord = makeBudgetRecord('odontologia', '55');

        const created = await service.create(
            PATIENT_A_ID,
            createPatientOdontogramSchema.parse({ budgetId: BUDGET_A_ID, teeth: {}, generalNotes: null }),
            DENTIST_A_ID,
        );

        expect(created.title).toBe('Odontograma — Orçamento nº 7');
        expect(created.dentitionMode).toBe('deciduous');
        expect(budgetsRepo.linkOdontogram).toHaveBeenCalledWith(
            PATIENT_A_ID,
            BUDGET_A_ID,
            created.id,
            expect.anything(),
        );
        expect(budgetRecord?.budget.odontogramId).toBe(created.id);
        expect(auditLogsRepo.items.find((l) => l.action === AUDIT_ACTIONS.PATIENT_ODONTOGRAM_CREATED)?.metadata).toMatchObject({
            budgetId: BUDGET_A_ID,
            budgetNumber: 7,
        });
    });

    it('bloqueia vínculo com orçamento sem procedimentos odontológicos, já vinculado ou fora da visibilidade', async () => {
        permissionsByUser.set(DENTIST_A_ID, [
            'patients:show',
            'medical-records:show',
            'medical-records:update',
            'budgets:show',
        ]);
        budgetRecord = makeBudgetRecord();
        budgetRecord.budget.status = 'pending';
        await expect(
            service.create(
                PATIENT_A_ID,
                createPatientOdontogramSchema.parse({ budgetId: BUDGET_A_ID, teeth: {} }),
                DENTIST_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409, code: 'BUDGET_NOT_APPROVED' });

        budgetRecord = makeBudgetRecord(null, '');
        await expect(
            service.create(
                PATIENT_A_ID,
                createPatientOdontogramSchema.parse({ budgetId: BUDGET_A_ID, teeth: {} }),
                DENTIST_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400, code: 'BUDGET_WITHOUT_DENTAL_ITEMS' });

        budgetRecord = makeBudgetRecord();
        budgetRecord.budget.odontogramId = 'already-linked';
        await expect(
            service.create(
                PATIENT_A_ID,
                createPatientOdontogramSchema.parse({ budgetId: BUDGET_A_ID, teeth: {} }),
                DENTIST_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409, code: 'BUDGET_ODONTOGRAM_ALREADY_LINKED' });

        budgetRecord = makeBudgetRecord();
        permissionsByUser.set(DENTIST_B_ID, [
            'patients:show',
            'medical-records:show',
            'medical-records:update',
        ]);
        await expect(
            service.create(
                PATIENT_A_ID,
                createPatientOdontogramSchema.parse({ budgetId: BUDGET_A_ID, teeth: {} }),
                DENTIST_B_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });
        expect(budgetsRepo.linkOdontogram).not.toHaveBeenCalled();
    });
});
