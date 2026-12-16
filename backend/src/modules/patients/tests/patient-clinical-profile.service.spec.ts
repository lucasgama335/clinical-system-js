import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientClinicalProfileService } from '../clinical-profile/patient-clinical-profile.service';
import { PatientTimelineService } from '../timeline/patient-timeline.service';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { UpsertPatientClinicalProfileDTO } from '../clinical-profile/patient-clinical-profile.schemas';
import { ClinicalAllergyItem, ClinicalMedicationItem } from '../clinical-profile/patient-clinical-profile.types';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { makeCreatePatientPersistence } from './factories/patients.factory';
import { InMemoryPatientClinicalProfileRepository } from './repositories/in-memory-patient-clinical-profile.repository';
import { InMemoryPatientTimelineRepository } from './repositories/in-memory-patient-timeline.repository';
import { InMemoryPatientsRepository } from './repositories/in-memory-patients.repository';

const OTHER_ACTOR_ID = '22222222-2222-4222-8222-222222222222';

function makeUpsertClinicalProfileDTO(overrides: Partial<UpsertPatientClinicalProfileDTO> = {}): UpsertPatientClinicalProfileDTO {
    return {
        expectedUpdatedAt: null,
        bloodType: null,
        hasKnownAllergies: null,
        allergies: [],
        clinicalAlerts: null,
        chronicConditions: [],
        continuousMedications: [],
        pastSurgeries: [],
        familyHistory: null,
        smokingStatus: null,
        alcoholUse: null,
        physicalActivity: null,
        generalClinicalNotes: null,
        ...overrides,
    };
}

describe('[UNIT TEST]: Perfil Clínico Fixo - Service', () => {
    let clinicalProfileRepository: InMemoryPatientClinicalProfileRepository;
    let patientsRepository: InMemoryPatientsRepository;
    let timelineRepository: InMemoryPatientTimelineRepository;
    let usersRepository: InMemoryUsersRepository;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let timelineService: PatientTimelineService;
    let service: PatientClinicalProfileService;
    let doctorId: string;

    beforeEach(async () => {
        clinicalProfileRepository = new InMemoryPatientClinicalProfileRepository();
        patientsRepository = new InMemoryPatientsRepository();
        timelineRepository = new InMemoryPatientTimelineRepository();
        usersRepository = new InMemoryUsersRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);

        const doctor = await usersRepository.create(makeCreateUser({ firstName: 'Dra. Helena', lastName: 'Ferreira' }));
        doctorId = doctor.id;
        clinicalProfileRepository.actorNamesById.set(doctorId, 'Dra. Helena Ferreira');

        const mockPermissionsProvider: IUserPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue(['patients:show', 'medical-records:show']),
            invalidatePermissions: vi.fn(),
            invalidatePermissionsForUsers: vi.fn(),
            getAffectedUserIdsByDepartment: vi.fn(),
            getAffectedUserIdsByPermission: vi.fn(),
            invalidatePermissionsByDepartment: vi.fn(),
            invalidatePermissionsByPermission: vi.fn(),
        };

        timelineService = new PatientTimelineService(timelineRepository, patientsRepository, mockPermissionsProvider, auditLogsService, undefined, usersRepository);

        service = new PatientClinicalProfileService(clinicalProfileRepository, patientsRepository, auditLogsService, undefined, timelineService, usersRepository);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('[security]: fail-closed para actorId vazio', () => {
        it('deve lançar AppError 401 quando actorId vier vazio em show ou upsert', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            await expect(service.show(patient.id, '')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
            await expect(service.upsert(patient.id, makeUpsertClinicalProfileDTO(), '   ')).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });
        });
    });

    describe('[method]: #show', () => {
        it('deve lançar 404 sem gravar auditoria quando o paciente não existir', async () => {
            await expect(service.show(crypto.randomUUID(), doctorId)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('deve retornar visão vazia (exists: false) quando o perfil ainda não foi preenchido e auditar hasProfile: false', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            const view = await service.show(patient.id, doctorId);

            expect(view).toEqual({
                id: null,
                patientId: patient.id,
                exists: false,
                bloodType: null,
                hasKnownAllergies: null,
                allergies: [],
                clinicalAlerts: null,
                chronicConditions: [],
                continuousMedications: [],
                pastSurgeries: [],
                familyHistory: null,
                smokingStatus: null,
                alcoholUse: null,
                physicalActivity: null,
                generalClinicalNotes: null,
                updatedById: null,
                updatedByName: null,
                createdAt: null,
                updatedAt: null,
            });

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: doctorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_PROFILE_VIEWED,
                entityType: 'patient_clinical_profile',
                entityId: patient.id,
                subjectId: patient.id,
                metadata: { hasProfile: false },
            });
        });

        it('deve retornar o perfil preenchido com updatedByName, preservar snapshot após exclusão do autor, deduplicar auditoria por 30s e operar fail-open', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const seenKeys = new Set<string>();
            const dedupeCache: IPatientViewDedupeCache = {
                set: vi.fn(async (key: string) => {
                    if (seenKeys.has(key)) return null;
                    seenKeys.add(key);
                    return 'OK' as const;
                }),
            };

            const serviceWithDedupe = new PatientClinicalProfileService(
                clinicalProfileRepository,
                patientsRepository,
                auditLogsService,
                dedupeCache,
                timelineService,
                usersRepository,
            );

            const saved = await serviceWithDedupe.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    bloodType: 'AB+',
                    hasKnownAllergies: false,
                }),
                doctorId,
            );
            auditLogsRepository.items = [];

            const firstView = await serviceWithDedupe.show(patient.id, doctorId);
            expect(firstView.exists).toBe(true);
            expect(firstView.id).toBe(saved.id);
            expect(firstView.bloodType).toBe('AB+');
            expect(firstView.updatedByName).toBe('Dra. Helena Ferreira');
            expect(dedupeCache.set).toHaveBeenCalledWith(`audit:patient-clinical-profile-viewed:${doctorId}:${patient.id}`, '1', 'EX', 30, 'NX');
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: doctorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_PROFILE_VIEWED,
                entityId: saved.id,
                subjectId: patient.id,
                metadata: { hasProfile: true },
            });

            // 2ª visualização dentro de 30s pelo mesmo ator é suprimida
            await serviceWithDedupe.show(patient.id, doctorId);
            expect(auditLogsRepository.items).toHaveLength(1);

            // Simula exclusão da conta da médica (ON DELETE SET NULL) -> snapshot histórico preservado
            clinicalProfileRepository.items[0].updatedById = null;
            clinicalProfileRepository.actorNamesById.delete(doctorId);

            const afterDoctorRemoval = await serviceWithDedupe.show(patient.id, OTHER_ACTOR_ID);
            expect(afterDoctorRemoval.updatedByName).toBe('Dra. Helena Ferreira');
            expect(auditLogsRepository.items).toHaveLength(2);

            // Falha no Redis -> fail-open grava auditoria
            vi.mocked(dedupeCache.set).mockRejectedValueOnce(new Error('Redis offline'));
            await serviceWithDedupe.show(patient.id, doctorId);
            expect(auditLogsRepository.items).toHaveLength(3);
        });
    });

    describe('[method]: #upsert', () => {
        it('deve lançar 404 para paciente inexistente (sem consultar usersRepository) e 400 na validação defensiva de alergias', async () => {
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            await expect(service.upsert(crypto.randomUUID(), makeUpsertClinicalProfileDTO({ bloodType: 'O+' }), doctorId)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(spyFindUser).not.toHaveBeenCalled();

            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            await expect(service.upsert(patient.id, makeUpsertClinicalProfileDTO({ hasKnownAllergies: true, allergies: [] }), doctorId)).rejects.toMatchObject({
                statusCode: 400,
                message: 'Informe ao menos uma alergia quando o paciente possuir alergias conhecidas.',
            });

            await expect(
                service.upsert(
                    patient.id,
                    makeUpsertClinicalProfileDTO({
                        hasKnownAllergies: null,
                        allergies: [{ substance: 'Dipirona', category: 'medication', reaction: null, severity: 'mild' }],
                    }),
                    doctorId,
                ),
            ).rejects.toMatchObject({
                statusCode: 400,
                message: 'Confirme o status de alergias como "Possui alergias conhecidas" ao informar itens.',
            });
            expect(spyFindUser).not.toHaveBeenCalled();
        });

        it('🔒 LGPD / SIGILO CLÍNICO: criação inicial deve persistir snapshot updatedByName, gravar timeline com visibility clinical sem vazar dados de saúde e auditar apenas nomes de campos', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            const saved = await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: null,
                    bloodType: 'O-',
                    hasKnownAllergies: true,
                    allergies: [
                        {
                            substance: 'Penicilina',
                            category: 'medication',
                            reaction: 'Anafilaxia grave',
                            severity: 'severe',
                        },
                    ],
                    clinicalAlerts: 'Portador de marcapasso definitivo',
                }),
                doctorId,
            );

            expect(saved.exists).toBe(true);
            expect(saved.id).toBeTypeOf('string');
            expect(saved.updatedById).toBe(doctorId);
            expect(saved.updatedByName).toBe('Dra. Helena Ferreira');
            expect(clinicalProfileRepository.items[0].updatedByName).toBe('Dra. Helena Ferreira');

            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0]).toMatchObject({
                patientId: patient.id,
                actorId: doctorId,
                actorName: 'Dra. Helena Ferreira',
                category: 'clinical',
                visibility: 'clinical',
                action: PATIENT_TIMELINE_ACTIONS.CLINICAL_PROFILE_UPDATED,
                title: 'Perfil clínico preenchido',
                summary: 'Seções preenchidas: Tipo sanguíneo, Alergias, Alertas clínicos.',
                entityType: 'patient_clinical_profile',
                entityId: saved.id,
                metadata: {
                    isInitialCreation: true,
                    changedFields: ['bloodType', 'hasKnownAllergies', 'allergies', 'clinicalAlerts'],
                },
            });
            expect(timelineRepository.items[0].summary).not.toContain('Penicilina');
            expect(timelineRepository.items[0].summary).not.toContain('Anafilaxia');
            expect(timelineRepository.items[0].summary).not.toContain('marcapasso');

            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: doctorId,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_PROFILE_UPDATED,
                entityType: 'patient_clinical_profile',
                entityId: saved.id,
                subjectId: patient.id,
                metadata: {
                    isInitialCreation: true,
                    changedFields: ['bloodType', 'hasKnownAllergies', 'allergies', 'clinicalAlerts'],
                },
            });
        });

        it('POSTGRESQL JSONB: comparação estrutural profunda deve ignorar reordenação de chaves do jsonb na idempotência e no cálculo de changedFields', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const allergy: ClinicalAllergyItem = {
                substance: 'Dipirona',
                category: 'medication',
                reaction: 'Urticária',
                severity: 'moderate',
            };
            const medication: ClinicalMedicationItem = {
                name: 'Losartana',
                dosage: '50 mg',
                frequency: '1x/dia',
                notes: null,
            };

            const initial = await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: null,
                    bloodType: 'O+',
                    hasKnownAllergies: true,
                    allergies: [allergy],
                    continuousMedications: [medication],
                }),
                doctorId,
            );

            // Simula a reordenação real das chaves que o PostgreSQL jsonb faz ao retornar objetos do disco
            clinicalProfileRepository.items[0].allergies = [
                {
                    category: 'medication',
                    reaction: 'Urticária',
                    severity: 'moderate',
                    substance: 'Dipirona',
                },
            ];
            clinicalProfileRepository.items[0].continuousMedications = [
                {
                    dosage: '50 mg',
                    frequency: '1x/dia',
                    name: 'Losartana',
                    notes: null,
                },
            ];

            timelineRepository.items = [];
            auditLogsRepository.items = [];
            const spyUpdate = vi.spyOn(clinicalProfileRepository, 'update');
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            // 1. Reenvio com conteúdo igual (chaves na ordem do Zod) -> idempotente, sem update/timeline/audit/users
            await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: initial.updatedAt,
                    bloodType: 'O+',
                    hasKnownAllergies: true,
                    allergies: [allergy],
                    continuousMedications: [medication],
                }),
                doctorId,
            );
            expect(spyUpdate).not.toHaveBeenCalled();
            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items).toHaveLength(0);
            expect(auditLogsRepository.items).toHaveLength(0);

            // 2. Alterando apenas bloodType -> changedFields deve conter SOMENTE ['bloodType']
            await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: initial.updatedAt,
                    bloodType: 'O-',
                    hasKnownAllergies: true,
                    allergies: [allergy],
                    continuousMedications: [medication],
                }),
                doctorId,
            );

            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0].summary).toBe('Seções atualizadas: Tipo sanguíneo.');
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0].metadata).toEqual({
                isInitialCreation: false,
                changedFields: ['bloodType'],
            });
        });

        it('deve rejeitar allergies preenchido com hasKnownAllergies false (400) e resumir corretamente alterações acima de 4 seções', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            const initial = await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: null,
                    bloodType: 'A+',
                }),
                doctorId,
            );
            timelineRepository.items = [];
            auditLogsRepository.items = [];

            await expect(
                service.upsert(
                    patient.id,
                    makeUpsertClinicalProfileDTO({
                        expectedUpdatedAt: initial.updatedAt,
                        hasKnownAllergies: false,
                        allergies: [{ substance: 'Resíduo', category: 'other', reaction: null, severity: 'mild' }],
                    }),
                    doctorId,
                ),
            ).rejects.toMatchObject({
                statusCode: 400,
            });

            const updated = await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: initial.updatedAt,
                    bloodType: 'A+',
                    hasKnownAllergies: false,
                    allergies: [],
                    clinicalAlerts: 'Risco de queda',
                    chronicConditions: [{ name: 'Diabetes tipo 2', diagnosedYear: 2020, status: 'controlled', notes: null }],
                    continuousMedications: [{ name: 'Metformina', dosage: '850 mg', frequency: '2x/dia', notes: null }],
                    smokingStatus: 'never',
                    alcoholUse: 'none',
                }),
                doctorId,
            );

            expect(updated.hasKnownAllergies).toBe(false);
            expect(updated.allergies).toEqual([]);
            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0].title).toBe('Perfil clínico atualizado');
            expect(timelineRepository.items[0].summary).toBe(
                'Seções atualizadas: Status de alergias, Alertas clínicos, Condições crônicas, Medicamentos contínuos e mais 2 seções.',
            );
            expect(timelineRepository.items[0].summary).not.toContain('Diabetes');
            expect(timelineRepository.items[0].summary).not.toContain('Metformina');
            expect(auditLogsRepository.items[0].metadata).toMatchObject({
                isInitialCreation: false,
            });
        });

        it('IDEMPOTÊNCIA & PERFORMANCE: envio vazio ou reenvio idêntico não deve gravar no banco, timeline, auditoria nem consultar usersRepository', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const spyCreate = vi.spyOn(clinicalProfileRepository, 'create');
            const spyUpdate = vi.spyOn(clinicalProfileRepository, 'update');
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            const emptyResult = await service.upsert(patient.id, makeUpsertClinicalProfileDTO(), doctorId);
            expect(emptyResult.exists).toBe(false);
            expect(spyCreate).not.toHaveBeenCalled();
            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items).toHaveLength(0);
            expect(auditLogsRepository.items).toHaveLength(0);

            const payload = makeUpsertClinicalProfileDTO({
                expectedUpdatedAt: null,
                bloodType: 'B+',
                smokingStatus: 'never',
            });
            const created = await service.upsert(patient.id, payload, doctorId);
            timelineRepository.items = [];
            auditLogsRepository.items = [];
            spyFindUser.mockClear();

            const secondResult = await service.upsert(patient.id, { ...payload, expectedUpdatedAt: created.updatedAt }, doctorId);
            expect(secondResult.id).toBe(created.id);
            expect(secondResult.updatedByName).toBe('Dra. Helena Ferreira');
            expect(spyUpdate).not.toHaveBeenCalled();
            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items).toHaveLength(0);
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('CONCORRÊNCIA OTIMISTA (anti-Lost Update): deve retornar 409 sem consultar usersRepository em criação concorrente ou timestamp defasado', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));

            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            const [resA, resB] = await Promise.allSettled([
                service.upsert(patient.id, makeUpsertClinicalProfileDTO({ expectedUpdatedAt: null, bloodType: 'O+' }), doctorId),
                service.upsert(patient.id, makeUpsertClinicalProfileDTO({ expectedUpdatedAt: null, bloodType: 'A-' }), OTHER_ACTOR_ID),
            ]);

            expect(resA.status).toBe('fulfilled');
            expect(resB.status).toBe('rejected');
            if (resB.status === 'rejected') {
                expect(resB.reason).toMatchObject({
                    statusCode: 409,
                    message: 'O perfil clínico deste paciente já foi preenchido por outro profissional enquanto você editava. Recarregue os dados e tente novamente.',
                });
            }

            const firstVersion = resA.status === 'fulfilled' ? resA.value : null;
            expect(firstVersion?.updatedAt).toBeInstanceOf(Date);
            const staleTimestamp = new Date(firstVersion!.updatedAt!);

            vi.setSystemTime(new Date('2026-12-15T15:05:00.000Z'));
            await service.upsert(
                patient.id,
                makeUpsertClinicalProfileDTO({
                    expectedUpdatedAt: staleTimestamp,
                    bloodType: 'O+',
                    smokingStatus: 'never',
                }),
                doctorId,
            );

            timelineRepository.items = [];
            auditLogsRepository.items = [];
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            await expect(
                service.upsert(
                    patient.id,
                    makeUpsertClinicalProfileDTO({
                        expectedUpdatedAt: staleTimestamp,
                        bloodType: 'O+',
                        smokingStatus: 'current',
                    }),
                    OTHER_ACTOR_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 409,
                message: 'O perfil clínico foi alterado por outro profissional enquanto você editava. Recarregue os dados e tente novamente.',
            });

            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items).toHaveLength(0);
            expect(auditLogsRepository.items).toHaveLength(0);
            expect((await clinicalProfileRepository.findByPatientId(patient.id))?.profile.smokingStatus).toBe('never');
        });

        it('TRANSACIONALIDADE: deve propagar erro e reverter o perfil clínico se timelineRecorder.record ou auditLogger.record falhar', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            const failingTimelineRecorder = {
                record: vi.fn().mockRejectedValue(new Error('Timeline write failed')),
            };
            const serviceWithFailingTimeline = new PatientClinicalProfileService(
                clinicalProfileRepository,
                patientsRepository,
                auditLogsService,
                undefined,
                failingTimelineRecorder,
                usersRepository,
            );

            await expect(serviceWithFailingTimeline.upsert(patient.id, makeUpsertClinicalProfileDTO({ expectedUpdatedAt: null, bloodType: 'O+' }), doctorId)).rejects.toThrow(
                'Timeline write failed',
            );
            expect(await clinicalProfileRepository.findByPatientId(patient.id)).toBeNull();

            const failingAuditLogger = {
                record: vi.fn().mockRejectedValue(new Error('Audit write failed')),
                recordBestEffort: vi.fn(),
            };
            const serviceWithFailingAudit = new PatientClinicalProfileService(
                clinicalProfileRepository,
                patientsRepository,
                failingAuditLogger,
                undefined,
                timelineService,
                usersRepository,
            );

            await expect(serviceWithFailingAudit.upsert(patient.id, makeUpsertClinicalProfileDTO({ expectedUpdatedAt: null, bloodType: 'A+' }), doctorId)).rejects.toThrow(
                'Audit write failed',
            );
            expect(await clinicalProfileRepository.findByPatientId(patient.id)).toBeNull();
        });
    });

    describe('[security]: defense-in-depth RBAC', () => {
        it('deve bloquear com 403 e auditar ACCESS_DENIED quando userPermissionsProvider negar leitura ou escrita do perfil clínico', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const restrictedPermissionsProvider: IUserPermissionsProvider = {
                getPermissions: vi.fn().mockResolvedValue(['patients:show']),
                invalidatePermissions: vi.fn(),
                invalidatePermissionsForUsers: vi.fn(),
                getAffectedUserIdsByDepartment: vi.fn(),
                getAffectedUserIdsByPermission: vi.fn(),
                invalidatePermissionsByDepartment: vi.fn(),
                invalidatePermissionsByPermission: vi.fn(),
            };

            const protectedService = new PatientClinicalProfileService(
                clinicalProfileRepository,
                patientsRepository,
                auditLogsService,
                undefined,
                timelineService,
                usersRepository,
                restrictedPermissionsProvider,
            );

            await expect(protectedService.show(patient.id, doctorId)).rejects.toMatchObject({
                statusCode: 403,
            });
            expect(auditLogsRepository.items.at(-1)?.action).toBe(AUDIT_ACTIONS.ACCESS_DENIED);

            vi.mocked(restrictedPermissionsProvider.getPermissions).mockResolvedValueOnce(['patients:show', 'medical-records:show']);
            await expect(protectedService.upsert(patient.id, makeUpsertClinicalProfileDTO({ bloodType: 'O+' }), doctorId)).rejects.toMatchObject({
                statusCode: 403,
            });
            expect(auditLogsRepository.items.at(-1)?.action).toBe(AUDIT_ACTIONS.ACCESS_DENIED);
        });
    });
});
