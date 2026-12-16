import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentGrantsService } from '../appointment-grants.service';
import { InMemoryAppointmentGrantsRepository } from './repositories/in-memory-appointment-grants.repository';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const GRANTEE_ID = '22222222-2222-4222-8222-222222222222';
const PROF_ID = '33333333-3333-4333-8333-333333333333';
const INACTIVE_ID = '44444444-4444-4444-8444-444444444444';
const NO_PERM_ID = '55555555-5555-4555-8555-555555555555';

describe('[UNIT TEST]: Módulo de Agendamentos - AppointmentGrantsService', () => {
    let grantsRepo: InMemoryAppointmentGrantsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string; isActive: boolean }>;
    let service: AppointmentGrantsService;

    beforeEach(() => {
        grantsRepo = new InMemoryAppointmentGrantsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        permissionsByUser = new Map<string, string[]>([
            [ADMIN_ID, ['appointments:grants-manage']],
            [NO_PERM_ID, ['appointments:show']],
        ]);

        usersById = new Map([
            [ADMIN_ID, { id: ADMIN_ID, firstName: 'Helena', lastName: 'Gestora', isActive: true }],
            [GRANTEE_ID, { id: GRANTEE_ID, firstName: 'Clara', lastName: 'Recepção', isActive: true }],
            [PROF_ID, { id: PROF_ID, firstName: 'Ana', lastName: 'Cardoso', isActive: true }],
            [INACTIVE_ID, { id: INACTIVE_ID, firstName: 'Inativo', lastName: 'Silva', isActive: false }],
        ]);
        grantsRepo.userNames.set(ADMIN_ID, 'Helena Gestora');
        grantsRepo.userNames.set(GRANTEE_ID, 'Clara Recepção');
        grantsRepo.userNames.set(PROF_ID, 'Ana Cardoso');

        const usersRepo = {
            findById: vi.fn(async (id: string) => (usersById.get(id) as unknown as Awaited<ReturnType<IUsersRepository['findById']>>) ?? null),
        } as Pick<IUsersRepository, 'findById'>;

        const permissionsProvider = {
            getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []),
        } as unknown as IUserPermissionsProvider;

        service = new AppointmentGrantsService(grantsRepo, usersRepo, permissionsProvider, auditService);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve negar criação, listagem e revogação sem appointments:grants-manage registrando ACCESS_DENIED', async () => {
        await expect(
            service.createGrant({ granteeUserId: GRANTEE_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: null }, NO_PERM_ID),
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(service.listGrants({ includeExpired: false }, NO_PERM_ID)).rejects.toMatchObject({ statusCode: 403 });
        await expect(service.revokeGrant(randomUUID(), NO_PERM_ID)).rejects.toMatchObject({ statusCode: 403 });
        expect(auditRepo.items.filter((a) => a.action === AUDIT_ACTIONS.ACCESS_DENIED)).toHaveLength(3);
    });

    it('deve validar auto-concessão, expiração passada, usuários inexistentes ou inativos', async () => {
        await expect(
            service.createGrant({ granteeUserId: PROF_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 400 });

        await expect(
            service.createGrant(
                { granteeUserId: GRANTEE_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: new Date(Date.now() - 60_000), reason: null },
                ADMIN_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });

        await expect(
            service.createGrant({ granteeUserId: randomUUID(), targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 404 });

        await expect(
            service.createGrant({ granteeUserId: INACTIVE_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 400 });

        await expect(
            service.createGrant({ granteeUserId: GRANTEE_ID, targetProfessionalId: randomUUID(), accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 404 });

        await expect(
            service.createGrant({ granteeUserId: GRANTEE_ID, targetProfessionalId: INACTIVE_ID, accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('deve criar, barrar duplicidade ativa (409), renovar após expiração, listar e revogar com auditoria', async () => {
        const baseTime = new Date('2026-12-16T12:00:00.000Z');
        vi.useFakeTimers();
        vi.setSystemTime(baseTime);

        const created = await service.createGrant(
            {
                granteeUserId: GRANTEE_ID,
                targetProfessionalId: PROF_ID,
                accessLevel: 'manage',
                expiresAt: new Date(baseTime.getTime() + 60 * 60 * 1000),
                reason: 'Cobertura de férias',
            },
            ADMIN_ID,
        );
        expect(created.accessLevel).toBe('manage');
        expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.APPOINTMENT_GRANT_CREATED && a.entityId === created.id)).toBe(true);

        // Ativo -> 409
        await expect(
            service.createGrant({ granteeUserId: GRANTEE_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: null }, ADMIN_ID),
        ).rejects.toMatchObject({ statusCode: 409 });

        // Após expirar -> substitui
        vi.setSystemTime(new Date(baseTime.getTime() + 2 * 60 * 60 * 1000));
        const renewed = await service.createGrant(
            { granteeUserId: GRANTEE_ID, targetProfessionalId: PROF_ID, accessLevel: 'read', expiresAt: null, reason: 'Acesso contínuo' },
            ADMIN_ID,
        );
        expect(renewed.id).not.toBe(created.id);
        expect(grantsRepo.items).toHaveLength(1);

        const list = await service.listGrants({ granteeUserId: GRANTEE_ID, includeExpired: false }, ADMIN_ID);
        expect(list).toHaveLength(1);
        expect(list[0].id).toBe(renewed.id);

        await service.revokeGrant(renewed.id, ADMIN_ID);
        expect(grantsRepo.items).toHaveLength(0);
        expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.APPOINTMENT_GRANT_REVOKED && a.entityId === renewed.id)).toBe(true);

        await expect(service.revokeGrant(renewed.id, ADMIN_ID)).rejects.toMatchObject({ statusCode: 404 });
    });
});
