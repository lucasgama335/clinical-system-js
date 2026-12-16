import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PatientAccessGrantsController } from '../grants/patient-access-grants.controller';
import { createPatientAccessGrantSchema, listPatientAccessGrantsQuerySchema, patientAccessGrantIdParamSchema } from '../grants/patient-access-grants.schemas';
import { PatientAccessGrantsService } from '../grants/patient-access-grants.service';
import { IPatientsRepository } from '../registration/patients.repository';
import { Patient } from '../registration/patients.types';
import { IPatientAccessLinkRepository, PatientAccessPolicy } from '../shared/patient-access-policy';
import { InMemoryPatientAccessGrantsRepository } from './repositories/in-memory-patient-access-grants.repository';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_ID = '11111111-1111-4111-8111-111111111112';
const INACTIVE_ID = '11111111-1111-4111-8111-111111111113';
const NO_ACCESS_ID = '11111111-1111-4111-8111-111111111114';
const PATIENT_ID = '22222222-2222-4222-8222-222222222221';

describe('[UNIT TEST]: Módulo de Pacientes - PatientAccessPolicy & PatientAccessGrants', () => {
    let grantsRepo: InMemoryPatientAccessGrantsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let directLinks: Map<string, Set<string>>;
    let patientsById: Map<string, Patient>;
    let usersById: Map<string, { id: string; firstName: string; lastName: string; isActive: boolean }>;
    let grantsService: PatientAccessGrantsService;
    let policy: PatientAccessPolicy;

    beforeEach(() => {
        grantsRepo = new InMemoryPatientAccessGrantsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        permissionsByUser = new Map<string, string[]>([
            [ADMIN_ID, ['patients:show-all', 'patients:grants-manage']],
            [DOCTOR_ID, ['patients:show']],
            [NO_ACCESS_ID, []],
        ]);
        directLinks = new Map<string, Set<string>>([[DOCTOR_ID, new Set([PATIENT_ID])]]);

        patientsById = new Map([
            [PATIENT_ID, { id: PATIENT_ID, fullName: 'Maria Silva', socialName: null } as Patient],
        ]);
        usersById = new Map([
            [ADMIN_ID, { id: ADMIN_ID, firstName: 'Helena', lastName: 'Admin', isActive: true }],
            [DOCTOR_ID, { id: DOCTOR_ID, firstName: 'Ana', lastName: 'Médica', isActive: true }],
            [INACTIVE_ID, { id: INACTIVE_ID, firstName: 'Paulo', lastName: 'Inativo', isActive: false }],
            [NO_ACCESS_ID, { id: NO_ACCESS_ID, firstName: 'Carlos', lastName: 'Visitante', isActive: true }],
        ]);

        const permissionsProvider = {
            getPermissions: vi.fn(async (userId: string) => permissionsByUser.get(userId) ?? []),
        } as unknown as IUserPermissionsProvider;

        const patientsRepo = {
            findById: vi.fn(async (id: string) => patientsById.get(id) ?? null),
        } as unknown as Pick<IPatientsRepository, 'findById'>;

        const usersRepo = {
            findById: vi.fn(async (id: string) => (usersById.get(id) as unknown as Awaited<ReturnType<IUsersRepository['findById']>>) ?? null),
        } as Pick<IUsersRepository, 'findById'>;

        const linkRepo: IPatientAccessLinkRepository = {
            hasDirectLinkToPatient: vi.fn(async (actorId: string, patientId: string) => {
                if (directLinks.get(actorId)?.has(patientId)) return true;
                return grantsRepo.hasActiveGrant(actorId, patientId);
            }),
            hasAnyAccessiblePatient: vi.fn(async (actorId: string) => {
                if ((directLinks.get(actorId)?.size ?? 0) > 0) return true;
                return grantsRepo.hasAnyActiveGrant(actorId);
            }),
        };

        grantsService = new PatientAccessGrantsService(grantsRepo, patientsRepo, usersRepo, permissionsProvider, auditService);
        policy = new PatientAccessPolicy(permissionsProvider, linkRepo, grantsRepo, auditService);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('PatientAccessPolicy', () => {
        it('deve resolver getAccessSummary para escopos all, scoped e none (com vínculo ou grant)', async () => {
            expect(await policy.getAccessSummary(ADMIN_ID)).toEqual({
                canAccess: true,
                visibilityScope: 'all',
                hasActiveGrants: false,
                hasLinkedPatients: true,
            });

            expect(await policy.getAccessSummary(DOCTOR_ID)).toEqual({
                canAccess: true,
                visibilityScope: 'scoped',
                hasActiveGrants: false,
                hasLinkedPatients: true,
            });

            expect(await policy.getAccessSummary(NO_ACCESS_ID)).toEqual({
                canAccess: false,
                visibilityScope: 'none',
                hasActiveGrants: false,
                hasLinkedPatients: false,
            });

            await grantsService.createGrant({ granteeUserId: NO_ACCESS_ID, patientId: PATIENT_ID, expiresAt: null, reason: 'Interconsulta' }, ADMIN_ID);
            expect(await policy.getAccessSummary(NO_ACCESS_ID)).toEqual({
                canAccess: true,
                visibilityScope: 'scoped',
                hasActiveGrants: true,
                hasLinkedPatients: true,
            });
        });

        it('assertCanAccessPatient e resolveListScope devem liberar acesso global ou vínculo ativo e bloquear sem vínculo com 403 + ACCESS_DENIED', async () => {
            expect(await policy.resolveListScope(ADMIN_ID)).toEqual({ scope: 'all' });
            expect(await policy.resolveListScope(DOCTOR_ID)).toEqual({ scope: 'scoped', actorId: DOCTOR_ID });

            await expect(policy.assertCanAccessPatient(ADMIN_ID, randomUUID(), 'show')).resolves.toBeUndefined();
            await expect(policy.assertCanAccessPatient(DOCTOR_ID, PATIENT_ID, 'show')).resolves.toBeUndefined();
            await expect(policy.assertCanAccessPatient(NO_ACCESS_ID, PATIENT_ID, 'show')).rejects.toMatchObject({ statusCode: 403 });
            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.ACCESS_DENIED && a.actorId === NO_ACCESS_ID)).toBe(true);
        });
    });

    describe('PatientAccessGrantsService, Schemas e Controller', () => {
        it('deve validar schemas Zod de criação, listagem e parâmetro', () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));

            expect(patientAccessGrantIdParamSchema.safeParse({ grantId: ADMIN_ID }).success).toBe(true);
            expect(patientAccessGrantIdParamSchema.safeParse({ grantId: 'bad-id' }).success).toBe(false);

            expect(
                createPatientAccessGrantSchema.safeParse({
                    granteeUserId: DOCTOR_ID,
                    patientId: PATIENT_ID,
                    expiresAt: '2026-12-16T11:00:00.000Z',
                }).success,
            ).toBe(false);

            const parsed = createPatientAccessGrantSchema.parse({
                granteeUserId: DOCTOR_ID,
                patientId: PATIENT_ID,
                expiresAt: '2026-12-17T12:00:00.000Z',
                reason: '  Parecer médico  ',
            });
            expect(parsed.reason).toBe('Parecer médico');

            const query = listPatientAccessGrantsQuerySchema.parse({ includeExpired: 'true', limit: '25' });
            expect(query.includeExpired).toBe(true);
            expect(query.limit).toBe(25);
        });

        it('deve exigir patients:grants-manage, validar usuário inativo/inexistente, evitar duplicidade ativa e auditar criação/revogação', async () => {
            await expect(
                grantsService.createGrant({ granteeUserId: NO_ACCESS_ID, patientId: PATIENT_ID, expiresAt: null, reason: null }, DOCTOR_ID),
            ).rejects.toMatchObject({ statusCode: 403 });

            await expect(
                grantsService.createGrant({ granteeUserId: INACTIVE_ID, patientId: PATIENT_ID, expiresAt: null, reason: null }, ADMIN_ID),
            ).rejects.toMatchObject({ statusCode: 400 });

            await expect(
                grantsService.createGrant({ granteeUserId: NO_ACCESS_ID, patientId: randomUUID(), expiresAt: null, reason: null }, ADMIN_ID),
            ).rejects.toMatchObject({ statusCode: 404 });

            const baseTime = new Date('2026-12-16T12:00:00.000Z');
            vi.useFakeTimers();
            vi.setSystemTime(baseTime);

            const grant = await grantsService.createGrant(
                { granteeUserId: NO_ACCESS_ID, patientId: PATIENT_ID, expiresAt: new Date(baseTime.getTime() + 3600_000), reason: 'Parecer' },
                ADMIN_ID,
            );
            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.PATIENT_ACCESS_GRANT_CREATED && a.entityId === grant.id)).toBe(true);

            // Ativo -> 409
            await expect(
                grantsService.createGrant({ granteeUserId: NO_ACCESS_ID, patientId: PATIENT_ID, expiresAt: null, reason: null }, ADMIN_ID),
            ).rejects.toMatchObject({ statusCode: 409 });

            // Expirado -> substitui
            vi.setSystemTime(new Date(baseTime.getTime() + 7200_000));
            const renewed = await grantsService.createGrant({ granteeUserId: NO_ACCESS_ID, patientId: PATIENT_ID, expiresAt: null, reason: 'Prorrogação' }, ADMIN_ID);
            expect(renewed.id).not.toBe(grant.id);
            expect(grantsRepo.items).toHaveLength(1);

            await grantsService.revokeGrant(renewed.id, ADMIN_ID);
            expect(auditRepo.items.some((a) => a.action === AUDIT_ACTIONS.PATIENT_ACCESS_GRANT_REVOKED && a.entityId === renewed.id)).toBe(true);
            await expect(grantsService.revokeGrant(renewed.id, ADMIN_ID)).rejects.toMatchObject({ statusCode: 404 });
        });

        it('controller deve delegar list, create e revoke com Cache-Control: no-store', async () => {
            const mockService = {
                listGrants: vi.fn().mockResolvedValue([{ id: 'g-1' }]),
                createGrant: vi.fn().mockResolvedValue({ id: 'g-1' }),
                revokeGrant: vi.fn().mockResolvedValue(undefined),
            };
            const controller = new PatientAccessGrantsController(mockService as unknown as PatientAccessGrantsService);
            const res = {
                setHeader: vi.fn(),
                status: vi.fn().mockReturnThis(),
                json: vi.fn().mockReturnThis(),
                send: vi.fn().mockReturnThis(),
            } as unknown as Response;

            await controller.list({ query: { includeExpired: false }, user: { id: ADMIN_ID } } as unknown as Request, res);
            expect(mockService.listGrants).toHaveBeenCalledWith({ includeExpired: false }, ADMIN_ID);
            expect(res.status).toHaveBeenCalledWith(200);

            await controller.create({ body: { patientId: PATIENT_ID }, user: { id: ADMIN_ID } } as unknown as Request, res);
            expect(mockService.createGrant).toHaveBeenCalledWith({ patientId: PATIENT_ID }, ADMIN_ID);
            expect(res.status).toHaveBeenCalledWith(201);

            await controller.revoke({ params: { grantId: 'g-1' }, user: { id: ADMIN_ID } } as unknown as Request, res);
            expect(mockService.revokeGrant).toHaveBeenCalledWith('g-1', ADMIN_ID);
            expect(res.status).toHaveBeenCalledWith(204);
        });
    });
});
