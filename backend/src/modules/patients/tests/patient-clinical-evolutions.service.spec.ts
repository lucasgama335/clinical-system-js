import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { DepartmentSummary, IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { Department } from '@/modules/departments/types/departments.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientClinicalEvolutionsService } from '../clinical-evolutions/patient-clinical-evolutions.service';
import { IPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { IPatientsRepository } from '../registration/patients.repository';
import { CreatePatientClinicalEvolutionDTO } from '../clinical-evolutions/patient-clinical-evolutions.schemas';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { Patient } from '../registration/patients.types';
import { InMemoryPatientClinicalEvolutionGrantsRepository } from './repositories/in-memory-patient-clinical-evolution-grants.repository';
import { InMemoryPatientClinicalEvolutionsRepository } from './repositories/in-memory-patient-clinical-evolutions.repository';

const PATIENT_A_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_B_ID = '11111111-1111-4111-8111-111111111112';
const DOCTOR_A_ID = '22222222-2222-4222-8222-222222222221';
const DOCTOR_B_ID = '22222222-2222-4222-8222-222222222222';
const DIRECTOR_ID = '22222222-2222-4222-8222-222222222223';
const GRANT_ADMIN_ID = '22222222-2222-4222-8222-222222222224';
const DEPT_CARDIO_ID = '33333333-3333-4333-8333-333333333331';
const DEPT_NEURO_ID = '33333333-3333-4333-8333-333333333332';

function makeCreateDto(overrides: Partial<CreatePatientClinicalEvolutionDTO> = {}): CreatePatientClinicalEvolutionDTO {
    return {
        consultationType: 'consultation',
        departmentId: DEPT_CARDIO_ID,
        occurredAt: new Date('2026-12-16T10:00:00.000Z'),
        chiefComplaint: 'Dor torácica leve aos esforços',
        subjective: 'Paciente refere desconforto retroesternal há 2 dias.',
        objective: 'PA 130x80 mmHg, FC 76 bpm, ausculta cardíaca sem sopros.',
        assessment: 'Dor torácica a esclarecer.',
        plan: 'Solicitado ECG e troponina; retorno com resultados.',
        diagnoses: [{ code: 'R07.4', description: 'Dor torácica não especificada', isPrimary: true }],
        vitalSigns: {
            systolicBp: 130,
            diastolicBp: 80,
            heartRate: 76,
            respiratoryRate: null,
            temperatureCelsius: null,
            oxygenSaturation: 98,
            weightKg: null,
            heightCm: null,
            capillaryGlucoseMgDl: null,
        },
        ...overrides,
    };
}

describe('[UNIT TEST]: Módulo de Pacientes - PatientClinicalEvolutionsService', () => {
    let evolutionsRepo: InMemoryPatientClinicalEvolutionsRepository;
    let grantsRepo: InMemoryPatientClinicalEvolutionGrantsRepository;
    let auditLogsRepo: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let departmentIdsByUser: Map<string, string[]>;
    let departmentsById: Map<string, Department>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string; isActive?: boolean }>;
    let patientsById: Map<string, Patient>;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let viewDedupeCache: IPatientViewDedupeCache;
    let service: PatientClinicalEvolutionsService;

    beforeEach(() => {
        evolutionsRepo = new InMemoryPatientClinicalEvolutionsRepository();
        grantsRepo = new InMemoryPatientClinicalEvolutionGrantsRepository();
        auditLogsRepo = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepo);

        permissionsByUser = new Map<string, string[]>([
            [DOCTOR_A_ID, ['patients:show', 'clinical-evolutions:show', 'clinical-evolutions:create', 'clinical-evolutions:update', 'clinical-evolutions:delete']],
            [DOCTOR_B_ID, ['patients:show', 'clinical-evolutions:show', 'clinical-evolutions:create', 'clinical-evolutions:update', 'clinical-evolutions:delete']],
            [DIRECTOR_ID, ['patients:show', 'clinical-evolutions:show-all', 'clinical-evolutions:create', 'clinical-evolutions:update-all', 'clinical-evolutions:delete-all']],
            [GRANT_ADMIN_ID, ['patients:show', 'clinical-evolutions:grants-manage']],
        ]);

        departmentIdsByUser = new Map<string, string[]>([
            [DOCTOR_A_ID, [DEPT_CARDIO_ID, DEPT_NEURO_ID]],
            [DOCTOR_B_ID, [DEPT_NEURO_ID]],
            [DIRECTOR_ID, []],
            [GRANT_ADMIN_ID, []],
        ]);

        const now = new Date();
        departmentsById = new Map<string, Department>([
            [DEPT_CARDIO_ID, { id: DEPT_CARDIO_ID, name: 'Cardiologia', description: null, createdById: null, updatedById: null, createdAt: now, updatedAt: now }],
            [DEPT_NEURO_ID, { id: DEPT_NEURO_ID, name: 'Neurologia', description: null, createdById: null, updatedById: null, createdAt: now, updatedAt: now }],
        ]);

        usersById = new Map([
            [DOCTOR_A_ID, { id: DOCTOR_A_ID, firstName: 'Ana', lastName: 'Cardoso' }],
            [DOCTOR_B_ID, { id: DOCTOR_B_ID, firstName: 'Bruno', lastName: 'Mendes' }],
            [DIRECTOR_ID, { id: DIRECTOR_ID, firstName: 'Carlos', lastName: 'Diretor' }],
            [GRANT_ADMIN_ID, { id: GRANT_ADMIN_ID, firstName: 'Helena', lastName: 'Gestora' }],
        ]);

        patientsById = new Map([
            [PATIENT_A_ID, { id: PATIENT_A_ID, fullName: 'Maria Silva', socialName: null } as Patient],
            [PATIENT_B_ID, { id: PATIENT_B_ID, fullName: 'João Santos', socialName: 'João' } as Patient],
        ]);

        grantsRepo.userNames = new Map([
            [DOCTOR_A_ID, 'Ana Cardoso'],
            [DOCTOR_B_ID, 'Bruno Mendes'],
            [DIRECTOR_ID, 'Carlos Diretor'],
            [GRANT_ADMIN_ID, 'Helena Gestora'],
        ]);
        grantsRepo.departmentNames = new Map([
            [DEPT_CARDIO_ID, 'Cardiologia'],
            [DEPT_NEURO_ID, 'Neurologia'],
        ]);
        grantsRepo.patientNames = new Map([
            [PATIENT_A_ID, 'Maria Silva'],
            [PATIENT_B_ID, 'João'],
        ]);

        const patientsRepo = {
            findById: vi.fn(async (id: string) => patientsById.get(id) ?? null),
            findByIdForUpdate: vi.fn(async (id: string) => patientsById.get(id) ?? null),
        } as unknown as IPatientsRepository;

        const permissionsProvider = {
            getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []),
        } as unknown as IUserPermissionsProvider;

        const userDepartmentsRepo: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId' | 'getDepartmentsByUserId'> = {
            getDepartmentsIdsByUserId: vi.fn(async (userId: string) => departmentIdsByUser.get(userId) ?? []),
            getDepartmentsByUserId: vi.fn(async (userId: string) =>
                (departmentIdsByUser.get(userId) ?? []).map((id) => departmentsById.get(id)).filter((d): d is Department => Boolean(d)),
            ),
        };

        const departmentsRepo = {
            findById: vi.fn(async (id: string) => departmentsById.get(id) ?? null),
            listSummary: vi.fn(async (): Promise<DepartmentSummary[]> =>
                [...departmentsById.values()].map((d) => ({ id: d.id, name: d.name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
            ),
        } as unknown as Pick<IDepartmentsRepository, 'findById' | 'listSummary'>;

        const usersRepo: Pick<IUsersRepository, 'findById'> = {
            findById: vi.fn(async (id: string) => (usersById.get(id) as unknown as Awaited<ReturnType<IUsersRepository['findById']>>) ?? null),
        };

        timelineRecorder = { record: vi.fn().mockResolvedValue(undefined) };
        viewDedupeCache = {
            set: vi.fn<IPatientViewDedupeCache['set']>().mockResolvedValue('OK'),
        };

        service = new PatientClinicalEvolutionsService(
            evolutionsRepo,
            patientsRepo,
            permissionsProvider,
            userDepartmentsRepo,
            departmentsRepo,
            auditLogsService,
            viewDedupeCache,
            timelineRecorder as unknown as IPatientTimelineRecorder,
            usersRepo,
            grantsRepo,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('create: deve criar evolução SOAP, registrar timeline clínica e auditar sem vazar texto clínico em metadata', async () => {
        const created = await service.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);

        expect(created.patientId).toBe(PATIENT_A_ID);
        expect(created.author).toEqual({ id: DOCTOR_A_ID, name: 'Ana Cardoso' });
        expect(created.department).toEqual({ id: DEPT_CARDIO_ID, name: 'Cardiologia' });
        expect(timelineRecorder.record).toHaveBeenCalledWith(
            expect.objectContaining({
                patientId: PATIENT_A_ID,
                category: 'clinical',
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.CLINICAL_EVOLUTION_CREATED,
                entityType: 'patient_clinical_evolution',
                entityId: created.id,
            }),
            expect.anything(),
        );
        expect(auditLogsRepo.items).toHaveLength(1);
        expect(auditLogsRepo.items[0].action).toBe(AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_CREATED);
        expect(auditLogsRepo.items[0].metadata).toEqual({
            consultationType: 'consultation',
            departmentId: DEPT_CARDIO_ID,
            diagnosesCount: 1,
            hasVitalSigns: true,
        });
    });

    it('SEGURANÇA (anti-spoofing de departamento): deve bloquear criação vinculada a departamento do qual o profissional não faz parte', async () => {
        departmentIdsByUser.set(DOCTOR_A_ID, [DEPT_CARDIO_ID]);
        await expect(service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_NEURO_ID }), DOCTOR_A_ID)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Você só pode vincular evoluções clínicas a departamentos dos quais faz parte.',
        });
        expect(evolutionsRepo.items).toHaveLength(0);
        expect(auditLogsRepo.items[0]?.action).toBe(AUDIT_ACTIONS.ACCESS_DENIED);
    });

    it('RBAC (escopos own / department / all): deve isolar listByPatient e show conforme permissão do profissional', async () => {
        permissionsByUser.set(DOCTOR_B_ID, [
            'patients:show',
            'clinical-evolutions:show-department',
            'clinical-evolutions:create',
            'clinical-evolutions:update',
            'clinical-evolutions:delete',
        ]);
        departmentIdsByUser.set(DOCTOR_B_ID, [DEPT_CARDIO_ID]);

        const evCardioA = await service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_CARDIO_ID }), DOCTOR_A_ID);
        const evNeuroDirector = await service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_NEURO_ID }), DIRECTOR_ID);

        const listOwnA = await service.listByPatient(PATIENT_A_ID, DOCTOR_A_ID, 20);
        expect(listOwnA.meta.visibilityScope).toBe('own');
        expect(listOwnA.evolutions.map((e) => e.id)).toEqual([evCardioA.id]);

        await expect(service.show(PATIENT_A_ID, evNeuroDirector.id, DOCTOR_A_ID)).rejects.toMatchObject({ statusCode: 403 });

        const listDeptB = await service.listByPatient(PATIENT_A_ID, DOCTOR_B_ID, 20);
        expect(listDeptB.meta.visibilityScope).toBe('department');
        expect(listDeptB.evolutions.map((e) => e.id)).toEqual([evCardioA.id]);

        await expect(service.show(PATIENT_A_ID, evCardioA.id, DOCTOR_B_ID)).resolves.toMatchObject({ id: evCardioA.id });
        await expect(service.show(PATIENT_A_ID, evNeuroDirector.id, DOCTOR_B_ID)).rejects.toMatchObject({ statusCode: 403 });

        const listAllDirector = await service.listByPatient(PATIENT_A_ID, DIRECTOR_ID, 20);
        expect(listAllDirector.meta.visibilityScope).toBe('all');
        expect(listAllDirector.evolutions).toHaveLength(2);
    });

    it('CONCESSÕES (criação, listagem, escopo por paciente vs global, expiração e revogação): deve aplicar acesso somente leitura corretamente', async () => {
        vi.useFakeTimers();
        const baseTime = new Date('2026-12-16T12:00:00.000Z');
        vi.setSystemTime(baseTime);

        const evPatientA = await service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_NEURO_ID }), DOCTOR_A_ID);
        const evPatientB = await service.create(PATIENT_B_ID, makeCreateDto({ departmentId: DEPT_CARDIO_ID }), DOCTOR_A_ID);

        await expect(
            service.createGrant(
                {
                    granteeUserId: DOCTOR_B_ID,
                    patientId: PATIENT_A_ID,
                    targetType: 'author',
                    targetAuthorId: DOCTOR_A_ID,
                    targetDepartmentId: null,
                    expiresAt: null,
                    reason: 'Sem permissão',
                },
                DOCTOR_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });

        const patientGrant = await service.createGrant(
            {
                granteeUserId: DOCTOR_B_ID,
                patientId: PATIENT_A_ID,
                targetType: 'author',
                targetAuthorId: DOCTOR_A_ID,
                targetDepartmentId: null,
                expiresAt: new Date(baseTime.getTime() + 2 * 60 * 60 * 1000),
                reason: 'Interconsulta no paciente A',
            },
            GRANT_ADMIN_ID,
        );

        expect(patientGrant.scopeType).toBe('patient');
        expect(patientGrant.patient).toEqual({ id: PATIENT_A_ID, displayName: 'Maria Silva' });

        const listA = await service.listByPatient(PATIENT_A_ID, DOCTOR_B_ID, 20);
        expect(listA.meta.hasActiveGrants).toBe(true);
        expect(listA.evolutions.map((e) => e.id)).toEqual([evPatientA.id]);

        const listB = await service.listByPatient(PATIENT_B_ID, DOCTOR_B_ID, 20);
        expect(listB.meta.hasActiveGrants).toBe(false);
        expect(listB.evolutions).toEqual([]);

        await expect(
            service.update(PATIENT_A_ID, evPatientA.id, { expectedUpdatedAt: evPatientA.updatedAt, plan: 'Tentativa de editar via grant de leitura.' }, DOCTOR_B_ID),
        ).rejects.toMatchObject({ statusCode: 403 });

        const globalDeptGrant = await service.createGrant(
            {
                granteeUserId: DOCTOR_B_ID,
                patientId: null,
                targetType: 'department',
                targetAuthorId: null,
                targetDepartmentId: DEPT_CARDIO_ID,
                expiresAt: null,
                reason: 'Apoio global Cardiologia',
            },
            GRANT_ADMIN_ID,
        );
        expect(globalDeptGrant.scopeType).toBe('global');

        const listBWithGlobalGrant = await service.listByPatient(PATIENT_B_ID, DOCTOR_B_ID, 20);
        expect(listBWithGlobalGrant.meta.hasActiveGrants).toBe(true);
        expect(listBWithGlobalGrant.evolutions.map((e) => e.id)).toEqual([evPatientB.id]);

        const activeGrants = await service.listGrants({ granteeUserId: DOCTOR_B_ID, includeExpired: false }, GRANT_ADMIN_ID);
        expect(activeGrants).toHaveLength(2);

        vi.setSystemTime(new Date(baseTime.getTime() + 3 * 60 * 60 * 1000));
        await expect(service.show(PATIENT_A_ID, evPatientA.id, DOCTOR_B_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.show(PATIENT_B_ID, evPatientB.id, DOCTOR_B_ID)).resolves.toMatchObject({ id: evPatientB.id });

        const withoutExpired = await service.listGrants({ granteeUserId: DOCTOR_B_ID, includeExpired: false }, GRANT_ADMIN_ID);
        expect(withoutExpired.map((g) => g.id)).toEqual([globalDeptGrant.id]);

        const withExpired = await service.listGrants({ granteeUserId: DOCTOR_B_ID, includeExpired: true }, GRANT_ADMIN_ID);
        expect(withExpired).toHaveLength(2);

        await service.revokeGrant(globalDeptGrant.id, GRANT_ADMIN_ID);
        await expect(service.show(PATIENT_B_ID, evPatientB.id, DOCTOR_B_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.revokeGrant(globalDeptGrant.id, GRANT_ADMIN_ID)).rejects.toMatchObject({ statusCode: 404 });

        expect(auditLogsRepo.items.some((log) => log.action === AUDIT_ACTIONS.CLINICAL_EVOLUTION_GRANT_CREATED)).toBe(true);
        expect(auditLogsRepo.items.some((log) => log.action === AUDIT_ACTIONS.CLINICAL_EVOLUTION_GRANT_REVOKED)).toBe(true);
    });

    it('RBAC (autoria ortogonal em update/delete): médico com show-department + update NÃO pode editar nem excluir evolução de colega', async () => {
        permissionsByUser.set(DOCTOR_B_ID, [
            'patients:show',
            'clinical-evolutions:show-department',
            'clinical-evolutions:create',
            'clinical-evolutions:update',
            'clinical-evolutions:delete',
        ]);
        departmentIdsByUser.set(DOCTOR_B_ID, [DEPT_CARDIO_ID]);

        const evCardioA = await service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_CARDIO_ID }), DOCTOR_A_ID);

        await expect(
            service.update(PATIENT_A_ID, evCardioA.id, { expectedUpdatedAt: evCardioA.updatedAt, plan: 'Tentativa indevida de edição.' }, DOCTOR_B_ID),
        ).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você só pode editar evoluções clínicas de sua própria autoria.',
        });

        await expect(service.delete(PATIENT_A_ID, evCardioA.id, DOCTOR_B_ID)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você só pode excluir evoluções clínicas de sua própria autoria.',
        });
    });

    it('SEGURANÇA (simetria de leitura em update/delete): usuário com update-all sem permissão de leitura deve receber 403', async () => {
        const evCardioA = await service.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_CARDIO_ID }), DOCTOR_A_ID);
        const misconfiguredUserId = randomUUID();
        permissionsByUser.set(misconfiguredUserId, ['patients:show', 'clinical-evolutions:update-all', 'clinical-evolutions:delete-all']);

        await expect(service.update(PATIENT_A_ID, evCardioA.id, { expectedUpdatedAt: evCardioA.updatedAt, plan: 'Sem show' }, misconfiguredUserId)).rejects.toMatchObject({
            statusCode: 403,
        });

        await expect(service.delete(PATIENT_A_ID, evCardioA.id, misconfiguredUserId)).rejects.toMatchObject({ statusCode: 403 });
    });

    it('CONCORRÊNCIA OTIMISTA: deve retornar 409 quando expectedUpdatedAt divergir e retornar no-op quando nenhum campo mudar', async () => {
        const created = await service.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);

        await expect(
            service.update(PATIENT_A_ID, created.id, { expectedUpdatedAt: new Date(created.updatedAt.getTime() - 10_000), plan: 'Plano concorrente.' }, DOCTOR_A_ID),
        ).rejects.toMatchObject({ statusCode: 409 });

        const noOp = await service.update(PATIENT_A_ID, created.id, { expectedUpdatedAt: created.updatedAt, plan: created.plan }, DOCTOR_A_ID);
        expect(noOp.updatedAt.getTime()).toBe(created.updatedAt.getTime());

        const updated = await service.update(PATIENT_A_ID, created.id, { expectedUpdatedAt: created.updatedAt, plan: 'Nova conduta confirmada.' }, DIRECTOR_ID);
        expect(updated.plan).toBe('Nova conduta confirmada.');
        expect(updated.updatedBy).toEqual({ id: DIRECTOR_ID, name: 'Carlos Diretor' });
    });

    it('delete: diretor com show-all + delete-all deve remover evolução de terceiro registrando deletedByThirdParty=true', async () => {
        const created = await service.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);
        auditLogsRepo.items = [];

        await service.delete(PATIENT_A_ID, created.id, DIRECTOR_ID);

        expect(evolutionsRepo.items).toHaveLength(0);
        expect(auditLogsRepo.items).toHaveLength(1);
        expect(auditLogsRepo.items[0]).toMatchObject({
            action: AUDIT_ACTIONS.PATIENT_CLINICAL_EVOLUTION_DELETED,
            entityId: created.id,
            metadata: expect.objectContaining({ deletedByThirdParty: true }),
        });
    });

    it('listAvailableDepartments: deve retornar todos os departamentos para show-all/update-all e apenas próprios para médico comum', async () => {
        const allForDirector = await service.listAvailableDepartments(DIRECTOR_ID);
        expect(allForDirector.map((d) => d.name)).toEqual(['Cardiologia', 'Neurologia']);

        const ownForDoctorA = await service.listAvailableDepartments(DOCTOR_A_ID);
        expect(ownForDoctorA.map((d) => d.name)).toEqual(['Cardiologia', 'Neurologia']);

        const allForGrantAdmin = await service.listAvailableDepartments(GRANT_ADMIN_ID);
        expect(allForGrantAdmin.map((d) => d.name)).toEqual(['Cardiologia', 'Neurologia']);

        const grantOnlyReaderId = randomUUID();
        permissionsByUser.set(grantOnlyReaderId, ['patients:show']);
        usersById.set(grantOnlyReaderId, { id: grantOnlyReaderId, firstName: 'Leitor', lastName: 'Concedido' });
        await expect(service.listAvailableDepartments(grantOnlyReaderId)).rejects.toMatchObject({
            statusCode: 403,
        });

        await service.createGrant(
            {
                granteeUserId: grantOnlyReaderId,
                patientId: null,
                targetType: 'department',
                targetAuthorId: null,
                targetDepartmentId: DEPT_CARDIO_ID,
                expiresAt: null,
                reason: null,
            },
            GRANT_ADMIN_ID,
        );
        const grantedForReader = await service.listAvailableDepartments(grantOnlyReaderId);
        expect(grantedForReader.map((d) => d.name)).toEqual(['Cardiologia']);
    });

    it('update: deve mesclar patch parcial de vitalSigns e rejeitar PA diastólica >= sistólica após mesclagem', async () => {
        const created = await service.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);

        const patchedWeight = await service.update(
            PATIENT_A_ID,
            created.id,
            { expectedUpdatedAt: created.updatedAt, vitalSigns: { weightKg: 72.5 } },
            DOCTOR_A_ID,
        );
        expect(patchedWeight.vitalSigns).toMatchObject({
            systolicBp: 130,
            diastolicBp: 80,
            heartRate: 76,
            weightKg: 72.5,
        });

        await expect(
            service.update(
                PATIENT_A_ID,
                created.id,
                { expectedUpdatedAt: patchedWeight.updatedAt, vitalSigns: { diastolicBp: 140 } },
                DOCTOR_A_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('delete: deve retornar 409 quando expectedUpdatedAt estiver defasado e excluir quando coincidir', async () => {
        const created = await service.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);

        await expect(
            service.delete(PATIENT_A_ID, created.id, DOCTOR_A_ID, new Date(created.updatedAt.getTime() - 10_000)),
        ).rejects.toMatchObject({ statusCode: 409 });
        expect(evolutionsRepo.items).toHaveLength(1);

        await service.delete(PATIENT_A_ID, created.id, DOCTOR_A_ID, created.updatedAt);
        expect(evolutionsRepo.items).toHaveLength(0);
    });

    it('createGrant: deve bloquear beneficiário inativo (400), substituir concessão expirada e lançar 409 em concessão ativa duplicada', async () => {
        const baseTime = new Date('2026-12-16T12:00:00.000Z');
        vi.useFakeTimers();
        vi.setSystemTime(baseTime);

        const inactiveUserId = randomUUID();
        usersById.set(inactiveUserId, { id: inactiveUserId, firstName: 'Inativo', lastName: 'Silva', isActive: false });
        await expect(
            service.createGrant(
                {
                    granteeUserId: inactiveUserId,
                    patientId: PATIENT_A_ID,
                    targetType: 'author',
                    targetAuthorId: DOCTOR_A_ID,
                    targetDepartmentId: null,
                    expiresAt: null,
                    reason: null,
                },
                GRANT_ADMIN_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });

        const firstGrant = await service.createGrant(
            {
                granteeUserId: DOCTOR_B_ID,
                patientId: PATIENT_A_ID,
                targetType: 'author',
                targetAuthorId: DOCTOR_A_ID,
                targetDepartmentId: null,
                expiresAt: new Date(baseTime.getTime() + 60 * 60 * 1000),
                reason: 'Primeira leitura',
            },
            GRANT_ADMIN_ID,
        );

        // Concessão ainda ativa -> 409
        await expect(
            service.createGrant(
                {
                    granteeUserId: DOCTOR_B_ID,
                    patientId: PATIENT_A_ID,
                    targetType: 'author',
                    targetAuthorId: DOCTOR_A_ID,
                    targetDepartmentId: null,
                    expiresAt: null,
                    reason: null,
                },
                GRANT_ADMIN_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409 });

        // Avança após expiração -> nova concessão substitui a expirada
        vi.setSystemTime(new Date(baseTime.getTime() + 2 * 60 * 60 * 1000));
        const renewed = await service.createGrant(
            {
                granteeUserId: DOCTOR_B_ID,
                patientId: PATIENT_A_ID,
                targetType: 'author',
                targetAuthorId: DOCTOR_A_ID,
                targetDepartmentId: null,
                expiresAt: new Date(baseTime.getTime() + 5 * 60 * 60 * 1000),
                reason: 'Renovação após expiração',
            },
            GRANT_ADMIN_ID,
        );
        expect(renewed.id).not.toBe(firstGrant.id);
        expect(grantsRepo.items).toHaveLength(1);
    });

    describe('Regra de atendimento em andamento (in_progress) e bypass fora do atendimento', () => {
        it('deve bloquear criação de evolução (403 EVOLUTION_REQUIRES_IN_PROGRESS_ATTENDANCE) sem atendimento in_progress e sem bypass', async () => {
            const attendanceChecker = {
                hasInProgressForPatientAndProfessional: vi.fn().mockResolvedValue(false),
            };
            const guardedService = new PatientClinicalEvolutionsService(
                evolutionsRepo,
                {
                    findById: vi.fn(async (id: string) => patientsById.get(id) ?? null),
                    findByIdForUpdate: vi.fn(async (id: string) => patientsById.get(id) ?? null),
                } as unknown as IPatientsRepository,
                { getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []) } as unknown as IUserPermissionsProvider,
                {
                    getDepartmentsIdsByUserId: vi.fn(async (userId: string) => departmentIdsByUser.get(userId) ?? []),
                    getDepartmentsByUserId: vi.fn(async () => []),
                },
                { findById: vi.fn(async (id: string) => departmentsById.get(id) ?? null), listSummary: vi.fn(async () => []) } as unknown as Pick<
                    IDepartmentsRepository,
                    'findById' | 'listSummary'
                >,
                auditLogsService,
                viewDedupeCache,
                timelineRecorder as unknown as IPatientTimelineRecorder,
                undefined,
                grantsRepo,
                undefined,
                undefined,
                attendanceChecker,
            );

            await expect(guardedService.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID)).rejects.toMatchObject({
                statusCode: 403,
                code: 'EVOLUTION_REQUIRES_IN_PROGRESS_ATTENDANCE',
            });
            expect(auditLogsRepo.items.some((a) => a.action === AUDIT_ACTIONS.ACCESS_DENIED && a.metadata?.reason === 'patient_not_in_progress_attendance')).toBe(true);
            expect(await guardedService.getAttendanceStatus(PATIENT_A_ID, DOCTOR_A_ID)).toEqual({
                isInProgress: false,
                canCreateOutsideAttendance: false,
                canCreateNow: false,
            });

            // Quando o paciente entra Em Atendimento para aquele profissional -> permitido
            attendanceChecker.hasInProgressForPatientAndProfessional.mockResolvedValue(true);
            expect(await guardedService.getAttendanceStatus(PATIENT_A_ID, DOCTOR_A_ID)).toEqual({
                isInProgress: true,
                canCreateOutsideAttendance: false,
                canCreateNow: true,
            });
            const created = await guardedService.create(PATIENT_A_ID, makeCreateDto(), DOCTOR_A_ID);
            expect(created.id).toBeDefined();

            // Com permissão clinical-evolutions:create-outside-attendance -> permitido mesmo sem atendimento in_progress
            attendanceChecker.hasInProgressForPatientAndProfessional.mockResolvedValue(false);
            permissionsByUser.set(DOCTOR_B_ID, ['patients:show', 'clinical-evolutions:create', 'clinical-evolutions:create-outside-attendance']);
            expect(await guardedService.getAttendanceStatus(PATIENT_A_ID, DOCTOR_B_ID)).toEqual({
                isInProgress: false,
                canCreateOutsideAttendance: true,
                canCreateNow: true,
            });
            const bypassCreated = await guardedService.create(PATIENT_A_ID, makeCreateDto({ departmentId: DEPT_NEURO_ID }), DOCTOR_B_ID);
            expect(bypassCreated.author?.id).toBe(DOCTOR_B_ID);
        });
    });
});
