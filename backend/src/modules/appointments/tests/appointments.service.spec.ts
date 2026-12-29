import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import { Patient } from '@/modules/patients/registration/patients.types';
import { IPatientAccessLinkRepository, PatientAccessPolicy } from '@/modules/patients/shared/patient-access-policy';
import { IPatientViewDedupeCache } from '@/modules/patients/shared/view-dedupe';
import { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentsService } from '../appointments.service';
import { CreateAppointmentDTO } from '../schemas/appointments.schemas';
import { InMemoryAppointmentGrantsRepository } from './repositories/in-memory-appointment-grants.repository';
import { InMemoryAppointmentsRepository } from './repositories/in-memory-appointments.repository';

const DOCTOR_A_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_B_ID = '11111111-1111-4111-8111-111111111112';
const RECEPTION_ID = '11111111-1111-4111-8111-111111111113';
const ADMIN_ID = '11111111-1111-4111-8111-111111111114';
const PATIENT_A_ID = '22222222-2222-4222-8222-222222222221';
const PATIENT_B_ID = '22222222-2222-4222-8222-222222222222';
const DEPT_CARDIO_ID = '33333333-3333-4333-8333-333333333331';

function makeCreateDto(overrides: Partial<CreateAppointmentDTO> = {}): CreateAppointmentDTO {
    return {
        patientId: null,
        patientName: 'Paciente Teste',
        professionalId: DOCTOR_A_ID,
        departmentId: DEPT_CARDIO_ID,
        startsAt: new Date('2026-12-16T12:00:00.000Z'),
        endsAt: new Date('2026-12-16T12:30:00.000Z'),
        type: 'consultation',
        status: 'scheduled',
        examDeliveryForecastDate: null,
        notes: null,
        allowOverbooking: false,
        ...overrides,
    };
}

describe('[UNIT TEST]: Módulo de Agendamentos - AppointmentsService', () => {
    let appointmentsRepo: InMemoryAppointmentsRepository;
    let grantsRepo: InMemoryAppointmentGrantsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string; isActive: boolean; avatarUploadId: string | null }>;
    let linkedPatientsByUser: Map<string, Set<string>>;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let viewDedupeCache: IPatientViewDedupeCache;
    let service: AppointmentsService;

    beforeEach(() => {
        appointmentsRepo = new InMemoryAppointmentsRepository();
        grantsRepo = new InMemoryAppointmentGrantsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        permissionsByUser = new Map<string, string[]>([
            [DOCTOR_A_ID, ['appointments:show', 'appointments:create', 'appointments:update', 'appointments:delete', 'patients:show']],
            [DOCTOR_B_ID, ['appointments:show', 'appointments:create', 'appointments:update', 'patients:show']],
            [RECEPTION_ID, ['appointments:show-all', 'appointments:create', 'appointments:update', 'appointments:delete', 'patients:show-all']],
            [ADMIN_ID, ['*']],
        ]);

        usersById = new Map([
            [DOCTOR_A_ID, { id: DOCTOR_A_ID, firstName: 'Ana', lastName: 'Cardoso', isActive: true, avatarUploadId: null }],
            [DOCTOR_B_ID, { id: DOCTOR_B_ID, firstName: 'Bruno', lastName: 'Mendes', isActive: true, avatarUploadId: null }],
            [RECEPTION_ID, { id: RECEPTION_ID, firstName: 'Clara', lastName: 'Recepção', isActive: true, avatarUploadId: null }],
            [ADMIN_ID, { id: ADMIN_ID, firstName: 'Admin', lastName: 'Sistema', isActive: true, avatarUploadId: null }],
        ]);

        appointmentsRepo.professionalsMap.set(DOCTOR_A_ID, { id: DOCTOR_A_ID, firstName: 'Ana', lastName: 'Cardoso', isActive: true, departments: ['Cardiologia'] });
        appointmentsRepo.professionalsMap.set(DOCTOR_B_ID, { id: DOCTOR_B_ID, firstName: 'Bruno', lastName: 'Mendes', isActive: true, departments: ['Neurologia'] });

        const now = new Date('2026-12-16T10:00:00.000Z');
        const patientA = {
            id: PATIENT_A_ID,
            fullName: 'Maria Silva',
            socialName: null,
            cpf: '52998224725',
            phone: '11999990001',
            coverageType: 'particular',
            insuranceName: null,
            insurancePlan: null,
            administrativeNotes: null,
        } as Patient;
        const patientB = {
            id: PATIENT_B_ID,
            fullName: 'João Santos',
            socialName: 'João S.',
            cpf: '15350946056',
            phone: '11999990002',
            coverageType: 'convenio',
            insuranceName: 'Unimed',
            insurancePlan: 'Executivo',
            administrativeNotes: 'Prioridade',
        } as Patient;
        appointmentsRepo.patientsMap.set(PATIENT_A_ID, patientA);
        appointmentsRepo.patientsMap.set(PATIENT_B_ID, patientB);

        linkedPatientsByUser = new Map<string, Set<string>>([
            [DOCTOR_A_ID, new Set([PATIENT_A_ID])],
            [DOCTOR_B_ID, new Set([PATIENT_B_ID])],
        ]);

        const patientsRepo = {
            findById: vi.fn(async (id: string) => appointmentsRepo.patientsMap.get(id) ?? null),
            hasDirectLinkToPatient: vi.fn(async (actorId: string, patientId: string) => linkedPatientsByUser.get(actorId)?.has(patientId) ?? false),
        } as unknown as Pick<IPatientsRepository, 'findById'> & Partial<Pick<IPatientAccessLinkRepository, 'hasDirectLinkToPatient'>>;

        const usersRepo = {
            findById: vi.fn(async (id: string) => (usersById.get(id) as unknown as Awaited<ReturnType<IUsersRepository['findById']>>) ?? null),
        } as Pick<IUsersRepository, 'findById'>;

        const permissionsProvider = {
            getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []),
        } as unknown as IUserPermissionsProvider;

        const departmentsRepo = {
            findById: vi.fn(async (id: string) =>
                id === DEPT_CARDIO_ID
                    ? {
                          id: DEPT_CARDIO_ID,
                          name: 'Cardiologia',
                          description: null,
                          hideInExternalMessages: false,
                          createdById: null,
                          updatedById: null,
                          createdAt: now,
                          updatedAt: now,
                      }
                    : null,
            ),
        } as unknown as Pick<IDepartmentsRepository, 'findById'>;

        timelineRecorder = { record: vi.fn().mockResolvedValue(undefined) };
        viewDedupeCache = {
            set: vi.fn<IPatientViewDedupeCache['set']>().mockResolvedValue('OK'),
        };

        const linkRepo: IPatientAccessLinkRepository = {
            hasDirectLinkToPatient: vi.fn(async (actorId: string, patientId: string) => linkedPatientsByUser.get(actorId)?.has(patientId) ?? false),
            hasAnyAccessiblePatient: vi.fn(async (actorId: string) => (linkedPatientsByUser.get(actorId)?.size ?? 0) > 0),
        };
        const patientAccessPolicy = new PatientAccessPolicy(permissionsProvider, linkRepo, undefined, auditService);

        service = new AppointmentsService(
            appointmentsRepo,
            patientsRepo,
            usersRepo,
            permissionsProvider,
            departmentsRepo,
            auditService,
            timelineRecorder as unknown as IPatientTimelineRecorder,
            grantsRepo,
            viewDedupeCache,
            patientAccessPolicy,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('getAccessSummary & list/show escopos', () => {
        it('deve retornar resumo de acesso por permissão e grant ativo', async () => {
            const noAccessUser = randomUUID();
            expect(await service.getAccessSummary(noAccessUser)).toEqual({
                canAccess: false,
                visibilityScope: 'none',
                hasActiveGrants: false,
            });

            await grantsRepo.create({
                granteeUserId: noAccessUser,
                targetProfessionalId: DOCTOR_A_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: null,
                grantedById: ADMIN_ID,
            });

            expect(await service.getAccessSummary(noAccessUser)).toEqual({
                canAccess: true,
                visibilityScope: 'none',
                hasActiveGrants: true,
            });

            expect(await service.getAccessSummary(RECEPTION_ID)).toEqual({
                canAccess: true,
                visibilityScope: 'all',
                hasActiveGrants: false,
            });
        });

        it('show deve auditar APPOINTMENT_VIEWED com dedupe e omitir linkedPatient quando ator não tem vínculo com paciente', async () => {
            const created = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                }),
                DOCTOR_A_ID,
            );

            const viewerOnlyId = randomUUID();
            permissionsByUser.set(viewerOnlyId, []);
            await grantsRepo.create({
                granteeUserId: viewerOnlyId,
                targetProfessionalId: DOCTOR_A_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Cobertura',
                grantedById: ADMIN_ID,
            });

            // Usuário com grant na agenda mas sem patients:show -> linkedPatient deve ser null
            const detailForViewerOnly = await service.show(created.id, viewerOnlyId);
            expect(detailForViewerOnly.linkedPatient).toBeNull();
            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.APPOINTMENT_VIEWED && a.actorId === viewerOnlyId)).toBe(true);

            // DOCTOR_A possui patients:show -> linkedPatient incluído com CPF mascarado
            const detailForA = await service.show(created.id, DOCTOR_A_ID);
            expect(detailForA.linkedPatient).not.toBeNull();
            expect(detailForA.linkedPatient?.id).toBe(PATIENT_A_ID);

            // Dedupe ativo impede segundo log de APPOINTMENT_VIEWED para o mesmo ator
            vi.mocked(viewDedupeCache.set).mockResolvedValueOnce(null);
            await service.show(created.id, DOCTOR_A_ID);
            expect(auditRepo.items.filter((a) => a.action === AUDIT_ACTIONS.APPOINTMENT_VIEWED && a.actorId === DOCTOR_A_ID)).toHaveLength(1);

            // Usuário sem acesso recebe 403
            await expect(service.show(created.id, randomUUID())).rejects.toMatchObject({ statusCode: 403 });
        });
    });

    describe('Conflitos, concorrência e vínculo de paciente', () => {
        it('deve permitir criação em horário conflitante (aviso) e reportar conflitos ativos via checkConflicts', async () => {
            const first = await service.create(makeCreateDto(), DOCTOR_A_ID);

            const overlapping = await service.create(makeCreateDto({ patientName: 'Outro Paciente' }), DOCTOR_A_ID);
            expect(overlapping.id).not.toBe(first.id);

            // Reativação em horário conflitante também é permitida (conflito é apenas avisado via checkConflicts)
            const cancelledOverlapping = await service.updateStatus(overlapping.id, { status: 'cancelled', allowOverbooking: false }, DOCTOR_A_ID);
            const reactivatedOverlapping = await service.updateStatus(cancelledOverlapping.id, { status: 'confirmed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(reactivatedOverlapping.status).toBe('confirmed');

            const overbooked = await service.create(makeCreateDto({ patientName: 'Encaixe Urgente', type: 'overbooking', allowOverbooking: true }), DOCTOR_A_ID);
            expect(overbooked.type).toBe('overbooking');

            const cancelled = await service.create(
                makeCreateDto({ patientName: 'Cancelado', startsAt: new Date('2026-12-16T12:00:00.000Z'), endsAt: new Date('2026-12-16T12:30:00.000Z') }),
                DOCTOR_A_ID,
            );
            await service.updateStatus(cancelled.id, { status: 'cancelled', allowOverbooking: false }, DOCTOR_A_ID);

            const conflicts = await service.checkConflicts(DOCTOR_A_ID, {
                professionalId: DOCTOR_A_ID,
                startsAt: new Date('2026-12-16T12:15:00.000Z'),
                endsAt: new Date('2026-12-16T12:45:00.000Z'),
            });
            expect(conflicts.map((item) => item.id)).toEqual([first.id, overlapping.id, overbooked.id]);
            expect(conflicts.some((item) => item.type === 'overbooking')).toBe(true);

            const withoutExcluded = await service.checkConflicts(DOCTOR_A_ID, {
                professionalId: DOCTOR_A_ID,
                startsAt: new Date('2026-12-16T12:15:00.000Z'),
                endsAt: new Date('2026-12-16T12:45:00.000Z'),
                excludeId: first.id,
            });
            expect(withoutExcluded.map((item) => item.id)).toEqual([overlapping.id, overbooked.id]);
        });

        it('deve retornar lista vazia quando intervalos apenas encostam ou não se sobrepõem', async () => {
            await service.create(makeCreateDto(), DOCTOR_A_ID);

            expect(
                await service.checkConflicts(DOCTOR_A_ID, {
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T12:30:00.000Z'),
                    endsAt: new Date('2026-12-16T13:00:00.000Z'),
                }),
            ).toEqual([]);
            expect(
                await service.checkConflicts(DOCTOR_A_ID, {
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T11:30:00.000Z'),
                    endsAt: new Date('2026-12-16T12:00:00.000Z'),
                }),
            ).toEqual([]);
        });

        it('deve negar checkConflicts para ator sem permissão de escrita na agenda e auditar ACCESS_DENIED', async () => {
            await grantsRepo.create({
                granteeUserId: DOCTOR_B_ID,
                targetProfessionalId: DOCTOR_A_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Cobertura',
                grantedById: ADMIN_ID,
            });
            auditRepo.items = [];

            await expect(
                service.checkConflicts(DOCTOR_B_ID, {
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T12:00:00.000Z'),
                    endsAt: new Date('2026-12-16T12:30:00.000Z'),
                }),
            ).rejects.toMatchObject({ statusCode: 403 });

            expect(auditRepo.items).toContainEqual(
                expect.objectContaining({
                    actorId: DOCTOR_B_ID,
                    action: AUDIT_ACTIONS.ACCESS_DENIED,
                    status: 'failure',
                    entityType: 'appointment',
                    metadata: expect.objectContaining({
                        reason: 'appointment_conflicts_scope_denied',
                        targetProfessionalId: DOCTOR_A_ID,
                    }),
                }),
            );
        });

        it('deve detectar conflito de versão otimista (APPOINTMENT_STALE_VERSION) em update e updateStatus', async () => {
            const created = await service.create(makeCreateDto(), DOCTOR_A_ID);
            const updated = await service.update(created.id, { expectedUpdatedAt: created.updatedAt, notes: 'Atualizado 1' }, DOCTOR_A_ID);

            await expect(service.update(created.id, { expectedUpdatedAt: created.updatedAt, notes: 'Desatualizado' }, DOCTOR_A_ID)).rejects.toMatchObject({
                statusCode: 409,
                code: 'APPOINTMENT_STALE_VERSION',
            });

            await expect(
                service.updateStatus(created.id, { expectedUpdatedAt: created.updatedAt, status: 'confirmed', allowOverbooking: false }, DOCTOR_A_ID),
            ).rejects.toMatchObject({
                statusCode: 409,
                code: 'APPOINTMENT_STALE_VERSION',
            });
            expect(updated.notes).toBe('Atualizado 1');
        });

        it('deve bloquear vinculação de paciente sem acesso ao prontuário e gravar timeline/auditoria em create/delete', async () => {
            await expect(service.create(makeCreateDto({ patientId: PATIENT_B_ID, patientName: null, professionalId: DOCTOR_A_ID }), DOCTOR_A_ID)).rejects.toMatchObject({
                statusCode: 403,
            });

            const created = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null }), DOCTOR_A_ID);
            expect(timelineRecorder.record).toHaveBeenCalledWith(
                expect.objectContaining({
                    patientId: PATIENT_A_ID,
                    action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_CREATED,
                }),
                expect.anything(),
            );

            await service.delete(created.id, DOCTOR_A_ID);
            expect(appointmentsRepo.items).toHaveLength(0);
            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.APPOINTMENT_DELETED)).toBe(true);
        });
    });

    describe('Regras de "Em Atendimento", Dono da Agenda e Tempo Total', () => {
        it('REGRA DONO DA AGENDA: apenas o profissional responsável pode iniciar o atendimento (in_progress)', async () => {
            const apt = await service.create(makeCreateDto({ status: 'waiting_room', professionalId: DOCTOR_A_ID }), RECEPTION_ID);

            // Recepção (appointments:show-all + appointments:update) e até SuperAdmin não podem iniciar atendimento de outro médico
            await expect(service.updateStatus(apt.id, { status: 'in_progress', allowOverbooking: false }, RECEPTION_ID)).rejects.toMatchObject({
                statusCode: 403,
                code: 'APPOINTMENT_START_OWNER_ONLY',
            });
            await expect(service.updateStatus(apt.id, { status: 'in_progress', allowOverbooking: false }, ADMIN_ID)).rejects.toMatchObject({
                statusCode: 403,
                code: 'APPOINTMENT_START_OWNER_ONLY',
            });
            await expect(service.update(apt.id, { expectedUpdatedAt: apt.updatedAt, status: 'in_progress' }, RECEPTION_ID)).rejects.toMatchObject({
                statusCode: 403,
                code: 'APPOINTMENT_START_OWNER_ONLY',
            });
            await expect(
                service.create(
                    makeCreateDto({
                        status: 'in_progress',
                        professionalId: DOCTOR_A_ID,
                        startsAt: new Date('2026-12-16T15:00:00.000Z'),
                        endsAt: new Date('2026-12-16T15:30:00.000Z'),
                    }),
                    ADMIN_ID,
                ),
            ).rejects.toMatchObject({
                statusCode: 403,
                code: 'APPOINTMENT_START_OWNER_ONLY',
            });

            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.ACCESS_DENIED && a.metadata?.reason === 'appointment_start_requires_schedule_owner')).toBe(true);

            // Dono da agenda consegue iniciar normalmente
            const started = await service.updateStatus(apt.id, { status: 'in_progress', allowOverbooking: false }, DOCTOR_A_ID);
            expect(started.status).toBe('in_progress');
            expect(started.inProgressAt).toBeInstanceOf(Date);
        });

        it('REGRA ÚNICO IN_PROGRESS: deve bloquear segundo atendimento simultâneo para o mesmo profissional (409)', async () => {
            await service.create(makeCreateDto({ status: 'in_progress', professionalId: DOCTOR_A_ID }), DOCTOR_A_ID);

            const second = await service.create(
                makeCreateDto({
                    patientName: 'Segundo Paciente',
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                    status: 'waiting_room',
                }),
                DOCTOR_A_ID,
            );

            await expect(service.updateStatus(second.id, { status: 'in_progress', allowOverbooking: false }, DOCTOR_A_ID)).rejects.toMatchObject({
                statusCode: 409,
                code: 'PROFESSIONAL_ALREADY_IN_PROGRESS',
            });

            // Outro profissional (DOCTOR_B) pode iniciar na própria agenda sem conflito com DOCTOR_A
            const otherProfApt = await service.create(
                makeCreateDto({
                    patientName: 'Paciente B',
                    professionalId: DOCTOR_B_ID,
                    status: 'in_progress',
                }),
                DOCTOR_B_ID,
            );
            expect(otherProfApt.status).toBe('in_progress');
        });

        it('TEMPO TOTAL DE ATENDIMENTO: deve registrar inProgressAt, preservar em edições, calcular attendanceDurationSeconds ao concluir e manter após conclusão', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T14:00:00.000Z'));

            const apt = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    status: 'waiting_room',
                }),
                RECEPTION_ID,
            );
            expect(apt.waitingRoomAt?.toISOString()).toBe('2026-12-16T14:00:00.000Z');

            // Inicia atendimento às 14:05
            vi.setSystemTime(new Date('2026-12-16T14:05:00.000Z'));
            const started = await service.updateStatus(apt.id, { status: 'in_progress', allowOverbooking: false }, DOCTOR_A_ID);
            expect(started.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(started.waitingRoomAt?.toISOString()).toBe('2026-12-16T14:00:00.000Z');
            expect(started.completedAt).toBeNull();
            expect(started.attendanceDurationSeconds).toBeNull();

            // Edita observação durante o atendimento às 14:10 -> inProgressAt NÃO reseta
            vi.setSystemTime(new Date('2026-12-16T14:10:00.000Z'));
            const editedDuring = await service.update(started.id, { expectedUpdatedAt: started.updatedAt, notes: 'Anotação intermediária' }, DOCTOR_A_ID);
            expect(editedDuring.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');

            // Conclui atendimento às 14:20:30 (15m30s = 930s)
            vi.setSystemTime(new Date('2026-12-16T14:20:30.000Z'));
            const completed = await service.updateStatus(editedDuring.id, { status: 'completed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(completed.status).toBe('completed');
            expect(completed.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(completed.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(completed.attendanceDurationSeconds).toBe(930);

            expect(timelineRecorder.record).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    action: PATIENT_TIMELINE_ACTIONS.APPOINTMENT_STATUS_CHANGED,
                    summary: expect.stringContaining('Tempo de atendimento: 15m 30s'),
                    metadata: expect.objectContaining({ attendanceDurationSeconds: 930 }),
                }),
                expect.anything(),
            );

            // Edita observação após concluído às 15:00 -> completedAt e duração preservados
            vi.setSystemTime(new Date('2026-12-16T15:00:00.000Z'));
            const editedAfter = await service.update(completed.id, { expectedUpdatedAt: completed.updatedAt, notes: 'Ajuste pós-atendimento' }, DOCTOR_A_ID);
            expect(editedAfter.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(editedAfter.attendanceDurationSeconds).toBe(930);
        });

        it('TEMPO PRESERVADO: deve manter tempo salvo ao alterar status acidentalmente e resetar apenas ao iniciar novo atendimento', async () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T14:00:00.000Z'));

            const apt = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    status: 'waiting_room',
                }),
                RECEPTION_ID,
            );

            vi.setSystemTime(new Date('2026-12-16T14:05:00.000Z'));
            await service.updateStatus(apt.id, { status: 'in_progress', allowOverbooking: false }, DOCTOR_A_ID);

            vi.setSystemTime(new Date('2026-12-16T14:20:30.000Z'));
            const completed = await service.updateStatus(apt.id, { status: 'completed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(completed.attendanceDurationSeconds).toBe(930);

            // Muda acidentalmente para confirmed, depois waiting_room e depois cancelled -> preserva tempo salvo
            vi.setSystemTime(new Date('2026-12-16T14:25:00.000Z'));
            const asConfirmed = await service.updateStatus(completed.id, { status: 'confirmed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(asConfirmed.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(asConfirmed.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(asConfirmed.attendanceDurationSeconds).toBe(930);

            vi.setSystemTime(new Date('2026-12-16T14:26:00.000Z'));
            const asWaiting = await service.updateStatus(asConfirmed.id, { status: 'waiting_room', allowOverbooking: false }, DOCTOR_A_ID);
            expect(asWaiting.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(asWaiting.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(asWaiting.attendanceDurationSeconds).toBe(930);

            vi.setSystemTime(new Date('2026-12-16T14:27:00.000Z'));
            const asCancelled = await service.updateStatus(asWaiting.id, { status: 'cancelled', allowOverbooking: false }, DOCTOR_A_ID);
            expect(asCancelled.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(asCancelled.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(asCancelled.attendanceDurationSeconds).toBe(930);

            // Volta para completed sem iniciar novo atendimento -> mantém tempo original
            vi.setSystemTime(new Date('2026-12-16T14:30:00.000Z'));
            const restoredCompleted = await service.updateStatus(asCancelled.id, { status: 'completed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(restoredCompleted.inProgressAt?.toISOString()).toBe('2026-12-16T14:05:00.000Z');
            expect(restoredCompleted.completedAt?.toISOString()).toBe('2026-12-16T14:20:30.000Z');
            expect(restoredCompleted.attendanceDurationSeconds).toBe(930);

            // Inicia um NOVO atendimento às 15:00 -> reseta tempo anterior
            vi.setSystemTime(new Date('2026-12-16T15:00:00.000Z'));
            const restarted = await service.updateStatus(restoredCompleted.id, { status: 'in_progress', allowOverbooking: false }, DOCTOR_A_ID);
            expect(restarted.inProgressAt?.toISOString()).toBe('2026-12-16T15:00:00.000Z');
            expect(restarted.completedAt).toBeNull();
            expect(restarted.attendanceDurationSeconds).toBeNull();

            // Conclui o novo atendimento às 15:10 (10 min = 600s)
            vi.setSystemTime(new Date('2026-12-16T15:10:00.000Z'));
            const recompleted = await service.updateStatus(restarted.id, { status: 'completed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(recompleted.attendanceDurationSeconds).toBe(600);
        });
    });

    describe('getActiveAttendance, getWaitingQueue e getSummary (Próximo Atendimento)', () => {
        it('getActiveAttendance deve retornar apenas o atendimento in_progress do próprio profissional autenticado', async () => {
            await service.create(makeCreateDto({ status: 'in_progress', professionalId: DOCTOR_A_ID }), DOCTOR_A_ID);

            const activeForOwner = await service.getActiveAttendance(DOCTOR_A_ID);
            expect(activeForOwner.appointment?.professionalId).toBe(DOCTOR_A_ID);
            expect(activeForOwner.canComplete).toBe(true);

            // Outro médico ou recepção (mesmo com appointments:show-all) NÃO recebem o atendimento ativo de DOCTOR_A
            expect(await service.getActiveAttendance(DOCTOR_B_ID)).toEqual({ appointment: null, canComplete: false });
            expect(await service.getActiveAttendance(RECEPTION_ID)).toEqual({ appointment: null, canComplete: false });
        });

        it('getWaitingQueue e getSummary devem ordenar waiting_room por ordem de chegada e identificar isMultiSchedule', async () => {
            vi.useFakeTimers();

            // Paciente das 10:00 chega depois (13:15), paciente das 11:00 chega antes (13:05)
            vi.setSystemTime(new Date('2026-12-16T13:00:00.000Z'));
            const apt10hA = await service.create(
                makeCreateDto({
                    patientName: 'Paciente 10h A',
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                    status: 'confirmed',
                }),
                RECEPTION_ID,
            );
            const apt11hA = await service.create(
                makeCreateDto({
                    patientName: 'Paciente 11h A',
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T14:00:00.000Z'),
                    endsAt: new Date('2026-12-16T14:30:00.000Z'),
                    status: 'confirmed',
                }),
                RECEPTION_ID,
            );
            const apt09hB = await service.create(
                makeCreateDto({
                    patientName: 'Paciente 09h B',
                    professionalId: DOCTOR_B_ID,
                    startsAt: new Date('2026-12-16T12:00:00.000Z'),
                    endsAt: new Date('2026-12-16T12:30:00.000Z'),
                    status: 'confirmed',
                }),
                RECEPTION_ID,
            );

            // Também cria um agendamento apenas confirmado mais cedo que NÃO deve aparecer no Próximo Atendimento
            await service.create(
                makeCreateDto({
                    patientName: 'Apenas Confirmado Cedo',
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T11:00:00.000Z'),
                    endsAt: new Date('2026-12-16T11:30:00.000Z'),
                    status: 'confirmed',
                }),
                RECEPTION_ID,
            );

            vi.setSystemTime(new Date('2026-12-16T13:05:00.000Z'));
            await service.updateStatus(apt11hA.id, { status: 'waiting_room', allowOverbooking: false }, RECEPTION_ID);

            vi.setSystemTime(new Date('2026-12-16T13:10:00.000Z'));
            await service.updateStatus(apt09hB.id, { status: 'waiting_room', allowOverbooking: false }, RECEPTION_ID);

            vi.setSystemTime(new Date('2026-12-16T13:15:00.000Z'));
            await service.updateStatus(apt10hA.id, { status: 'waiting_room', allowOverbooking: false }, RECEPTION_ID);

            // Dono da agenda (DOCTOR_A) vê apenas os seus em ordem de chegada: 11h A (13:05) antes de 10h A (13:15)
            const queueA = await service.getWaitingQueue(DOCTOR_A_ID);
            expect(queueA.isMultiSchedule).toBe(false);
            expect(queueA.items.map((item) => item.id)).toEqual([apt11hA.id, apt10hA.id]);

            // Recepção (appointments:show-all) vê todos em ordem de chegada + isMultiSchedule=true
            const queueReception = await service.getWaitingQueue(RECEPTION_ID);
            expect(queueReception.isMultiSchedule).toBe(true);
            expect(queueReception.items.map((item) => item.id)).toEqual([apt11hA.id, apt09hB.id, apt10hA.id]);

            // Grant de outra agenda torna isMultiSchedule=true para DOCTOR_A e inclui agenda B
            await grantsRepo.create({
                granteeUserId: DOCTOR_A_ID,
                targetProfessionalId: DOCTOR_B_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Acompanhamento',
                grantedById: ADMIN_ID,
            });
            const queueAWithGrant = await service.getWaitingQueue(DOCTOR_A_ID);
            expect(queueAWithGrant.isMultiSchedule).toBe(true);
            expect(queueAWithGrant.items.map((item) => item.id)).toEqual([apt11hA.id, apt09hB.id, apt10hA.id]);

            // Summary: nextPending deve trazer apenas waiting_room seguindo a mesma ordem da fila (primeiro da fila)
            const summary = await service.getSummary(DOCTOR_A_ID, {
                startDate: new Date('2026-12-16T03:00:00.000Z'),
                endDate: new Date('2026-12-17T02:59:59.999Z'),
                calendarStartDate: new Date('2026-12-01T03:00:00.000Z'),
                calendarEndDate: new Date('2027-01-01T02:59:59.999Z'),
                selectedDate: '2026-12-16',
                professionalId: DOCTOR_A_ID,
            });
            expect(summary.dailySummary.nextPending?.id).toBe(apt11hA.id);
            expect(summary.dailySummary.waitingRoomCount).toBe(2);

            // Usuário sem acesso recebe fila vazia sem erro 403
            expect(await service.getWaitingQueue(randomUUID())).toEqual({ items: [], isMultiSchedule: false });
        });
    });

    describe('Avatares de pacientes e profissionais', () => {
        const DOCTOR_A_AVATAR_UPLOAD_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
        const DOCTOR_B_AVATAR_UPLOAD_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
        const PATIENT_A_AVATAR_UPLOAD_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
        const PATIENT_B_AVATAR_UPLOAD_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';

        const avatarUrl = (uploadId: string): string => `/api/uploads/${uploadId}/content`;

        function setPatientAvatar(patientId: string, avatarUploadId: string | null): void {
            const patient = appointmentsRepo.patientsMap.get(patientId);
            if (!patient) {
                throw new Error(`Paciente de teste não encontrado: ${patientId}`);
            }
            patient.avatarUploadId = avatarUploadId;
        }

        function setProfessionalAvatar(professionalId: string, avatarUploadId: string | null): void {
            const professional = usersById.get(professionalId);
            if (!professional) {
                throw new Error(`Profissional de teste não encontrado: ${professionalId}`);
            }
            professional.avatarUploadId = avatarUploadId;
            const repoProfessional = appointmentsRepo.professionalsMap.get(professionalId);
            if (repoProfessional) {
                repoProfessional.avatarUploadId = avatarUploadId;
            }
        }

        it('create deve resolver avatares do profissional e do paciente respeitando status e escopo global', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);

            const ownScheduled = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null, professionalId: DOCTOR_A_ID }), DOCTOR_A_ID);
            expect(ownScheduled.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(ownScheduled.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            const ownCancelled = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                    status: 'cancelled',
                }),
                DOCTOR_A_ID,
            );
            expect(ownCancelled.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(ownCancelled.patientAvatarUrl).toBeNull();

            const byReception = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T14:00:00.000Z'),
                    endsAt: new Date('2026-12-16T14:30:00.000Z'),
                }),
                RECEPTION_ID,
            );
            expect(byReception.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            const walkIn = await service.create(
                makeCreateDto({
                    patientName: 'Paciente Avulso',
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T15:00:00.000Z'),
                    endsAt: new Date('2026-12-16T15:30:00.000Z'),
                }),
                RECEPTION_ID,
            );
            expect(walkIn.patientAvatarUrl).toBeNull();
            expect(walkIn.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
        });

        it('update deve resolver avatares ao trocar profissional/paciente e em edição sem pré-busca', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setProfessionalAvatar(DOCTOR_B_ID, DOCTOR_B_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_B_ID, PATIENT_B_AVATAR_UPLOAD_ID);

            const created = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null, professionalId: DOCTOR_A_ID }), RECEPTION_ID);
            expect(created.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(created.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            const reassigned = await service.update(
                created.id,
                {
                    expectedUpdatedAt: created.updatedAt,
                    professionalId: DOCTOR_B_ID,
                    patientId: PATIENT_B_ID,
                },
                RECEPTION_ID,
            );
            expect(reassigned.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID));
            expect(reassigned.patientAvatarUrl).toBe(avatarUrl(PATIENT_B_AVATAR_UPLOAD_ID));

            const notesOnly = await service.update(reassigned.id, { expectedUpdatedAt: reassigned.updatedAt, notes: 'Observação' }, RECEPTION_ID);
            expect(notesOnly.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID));
            expect(notesOnly.patientAvatarUrl).toBe(avatarUrl(PATIENT_B_AVATAR_UPLOAD_ID));
        });

        it('updateStatus deve resolver avatares e ocultar avatar do paciente ao cancelar para o profissional dono', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);

            const created = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null }), DOCTOR_A_ID);
            const confirmed = await service.updateStatus(created.id, { status: 'confirmed', allowOverbooking: false }, DOCTOR_A_ID);
            expect(confirmed.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(confirmed.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            const cancelled = await service.updateStatus(confirmed.id, { status: 'cancelled', allowOverbooking: false }, DOCTOR_A_ID);
            expect(cancelled.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(cancelled.patientAvatarUrl).toBeNull();
        });

        it('show deve aplicar visibilidade do avatar do paciente por escopo, vínculo, status e existência de avatar', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);

            const created = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null, professionalId: DOCTOR_A_ID }), DOCTOR_A_ID);
            const cancelled = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                    status: 'cancelled',
                }),
                DOCTOR_A_ID,
            );

            const ownActiveDetail = await service.show(created.id, DOCTOR_A_ID);
            expect(ownActiveDetail.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));
            expect(ownActiveDetail.linkedPatient?.avatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));
            expect(ownActiveDetail.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));

            // Remove vínculo direto para validar que o dono da agenda deixa de ver o avatar do paciente em agendamento cancelado
            linkedPatientsByUser.get(DOCTOR_A_ID)?.delete(PATIENT_A_ID);

            const ownCancelledDetail = await service.show(cancelled.id, DOCTOR_A_ID);
            expect(ownCancelledDetail.patientAvatarUrl).toBeNull();
            expect(ownCancelledDetail.linkedPatient).toBeNull();
            expect(ownCancelledDetail.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));

            await grantsRepo.create({
                granteeUserId: DOCTOR_B_ID,
                targetProfessionalId: DOCTOR_A_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Cobertura',
                grantedById: ADMIN_ID,
            });

            const readerWithoutLink = await service.show(created.id, DOCTOR_B_ID);
            expect(readerWithoutLink.patientAvatarUrl).toBeNull();
            expect(readerWithoutLink.linkedPatient).toBeNull();
            expect(readerWithoutLink.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));

            linkedPatientsByUser.get(DOCTOR_B_ID)?.add(PATIENT_A_ID);
            const readerWithLink = await service.show(created.id, DOCTOR_B_ID);
            expect(readerWithLink.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));
            expect(readerWithLink.linkedPatient?.avatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            const receptionCancelled = await service.show(cancelled.id, RECEPTION_ID);
            expect(receptionCancelled.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));
            expect(receptionCancelled.linkedPatient?.avatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            setPatientAvatar(PATIENT_A_ID, null);
            const withoutPatientAvatar = await service.show(created.id, RECEPTION_ID);
            expect(withoutPatientAvatar.patientAvatarUrl).toBeNull();
            expect(withoutPatientAvatar.linkedPatient?.avatarUrl).toBeNull();
            expect(withoutPatientAvatar.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
        });

        it('list deve aplicar visibilidade do avatar do paciente por profissional, status e acesso global', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setProfessionalAvatar(DOCTOR_B_ID, DOCTOR_B_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_B_ID, PATIENT_B_AVATAR_UPLOAD_ID);

            const activeA = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T12:00:00.000Z'),
                    endsAt: new Date('2026-12-16T12:30:00.000Z'),
                }),
                DOCTOR_A_ID,
            );
            const cancelledA = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                    status: 'cancelled',
                }),
                DOCTOR_A_ID,
            );
            const activeB = await service.create(
                makeCreateDto({
                    patientId: PATIENT_B_ID,
                    patientName: null,
                    professionalId: DOCTOR_B_ID,
                    startsAt: new Date('2026-12-16T14:00:00.000Z'),
                    endsAt: new Date('2026-12-16T14:30:00.000Z'),
                }),
                DOCTOR_B_ID,
            );

            const filters = { startDate: new Date('2026-12-16T00:00:00.000Z'), endDate: new Date('2026-12-17T23:59:59.000Z') };

            const doctorAList = await service.list(DOCTOR_A_ID, filters);
            expect(doctorAList.appointments.map((item) => item.id).sort()).toEqual([activeA.id, cancelledA.id].sort());
            expect(doctorAList.appointments.find((item) => item.id === activeA.id)).toMatchObject({
                patientAvatarUrl: avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID),
                professionalAvatarUrl: avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID),
            });
            expect(doctorAList.appointments.find((item) => item.id === cancelledA.id)?.patientAvatarUrl).toBeNull();

            await grantsRepo.create({
                granteeUserId: DOCTOR_A_ID,
                targetProfessionalId: DOCTOR_B_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Cobertura',
                grantedById: ADMIN_ID,
            });
            const withReadGrant = await service.list(DOCTOR_A_ID, filters);
            expect(withReadGrant.appointments.find((item) => item.id === activeB.id)).toMatchObject({
                patientAvatarUrl: null,
                professionalAvatarUrl: avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID),
            });

            const receptionList = await service.list(RECEPTION_ID, filters);
            expect(receptionList.appointments).toHaveLength(3);
            expect(receptionList.appointments.find((item) => item.id === cancelledA.id)?.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));
            expect(receptionList.appointments.find((item) => item.id === activeB.id)?.patientAvatarUrl).toBe(avatarUrl(PATIENT_B_AVATAR_UPLOAD_ID));
        });

        it('getWaitingQueue, getActiveAttendance e getSummary devem aplicar visibilidade do avatar do paciente', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setProfessionalAvatar(DOCTOR_B_ID, DOCTOR_B_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_A_ID, PATIENT_A_AVATAR_UPLOAD_ID);
            setPatientAvatar(PATIENT_B_ID, PATIENT_B_AVATAR_UPLOAD_ID);

            const waitingA = await service.create(makeCreateDto({ patientId: PATIENT_A_ID, patientName: null, professionalId: DOCTOR_A_ID, status: 'waiting_room' }), DOCTOR_A_ID);
            const waitingB = await service.create(
                makeCreateDto({
                    patientId: PATIENT_B_ID,
                    patientName: null,
                    professionalId: DOCTOR_B_ID,
                    status: 'waiting_room',
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                }),
                DOCTOR_B_ID,
            );
            const inProgressA = await service.create(
                makeCreateDto({
                    patientId: PATIENT_A_ID,
                    patientName: null,
                    professionalId: DOCTOR_A_ID,
                    status: 'in_progress',
                    startsAt: new Date('2026-12-16T15:00:00.000Z'),
                    endsAt: new Date('2026-12-16T15:30:00.000Z'),
                }),
                DOCTOR_A_ID,
            );

            const queueA = await service.getWaitingQueue(DOCTOR_A_ID);
            expect(queueA.items.find((item) => item.id === waitingA.id)?.patientAvatarUrl).toBe(avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID));

            await grantsRepo.create({
                granteeUserId: DOCTOR_A_ID,
                targetProfessionalId: DOCTOR_B_ID,
                accessLevel: 'read',
                expiresAt: null,
                reason: 'Cobertura',
                grantedById: ADMIN_ID,
            });
            const queueWithGrant = await service.getWaitingQueue(DOCTOR_A_ID);
            expect(queueWithGrant.items.find((item) => item.id === waitingB.id)).toMatchObject({
                patientAvatarUrl: null,
                professionalAvatarUrl: avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID),
            });

            const queueReception = await service.getWaitingQueue(RECEPTION_ID);
            expect(queueReception.items.find((item) => item.id === waitingB.id)?.patientAvatarUrl).toBe(avatarUrl(PATIENT_B_AVATAR_UPLOAD_ID));

            const activeAttendance = await service.getActiveAttendance(DOCTOR_A_ID);
            expect(activeAttendance.appointment).toMatchObject({
                id: inProgressA.id,
                patientAvatarUrl: avatarUrl(PATIENT_A_AVATAR_UPLOAD_ID),
                professionalAvatarUrl: avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID),
            });

            const summaryQuery = {
                startDate: new Date('2026-12-16T03:00:00.000Z'),
                endDate: new Date('2026-12-17T02:59:59.999Z'),
                calendarStartDate: new Date('2026-12-01T03:00:00.000Z'),
                calendarEndDate: new Date('2027-01-01T02:59:59.999Z'),
                selectedDate: '2026-12-16',
            };
            const summaryWithGrant = await service.getSummary(DOCTOR_A_ID, { ...summaryQuery, professionalId: DOCTOR_B_ID });
            expect(summaryWithGrant.dailySummary.nextPending?.id).toBe(waitingB.id);
            expect(summaryWithGrant.dailySummary.nextPending?.patientAvatarUrl).toBeNull();
            expect(summaryWithGrant.dailySummary.nextPending?.professionalAvatarUrl).toBe(avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID));

            const summaryReception = await service.getSummary(RECEPTION_ID, { ...summaryQuery, professionalId: DOCTOR_B_ID });
            expect(summaryReception.dailySummary.nextPending?.id).toBe(waitingB.id);
            expect(summaryReception.dailySummary.nextPending?.patientAvatarUrl).toBe(avatarUrl(PATIENT_B_AVATAR_UPLOAD_ID));
        });

        it('listProfessionals deve expor avatarUrl dos profissionais', async () => {
            setProfessionalAvatar(DOCTOR_A_ID, DOCTOR_A_AVATAR_UPLOAD_ID);
            setProfessionalAvatar(DOCTOR_B_ID, DOCTOR_B_AVATAR_UPLOAD_ID);

            const professionals = await service.listProfessionals(RECEPTION_ID);
            expect(professionals.find((item) => item.id === DOCTOR_A_ID)?.avatarUrl).toBe(avatarUrl(DOCTOR_A_AVATAR_UPLOAD_ID));
            expect(professionals.find((item) => item.id === DOCTOR_B_ID)?.avatarUrl).toBe(avatarUrl(DOCTOR_B_AVATAR_UPLOAD_ID));
        });

        it('deve persistir previsão de entrega apenas para atendimentos do tipo exame', async () => {
            const exam = await service.create(
                makeCreateDto({
                    type: 'exam',
                    examDeliveryForecastDate: '2026-12-20',
                    startsAt: new Date('2026-12-16T13:00:00.000Z'),
                    endsAt: new Date('2026-12-16T13:30:00.000Z'),
                }),
                DOCTOR_A_ID,
            );
            expect(exam.examDeliveryForecastDate).toBe('2026-12-20');

            const consultation = await service.create(
                makeCreateDto({
                    type: 'consultation',
                    examDeliveryForecastDate: '2026-12-20',
                    startsAt: new Date('2026-12-16T14:00:00.000Z'),
                    endsAt: new Date('2026-12-16T14:30:00.000Z'),
                }),
                DOCTOR_A_ID,
            );
            expect(consultation.examDeliveryForecastDate).toBeNull();

            const updated = await service.update(
                exam.id,
                {
                    expectedUpdatedAt: exam.updatedAt,
                    type: 'consultation',
                },
                DOCTOR_A_ID,
            );
            expect(updated.examDeliveryForecastDate).toBeNull();
        });
    });
});
