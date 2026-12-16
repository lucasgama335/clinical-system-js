import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { IUserDepartmentsRepository } from '@/modules/departments/repositories/user-departments.repository';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientTimelineService } from '../timeline/patient-timeline.service';
import { IPatientClinicalEvolutionGrantsRepository } from '../grants/patient-clinical-evolution-grants.repository';
import { IPatientTimelineRepository } from '../timeline/patient-timeline.repository';
import { IPatientsRepository } from '../registration/patients.repository';
import { PatientTimelineClinicalAccessPolicy, PatientTimelineVisibility } from '../timeline/patient-timeline.types';
import { Patient } from '../registration/patients.types';

const PATIENT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222221';
const GRANTED_AUTHOR_ID = '22222222-2222-4222-8222-222222222299';
const DEPT_CARDIO_ID = '33333333-3333-4333-8333-333333333331';

describe('[UNIT TEST]: PatientTimelineService - Política Clínica de Evoluções e Grants', () => {
    let timelineRepo: { create: ReturnType<typeof vi.fn>; findManyByPatient: ReturnType<typeof vi.fn> };
    let patientsRepo: IPatientsRepository;
    let permissionsByUser: Map<string, string[]>;
    let departmentsByUser: Map<string, string[]>;
    let grantsRepo: { findActiveAuthorAndDepartmentIds: ReturnType<typeof vi.fn> };
    let service: PatientTimelineService;

    beforeEach(() => {
        permissionsByUser = new Map();
        departmentsByUser = new Map([[ACTOR_ID, [DEPT_CARDIO_ID]]]);

        timelineRepo = {
            create: vi.fn(),
            findManyByPatient: vi.fn().mockResolvedValue({ events: [], hasMore: false }),
        };

        patientsRepo = {
            findById: vi.fn().mockResolvedValue({ id: PATIENT_ID } as Patient),
        } as unknown as IPatientsRepository;

        const permissionsProvider = {
            getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []),
        } as unknown as IUserPermissionsProvider;

        const userDepartmentsRepo: Pick<IUserDepartmentsRepository, 'getDepartmentsIdsByUserId'> = {
            getDepartmentsIdsByUserId: vi.fn(async (userId: string) => departmentsByUser.get(userId) ?? []),
        };

        grantsRepo = {
            findActiveAuthorAndDepartmentIds: vi.fn().mockResolvedValue({ authorIds: [], departmentIds: [] }),
        };

        const auditLogsService = new AuditLogsService(new InMemoryAuditLogsRepository());

        service = new PatientTimelineService(
            timelineRepo as unknown as IPatientTimelineRepository,
            patientsRepo,
            permissionsProvider,
            auditLogsService,
            undefined,
            undefined,
            userDepartmentsRepo,
            grantsRepo as unknown as Pick<IPatientClinicalEvolutionGrantsRepository, 'findActiveAuthorAndDepartmentIds'>,
        );
    });

    it('deve enviar canViewGeneralClinical=true e evolutionScope="none" quando usuário tem apenas medical-records:show sem grants', async () => {
        permissionsByUser.set(ACTOR_ID, ['patients:show', 'medical-records:show']);

        const result = await service.listByPatient(PATIENT_ID, ACTOR_ID, 20);

        expect(result.meta.canViewClinical).toBe(true);
        const [, visibilities, , , , clinicalPolicy] = timelineRepo.findManyByPatient.mock.calls[0] as [
            string,
            PatientTimelineVisibility[],
            number,
            unknown,
            unknown,
            PatientTimelineClinicalAccessPolicy,
        ];
        expect(visibilities).toEqual(['administrative', 'clinical']);
        expect(clinicalPolicy).toEqual({
            canViewGeneralClinical: true,
            evolutionScope: 'none',
            actorId: ACTOR_ID,
            departmentIds: [],
            grantedAuthorIds: [],
            grantedDepartmentIds: [],
        });
    });

    it('deve liberar timeline clínica e repassar grantedAuthorIds/grantedDepartmentIds quando o usuário possui apenas grant ativo', async () => {
        permissionsByUser.set(ACTOR_ID, ['patients:show']);
        grantsRepo.findActiveAuthorAndDepartmentIds.mockResolvedValueOnce({
            authorIds: [GRANTED_AUTHOR_ID],
            departmentIds: [DEPT_CARDIO_ID],
        });

        const result = await service.listByPatient(PATIENT_ID, ACTOR_ID, 20, { category: 'clinical' });

        expect(result.meta.canViewClinical).toBe(true);
        expect(timelineRepo.findManyByPatient).toHaveBeenCalledOnce();
        const clinicalPolicy = timelineRepo.findManyByPatient.mock.calls[0][5] as PatientTimelineClinicalAccessPolicy;
        expect(clinicalPolicy).toEqual({
            canViewGeneralClinical: false,
            evolutionScope: 'none',
            actorId: ACTOR_ID,
            departmentIds: [],
            grantedAuthorIds: [GRANTED_AUTHOR_ID],
            grantedDepartmentIds: [DEPT_CARDIO_ID],
        });
    });

    it('deve enviar evolutionScope="department" com departmentIds do ator quando usuário tem clinical-evolutions:show-department', async () => {
        permissionsByUser.set(ACTOR_ID, ['patients:show', 'clinical-evolutions:show-department']);

        const result = await service.listByPatient(PATIENT_ID, ACTOR_ID, 20);

        expect(result.meta.canViewClinical).toBe(true);
        const clinicalPolicy = timelineRepo.findManyByPatient.mock.calls[0][5] as PatientTimelineClinicalAccessPolicy;
        expect(clinicalPolicy).toEqual({
            canViewGeneralClinical: false,
            evolutionScope: 'department',
            actorId: ACTOR_ID,
            departmentIds: [DEPT_CARDIO_ID],
            grantedAuthorIds: [],
            grantedDepartmentIds: [],
        });
    });

    it('deve bloquear categoria clinical retornando vazio quando usuário não tem permissão clínica nem grant ativo', async () => {
        permissionsByUser.set(ACTOR_ID, ['patients:show']);

        const result = await service.listByPatient(PATIENT_ID, ACTOR_ID, 20, { category: 'clinical' });

        expect(result.events).toEqual([]);
        expect(result.meta.canViewClinical).toBe(false);
        expect(timelineRepo.findManyByPatient).not.toHaveBeenCalled();
    });
});
