import { runWithRequestContext } from '@/common/http/request-context';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { makeCreateUser } from '@/modules/users/tests/factories/users.factory';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientTimelineService } from '../timeline/patient-timeline.service';
import { IPatientViewDedupeCache } from '../registration/patients.service';
import { PATIENT_TIMELINE_ACTIONS } from '../timeline/patient-timeline.types';
import { decodePatientTimelineCursor } from '../timeline/patient-timeline-cursor';
import { makeCreatePatientPersistence } from './factories/patients.factory';
import { InMemoryPatientTimelineRepository } from './repositories/in-memory-patient-timeline.repository';
import { InMemoryPatientsRepository } from './repositories/in-memory-patients.repository';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ACTOR_ID = '22222222-2222-4222-8222-222222222222';

describe('[UNIT TEST]: Timeline do Prontuário - Service', () => {
    let timelineRepository: InMemoryPatientTimelineRepository;
    let patientsRepository: InMemoryPatientsRepository;
    let usersRepository: InMemoryUsersRepository;
    let userPermissionsProvider: IUserPermissionsProvider;
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;
    let timelineService: PatientTimelineService;

    beforeEach(() => {
        timelineRepository = new InMemoryPatientTimelineRepository();
        patientsRepository = new InMemoryPatientsRepository();
        usersRepository = new InMemoryUsersRepository();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);

        userPermissionsProvider = {
            getPermissions: vi.fn().mockResolvedValue(['patients:show']),
            invalidatePermissions: vi.fn(),
            invalidatePermissionsForUsers: vi.fn(),
            getAffectedUserIdsByDepartment: vi.fn(),
            getAffectedUserIdsByPermission: vi.fn(),
            invalidatePermissionsByDepartment: vi.fn(),
            invalidatePermissionsByPermission: vi.fn(),
        };

        timelineService = new PatientTimelineService(timelineRepository, patientsRepository, userPermissionsProvider, auditLogsService, undefined, usersRepository);
    });

    describe('[method]: #record', () => {
        it('deve preencher actorId pelo AsyncLocalStorage, resolver snapshot de actorName, truncar title/summary e sanitizar PII em metadata', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const actorUser = await usersRepository.create(makeCreateUser({ firstName: 'Helena', lastName: 'Ferreira' }));
            const hugeTitle = 'A'.repeat(250);
            const hugeSummary = 'B'.repeat(600);

            await runWithRequestContext(
                {
                    requestId: 'req-timeline-1',
                    ipAddress: '127.0.0.1',
                    userAgent: 'Vitest',
                    actorId: actorUser.id,
                },
                async () => {
                    await timelineService.record({
                        patientId: patient.id,
                        category: 'registration',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.PATIENT_UPDATED,
                        title: hugeTitle,
                        summary: hugeSummary,
                        entityType: 'patient',
                        entityId: patient.id,
                        metadata: {
                            changedFields: ['phone'],
                            cpf: '52998224725',
                            phone: '79995688563',
                            coverageType: 'particular',
                        },
                    });
                },
            );

            expect(timelineRepository.items).toHaveLength(1);
            const saved = timelineRepository.items[0];
            expect(saved.actorId).toBe(actorUser.id);
            expect(saved.actorName).toBe('Helena Ferreira');
            expect(saved.visibility).toBe('administrative');
            expect(saved.title).toHaveLength(180);
            expect(saved.title.endsWith('...')).toBe(true);
            expect(saved.summary).toHaveLength(500);
            expect(saved.summary?.endsWith('...')).toBe(true);
            expect(saved.metadata).toEqual({
                changedFields: ['phone'],
                cpf: '[REDACTED]',
                phone: '[REDACTED]',
                coverageType: 'particular',
            });
        });

        it('🔒 SEGURANÇA (fail-closed): deve forçar visibility como clinical sempre que category for clinical, mesmo se chamador enviar administrative', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                actorName: 'Dr. Roberto',
                category: 'clinical',
                visibility: 'administrative',
                action: 'evolution.recorded',
                title: 'Evolução psiquiátrica registrada',
                summary: 'Registro sigiloso.',
                entityType: 'evolution',
            });

            expect(timelineRepository.items).toHaveLength(1);
            expect(timelineRepository.items[0].category).toBe('clinical');
            expect(timelineRepository.items[0].visibility).toBe('clinical');
        });

        it('deve respeitar actorName explícito sem consultar usersRepository, truncá-lo em 200 caracteres e preservar autoria histórica após exclusão do usuário', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                actorName: 'N'.repeat(240),
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                title: 'Cadastro realizado',
                entityType: 'patient',
                entityId: patient.id,
            });

            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items[0].actorName).toHaveLength(200);
            expect(timelineRepository.items[0].actorName?.endsWith('...')).toBe(true);

            // Simula exclusão posterior da conta do operador (ON DELETE SET NULL no PostgreSQL)
            timelineRepository.items[0].actorId = null;
            timelineRepository.items[0].actorName = 'Dra. Helena Ferreira';

            const response = await timelineService.listByPatient(patient.id, OTHER_ACTOR_ID, 20);
            expect(response.events[0].actor).toEqual({
                id: null,
                name: 'Dra. Helena Ferreira',
            });
        });

        it('deve respeitar actorId explícito null (evento de sistema) e converter metadata vazio em null', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const spyFindUser = vi.spyOn(usersRepository, 'findById');

            await timelineService.record({
                patientId: patient.id,
                actorId: null,
                category: 'appointment',
                visibility: 'administrative',
                action: 'appointment.auto_cancelled',
                title: 'Agendamento expirado',
                entityType: 'appointment',
                metadata: {},
            });

            expect(spyFindUser).not.toHaveBeenCalled();
            expect(timelineRepository.items[0]).toMatchObject({
                actorId: null,
                actorName: null,
                summary: null,
                entityId: null,
                metadata: null,
            });
        });
    });

    describe('[method]: #listByPatient', () => {
        it('SEGURANÇA (fail-closed): deve lançar 401 para actorId vazio, 400 para cursor inválido e 404 para paciente inexistente', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            await expect(timelineService.listByPatient(patient.id, '', 20)).rejects.toMatchObject({
                statusCode: 401,
                message: 'Usuário não autenticado.',
            });

            await expect(timelineService.listByPatient(patient.id, ACTOR_ID, 20, undefined, 'cursor-adulterado')).rejects.toMatchObject({
                statusCode: 400,
                message: 'Cursor de paginação inválido.',
            });

            await expect(timelineService.listByPatient(crypto.randomUUID(), ACTOR_ID, 20)).rejects.toMatchObject({
                statusCode: 404,
                message: 'Paciente não encontrado.',
            });
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('🔒 LGPD / SIGILO CLÍNICO: operador apenas com patients:show recebe somente eventos administrative e curto-circuita ?category=clinical sem consultar a timeline nem auditar leitura', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            timelineRepository.actorsById.set(ACTOR_ID, { id: ACTOR_ID, name: 'Dra. Helena' });

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                title: 'Cadastro do paciente realizado',
                entityType: 'patient',
                entityId: patient.id,
            });
            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'clinical',
                visibility: 'clinical',
                action: 'evolution.recorded',
                title: 'Evolução psiquiátrica sigilosa',
                summary: 'Conteúdo clínico restrito.',
                entityType: 'evolution',
            });

            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['patients:show']);
            const spyFindMany = vi.spyOn(timelineRepository, 'findManyByPatient');

            const adminView = await timelineService.listByPatient(patient.id, ACTOR_ID, 20);
            expect(adminView.meta.canViewClinical).toBe(false);
            expect(adminView.events).toHaveLength(1);
            expect(adminView.events[0].visibility).toBe('administrative');
            expect(adminView.events[0].actor).toEqual({ id: ACTOR_ID, name: 'Dra. Helena' });

            // Tentativa de filtrar categoria clínica sem medical-records:show retorna vazio sem consultar o banco ou gravar auditoria
            spyFindMany.mockClear();
            auditLogsRepository.items = [];
            const clinicalAttempt = await timelineService.listByPatient(patient.id, ACTOR_ID, 20, { category: 'clinical' });
            expect(clinicalAttempt).toEqual({
                events: [],
                meta: {
                    limit: 20,
                    hasMore: false,
                    nextCursor: null,
                    canViewClinical: false,
                },
            });
            expect(spyFindMany).not.toHaveBeenCalled();
            expect(auditLogsRepository.items).toHaveLength(0);
        });

        it('deve liberar eventos clínicos quando o ator possui medical-records:show ou curinga de Super Admin (*)', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.PATIENT_CREATED,
                title: 'Cadastro realizado',
                entityType: 'patient',
                entityId: patient.id,
            });
            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'clinical',
                visibility: 'clinical',
                action: 'evolution.recorded',
                title: 'Evolução clínica',
                entityType: 'evolution',
            });

            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValueOnce(['patients:show', 'medical-records:show']);
            const withClinicalPerm = await timelineService.listByPatient(patient.id, ACTOR_ID, 20);
            expect(withClinicalPerm.meta.canViewClinical).toBe(true);
            expect(withClinicalPerm.events).toHaveLength(2);

            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValueOnce(['*']);
            const withSuperAdmin = await timelineService.listByPatient(patient.id, ACTOR_ID, 20, { category: 'clinical' });
            expect(withSuperAdmin.meta.canViewClinical).toBe(true);
            expect(withSuperAdmin.events).toHaveLength(1);
            expect(withSuperAdmin.events[0].category).toBe('clinical');
        });

        it('deve paginar por cursor preservando microssegundos (occurredAtRaw) sem expor campo interno na resposta e sem duplicar/perder eventos', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const sameMs = new Date('2026-12-15T10:00:00.123Z');
            const older = new Date('2026-12-14T10:00:00.000Z');

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: 'evt.1',
                title: 'Evento 1',
                entityType: 'patient',
                occurredAt: sameMs,
            });
            timelineRepository.items[0].id = '00000000-0000-4000-8000-000000000001';
            timelineRepository.items[0].occurredAtRaw = '2026-12-15 10:00:00.123456+00';

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: 'evt.2',
                title: 'Evento 2',
                entityType: 'patient',
                occurredAt: sameMs,
            });
            timelineRepository.items[1].id = '00000000-0000-4000-8000-000000000002';
            timelineRepository.items[1].occurredAtRaw = '2026-12-15 10:00:00.123789+00';

            await timelineService.record({
                patientId: patient.id,
                actorId: ACTOR_ID,
                category: 'registration',
                visibility: 'administrative',
                action: 'evt.3',
                title: 'Evento 3',
                entityType: 'patient',
                occurredAt: older,
            });
            timelineRepository.items[2].id = '00000000-0000-4000-8000-000000000003';
            timelineRepository.items[2].occurredAtRaw = '2026-12-14 10:00:00.000000+00';

            const page1 = await timelineService.listByPatient(patient.id, ACTOR_ID, 2);
            expect(page1.events.map((e) => e.id)).toEqual(['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001']);
            expect(page1.events[0]).not.toHaveProperty('occurredAtRaw');
            expect(page1.meta.hasMore).toBe(true);
            expect(page1.meta.nextCursor).toBeTypeOf('string');
            expect(decodePatientTimelineCursor(page1.meta.nextCursor!)?.occurredAtRaw).toBe('2026-12-15 10:00:00.123456+00');

            const page2 = await timelineService.listByPatient(patient.id, ACTOR_ID, 2, undefined, page1.meta.nextCursor!);
            expect(page2.events.map((e) => e.id)).toEqual(['00000000-0000-4000-8000-000000000003']);
            expect(page2.meta).toEqual({
                limit: 2,
                hasMore: false,
                nextCursor: null,
                canViewClinical: false,
            });
        });

        it('AUDITORIA LGPD: deve separar patient.clinical_timeline_viewed e patient-timeline-viewed por ator+paciente, deduplicar por 30s e operar fail-open', async () => {
            const patient = await patientsRepository.create(makeCreatePatientPersistence());
            const seenKeys = new Set<string>();
            const dedupeCache: IPatientViewDedupeCache = {
                set: vi.fn(async (key: string) => {
                    if (seenKeys.has(key)) return null;
                    seenKeys.add(key);
                    return 'OK' as const;
                }),
            };

            const serviceWithDedupe = new PatientTimelineService(timelineRepository, patientsRepository, userPermissionsProvider, auditLogsService, dedupeCache, usersRepository);

            // 1. Perfil administrativo -> grava patient.viewed com chave própria da timeline
            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['patients:show']);
            await serviceWithDedupe.listByPatient(patient.id, ACTOR_ID, 20);
            expect(dedupeCache.set).toHaveBeenCalledWith(`audit:patient-timeline-viewed:${ACTOR_ID}:${patient.id}`, '1', 'EX', 30, 'NX');
            expect(auditLogsRepository.items).toHaveLength(1);
            expect(auditLogsRepository.items[0]).toMatchObject({
                actorId: ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_VIEWED,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });

            // 2ª leitura administrativa dentro de 30s -> suprimida
            await serviceWithDedupe.listByPatient(patient.id, ACTOR_ID, 20);
            expect(auditLogsRepository.items).toHaveLength(1);

            // 2. Perfil clínico -> grava patient.clinical_timeline_viewed com chave própria mesmo com patient-viewed já presente no Redis
            vi.mocked(userPermissionsProvider.getPermissions).mockResolvedValue(['patients:show', 'medical-records:show']);
            await serviceWithDedupe.listByPatient(patient.id, ACTOR_ID, 20);
            expect(dedupeCache.set).toHaveBeenCalledWith(`audit:patient-clinical-viewed:${ACTOR_ID}:${patient.id}`, '1', 'EX', 30, 'NX');
            expect(auditLogsRepository.items).toHaveLength(2);
            expect(auditLogsRepository.items[1]).toMatchObject({
                actorId: ACTOR_ID,
                action: AUDIT_ACTIONS.PATIENT_CLINICAL_TIMELINE_VIEWED,
                entityType: 'patient',
                entityId: patient.id,
                subjectId: patient.id,
            });

            // 2ª leitura clínica dentro de 30s pelo mesmo ator -> suprimida
            await serviceWithDedupe.listByPatient(patient.id, ACTOR_ID, 20);
            expect(auditLogsRepository.items).toHaveLength(2);

            // Outro ator clínico registra normalmente
            await serviceWithDedupe.listByPatient(patient.id, OTHER_ACTOR_ID, 20);
            expect(auditLogsRepository.items).toHaveLength(3);
            expect(auditLogsRepository.items[2].action).toBe(AUDIT_ACTIONS.PATIENT_CLINICAL_TIMELINE_VIEWED);

            // Redis indisponível -> fail-open grava auditoria clínica normalmente
            vi.mocked(dedupeCache.set).mockRejectedValueOnce(new Error('Redis offline'));
            await serviceWithDedupe.listByPatient(patient.id, ACTOR_ID, 20);
            expect(auditLogsRepository.items).toHaveLength(4);
            expect(auditLogsRepository.items[3].action).toBe(AUDIT_ACTIONS.PATIENT_CLINICAL_TIMELINE_VIEWED);
        });
    });
});
