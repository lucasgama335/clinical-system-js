import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { beforeEach, describe, expect, it } from 'vitest';
import { ClinicalServicesService } from '../services/clinical-services.service';
import { InMemoryClinicalServicesRepository } from './repositories/in-memory-clinical-services.repository';

const MANAGER_ID = '11111111-1111-4111-8111-111111111111';
const RECEPTIONIST_ID = '22222222-2222-4222-8222-222222222222';
const DEPT_ODONTO_ID = '33333333-3333-4333-8333-333333333333';
const DEPT_FISIO_ID = '33333333-3333-4333-8333-333333333334';
const PROF_ANA_ID = '44444444-4444-4444-8444-444444444441';
const PROF_BRUNO_ID = '44444444-4444-4444-8444-444444444442';

describe('[UNIT TEST]: Módulo Financeiro - ClinicalServicesService', () => {
    let repo: InMemoryClinicalServicesRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let service: ClinicalServicesService;

    beforeEach(() => {
        repo = new InMemoryClinicalServicesRepository();
        repo.departments.set(DEPT_ODONTO_ID, 'Odontologia');
        repo.departments.set(DEPT_FISIO_ID, 'Fisioterapia');
        repo.professionals.set(PROF_ANA_ID, 'Dra. Ana');
        repo.professionals.set(PROF_BRUNO_ID, 'Dr. Bruno');
        repo.userDepartments.set(PROF_ANA_ID, [DEPT_ODONTO_ID]);
        repo.userDepartments.set(PROF_BRUNO_ID, [DEPT_FISIO_ID]);

        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        permissionsByUser = new Map([
            [MANAGER_ID, [PERMISSIONS.SERVICES_SHOW, PERMISSIONS.SERVICES_MANAGE]],
            [RECEPTIONIST_ID, [PERMISSIONS.APPOINTMENTS_CREATE]],
        ]);

        const mockPermissionsProvider = {
            getPermissions: async (userId: string) => permissionsByUser.get(userId) ?? [],
        } as unknown as IUserPermissionsProvider;

        const mockDepartmentsRepo = {
            listSummary: async () => [{ id: DEPT_ODONTO_ID, name: 'Odontologia' }],
        } as unknown as IDepartmentsRepository;

        service = new ClinicalServicesService(repo, mockDepartmentsRepo, mockPermissionsProvider, auditService);
    });

    it('deve criar, atualizar com concorrência otimista, filtrar por permissão e excluir serviço com auditoria', async () => {
        const created = await service.create(
            {
                name: 'Restauração em Resina',
                category: 'procedure',
                departmentId: DEPT_ODONTO_ID,
                cashPriceCents: 25000,
                installmentPriceCents: 28000,
                defaultMaterialCostCents: 4500,
                isActive: true,
                notes: 'Material incluso',
            },
            MANAGER_ID,
        );

        expect(created.departmentName).toBe('Odontologia');
        expect(created.defaultMaterialCostCents).toBe(4500);

        await service.create(
            {
                name: 'Consulta Inativa',
                category: 'consultation',
                cashPriceCents: 15000,
                installmentPriceCents: 17000,
                defaultMaterialCostCents: 0,
                isActive: false,
            },
            MANAGER_ID,
        );

        const managerList = await service.list({ page: 1, limit: 20 }, MANAGER_ID);
        expect(managerList.meta.total).toBe(2);

        const receptionistList = await service.list({ page: 1, limit: 20, isActive: false }, RECEPTIONIST_ID);
        expect(receptionistList.meta.total).toBe(1);
        expect(receptionistList.services[0]?.isActive).toBe(true);

        const staleTimestamp = new Date(created.updatedAt.getTime() - 5000).toISOString();
        await expect(service.update(created.id, { cashPriceCents: 26000, expectedUpdatedAt: staleTimestamp }, MANAGER_ID)).rejects.toMatchObject({ statusCode: 409 });

        const updated = await service.update(created.id, { cashPriceCents: 26000, expectedUpdatedAt: created.updatedAt.toISOString() }, MANAGER_ID);
        expect(updated.cashPriceCents).toBe(26000);

        await service.delete(created.id, MANAGER_ID);
        expect(await repo.findById(created.id)).toBeNull();

        const actions = auditRepo.items.map((log) => log.action);
        expect(actions).toContain(AUDIT_ACTIONS.SERVICE_CREATED);
        expect(actions).toContain(AUDIT_ACTIONS.SERVICE_UPDATED);
        expect(actions).toContain(AUDIT_ACTIONS.SERVICE_DELETED);
    });

    it('deve impedir duplicidade de nome case-insensitive e departamento inexistente', async () => {
        await service.create(
            {
                name: 'Consulta Nutricional',
                category: 'consultation',
                cashPriceCents: 20000,
                installmentPriceCents: 22000,
            },
            MANAGER_ID,
        );

        await expect(
            service.create(
                {
                    name: 'consulta nutricional',
                    category: 'consultation',
                    cashPriceCents: 20000,
                    installmentPriceCents: 22000,
                },
                MANAGER_ID,
            ),
        ).rejects.toBeInstanceOf(AppError);

        await expect(
            service.create(
                {
                    name: 'Exame de Bioimpedância',
                    category: 'exam',
                    departmentId: '99999999-9999-4999-8999-999999999999',
                    cashPriceCents: 9000,
                    installmentPriceCents: 10000,
                },
                MANAGER_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('deve sanitizar o nome do serviço com capitalizeWords e filtrar por vínculos (profissional, departamento ou sem vínculo)', async () => {
        const globalSvc = await service.create(
            {
                name: '  sESSÃO   dE   aVALIAÇÃO gERAL ',
                category: 'session',
                cashPriceCents: 12000,
                installmentPriceCents: 13000,
            },
            MANAGER_ID,
        );
        expect(globalSvc.name).toBe('Sessão De Avaliação Geral');

        const odontoSvc = await service.create(
            {
                name: 'limpeza e profilaxia',
                category: 'procedure',
                departmentIds: [DEPT_ODONTO_ID],
                cashPriceCents: 18000,
                installmentPriceCents: 20000,
            },
            MANAGER_ID,
        );
        expect(odontoSvc.name).toBe('Limpeza E Profilaxia');
        expect(odontoSvc.departments).toHaveLength(1);

        const brunoOnlySvc = await service.create(
            {
                name: 'SESSÃO DE PILATES CLÍNICO',
                category: 'session',
                professionalIds: [PROF_BRUNO_ID],
                cashPriceCents: 16000,
                installmentPriceCents: 18000,
            },
            MANAGER_ID,
        );
        expect(brunoOnlySvc.name).toBe('Sessão De Pilates Clínico');

        const anaScoped = await service.list({ page: 1, limit: 20, forProfessionalId: PROF_ANA_ID }, MANAGER_ID);
        expect(anaScoped.services.map((s) => s.id).sort()).toEqual([globalSvc.id, odontoSvc.id].sort());

        const brunoScoped = await service.list({ page: 1, limit: 20, forProfessionalId: PROF_BRUNO_ID }, MANAGER_ID);
        expect(brunoScoped.services.map((s) => s.id).sort()).toEqual([globalSvc.id, brunoOnlySvc.id].sort());
    });

    it('listForSelection deve retornar somente ativos e aplicar escopo no servidor conforme services:show-all', async () => {
        const globalSvc = await service.create(
            {
                name: 'Sessão Global',
                category: 'session',
                cashPriceCents: 10000,
                installmentPriceCents: 11000,
            },
            MANAGER_ID,
        );
        const odontoSvc = await service.create(
            {
                name: 'Limpeza Odontológica',
                category: 'procedure',
                departmentIds: [DEPT_ODONTO_ID],
                cashPriceCents: 18000,
                installmentPriceCents: 20000,
            },
            MANAGER_ID,
        );
        const brunoSvc = await service.create(
            {
                name: 'Pilates Clínico',
                category: 'session',
                professionalIds: [PROF_BRUNO_ID],
                cashPriceCents: 16000,
                installmentPriceCents: 18000,
            },
            MANAGER_ID,
        );
        await service.create(
            {
                name: 'Serviço Inativo',
                category: 'consultation',
                cashPriceCents: 9000,
                installmentPriceCents: 9500,
                isActive: false,
            },
            MANAGER_ID,
        );

        const showAllUserId = '55555555-5555-4555-8555-555555555555';
        const globalAdminId = '66666666-6666-4666-8666-666666666666';
        permissionsByUser.set(showAllUserId, [PERMISSIONS.SERVICES_SHOW_ALL]);
        permissionsByUser.set(globalAdminId, [PERMISSIONS.ALL]);

        // Com services:show-all, ignora o escopo enviado e retorna todo o catálogo ativo.
        const showAllList = await service.listForSelection(
            { page: 1, limit: 20, forProfessionalId: PROF_ANA_ID, forDepartmentId: DEPT_ODONTO_ID, isActive: false },
            showAllUserId,
        );
        expect(showAllList.services.map((s) => s.id).sort()).toEqual([globalSvc.id, odontoSvc.id, brunoSvc.id].sort());

        const superAdminList = await service.listForSelection(
            { page: 1, limit: 20, forProfessionalId: PROF_ANA_ID },
            globalAdminId,
        );
        expect(superAdminList.services.map((s) => s.id).sort()).toEqual([globalSvc.id, odontoSvc.id, brunoSvc.id].sort());

        // Sem a permissão, respeita o escopo informado (serviços vinculados + sem vínculo).
        const anaScoped = await service.listForSelection(
            { page: 1, limit: 20, forProfessionalId: PROF_ANA_ID },
            RECEPTIONIST_ID,
        );
        expect(anaScoped.services.map((s) => s.id).sort()).toEqual([globalSvc.id, odontoSvc.id].sort());

        const brunoScoped = await service.listForSelection(
            { page: 1, limit: 20, forProfessionalId: PROF_BRUNO_ID },
            RECEPTIONIST_ID,
        );
        expect(brunoScoped.services.map((s) => s.id).sort()).toEqual([globalSvc.id, brunoSvc.id].sort());

        // Sem contexto e sem a permissão, retorna apenas serviços sem vínculo.
        const unlinked = await service.listForSelection({ page: 1, limit: 20 }, RECEPTIONIST_ID);
        expect(unlinked.services.map((s) => s.id)).toEqual([globalSvc.id]);
    });

    it('listForSelection deve validar ator autenticado', async () => {
        await expect(service.listForSelection({ page: 1, limit: 20 }, '')).rejects.toMatchObject({
            statusCode: 401,
        });
    });
});
