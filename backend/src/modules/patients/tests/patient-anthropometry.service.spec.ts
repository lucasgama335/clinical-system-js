import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPatientAnthropometrySchema } from '../anthropometry/patient-anthropometry.schemas';
import { PatientAnthropometryService } from '../anthropometry/patient-anthropometry.service';
import { IPatientsRepository } from '../registration/patients.repository';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { Patient } from '../registration/patients.types';
import { IPatientTimelineRecorder } from '../timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { InMemoryPatientAnthropometryRepository } from './repositories/in-memory-patient-anthropometry.repository';

const PATIENT_A_ID = '11111111-1111-4111-8111-111111111111';
const NUTRITIONIST_ID = '22222222-2222-4222-8222-222222222221';
const TRAINER_ID = '22222222-2222-4222-8222-222222222223';
const READONLY_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '22222222-2222-4222-8222-222222222229';

describe('[UNIT TEST]: Módulo de Pacientes - PatientAnthropometryService', () => {
    let anthropometryRepo: InMemoryPatientAnthropometryRepository;
    let auditLogsRepo: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let patientsById: Map<string, Patient>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string }>;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let viewDedupeCache: IPatientViewDedupeCache;
    let service: PatientAnthropometryService;

    beforeEach(() => {
        anthropometryRepo = new InMemoryPatientAnthropometryRepository();
        auditLogsRepo = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepo);

        permissionsByUser = new Map([
            [NUTRITIONIST_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
            [TRAINER_ID, ['patients:show', 'medical-records:show', 'medical-records:update']],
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
            [NUTRITIONIST_ID, { id: NUTRITIONIST_ID, firstName: 'Dra. Marina', lastName: 'Alves' }],
            [TRAINER_ID, { id: TRAINER_ID, firstName: 'Prof. Lucas', lastName: 'Rocha' }],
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

        service = new PatientAnthropometryService(
            anthropometryRepo,
            patientsRepo,
            userPermissionsProvider,
            auditLogsService,
            viewDedupeCache,
            timelineRecorder as unknown as IPatientTimelineRecorder,
            usersRepo,
        );
    });

    it('deve criar múltiplas avaliações antropométricas e listar em ordem decrescente de data', async () => {
        expect(await service.list(PATIENT_A_ID, READONLY_ID)).toEqual([]);

        const first = await service.create(
            PATIENT_A_ID,
            createPatientAnthropometrySchema.parse({
                title: 'Avaliação Inicial',
                recordedAt: '2026-11-01T09:00:00.000Z',
                measurements: {
                    weightKg: 72.5,
                    heightCm: 165,
                    circumferences: { waistCm: 80, hipCm: 102 },
                    skinfolds: { protocol: 'pollock_3', tricepsMm: 18, suprailiacMm: 16, thighMm: 22 },
                },
                notes: 'Objetivo: redução de gordura corporal.',
            }),
            NUTRITIONIST_ID,
        );

        const second = await service.create(
            PATIENT_A_ID,
            createPatientAnthropometrySchema.parse({
                title: 'Reavaliação 30 dias',
                recordedAt: '2026-12-01T09:00:00.000Z',
                measurements: {
                    weightKg: 69.8,
                    heightCm: 165,
                    circumferences: { waistCm: 76, hipCm: 100 },
                    bioimpedance: { bodyFatPercent: 25.4, muscleMassKg: 27.2 },
                },
            }),
            TRAINER_ID,
        );

        expect(first.title).toBe('Avaliação Inicial');
        expect(first.measurements.skinfolds.protocol).toBe('pollock_3');

        const listed = await service.list(PATIENT_A_ID, READONLY_ID);
        expect(listed).toHaveLength(2);
        expect(listed[0].id).toBe(second.id);
        expect(listed[1].id).toBe(first.id);

        expect(timelineRecorder.record).toHaveBeenCalledWith(
            expect.objectContaining({
                patientId: PATIENT_A_ID,
                category: 'clinical',
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_ANTHROPOMETRY_CREATED,
            }),
            expect.anything(),
        );
        expect(auditLogsRepo.items.filter((l) => l.action === AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_CREATED)).toHaveLength(2);
    });

    it('deve atualizar avaliação existente e restringir exclusão ao criador ou administrador', async () => {
        const created = await service.create(
            PATIENT_A_ID,
            createPatientAnthropometrySchema.parse({
                measurements: { weightKg: 80, heightCm: 175 },
            }),
            NUTRITIONIST_ID,
        );

        const updated = await service.update(
            PATIENT_A_ID,
            created.id,
            createPatientAnthropometrySchema.parse({
                title: 'Avaliação Revisada',
                measurements: { weightKg: 79.2, heightCm: 175 },
                notes: 'Ajustado peso após calibração.',
            }),
            TRAINER_ID,
        );
        expect(updated.title).toBe('Avaliação Revisada');
        expect(updated.measurements.weightKg).toBe(79.2);
        expect(updated.updatedBy?.name).toBe('Prof. Lucas Rocha');

        await expect(service.delete(PATIENT_A_ID, created.id, TRAINER_ID)).rejects.toMatchObject({ statusCode: 403 });

        await service.delete(PATIENT_A_ID, created.id, ADMIN_ID);
        expect(await service.list(PATIENT_A_ID, ADMIN_ID)).toEqual([]);
        expect(auditLogsRepo.items.some((l) => l.action === AUDIT_ACTIONS.PATIENT_ANTHROPOMETRY_DELETED)).toBe(true);
    });

    it('deve bloquear escrita sem medical-records:update e rejeitar avaliação vazia ou fora da faixa fisiológica', async () => {
        const validDto = createPatientAnthropometrySchema.parse({
            measurements: { weightKg: 70 },
        });
        await expect(service.create(PATIENT_A_ID, validDto, READONLY_ID)).rejects.toMatchObject({ statusCode: 403 });

        const emptyResult = createPatientAnthropometrySchema.safeParse({
            measurements: {},
        });
        expect(emptyResult.success).toBe(false);

        const outOfRangeResult = createPatientAnthropometrySchema.safeParse({
            measurements: { weightKg: 999 },
        });
        expect(outOfRangeResult.success).toBe(false);
    });

    it('deve usar nome padrão do profissional quando o usuário ator não é encontrado no cadastro', async () => {
        const UNKNOWN_ACTOR_ID = '22222222-2222-4222-8222-2222222222ff';
        permissionsByUser.set(UNKNOWN_ACTOR_ID, ['patients:show', 'medical-records:show', 'medical-records:update']);

        const created = await service.create(
            PATIENT_A_ID,
            createPatientAnthropometrySchema.parse({
                measurements: { weightKg: 70, heightCm: 170 },
            }),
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
            createPatientAnthropometrySchema.parse({
                measurements: { weightKg: 69.5, heightCm: 170 },
            }),
            UNKNOWN_ACTOR_ID,
        );

        expect(updated.updatedBy?.name).toBe('Profissional da equipe');
    });
});
