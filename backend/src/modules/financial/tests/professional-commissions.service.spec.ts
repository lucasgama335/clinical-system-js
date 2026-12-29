import { PERMISSIONS } from '@/common/constants/permissions';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { beforeEach, describe, expect, it } from 'vitest';
import { professionalCommissionsListQuerySchema } from '../schemas/financial-settings.schemas';
import { ProfessionalCommissionsService } from '../services/professional-commissions.service';
import { InMemoryProfessionalCommissionsRepository } from './repositories/in-memory-professional-commissions.repository';

const MANAGER_ID = '11111111-1111-4111-8111-111111111111';
const PROF_A_ID = '22222222-2222-4222-8222-222222222221';
const PROF_B_ID = '22222222-2222-4222-8222-222222222222';
const SERVICE_1_ID = '33333333-3333-4333-8333-333333333331';

describe('[UNIT TEST]: Módulo Financeiro - ProfessionalCommissionsService', () => {
    let repo: InMemoryProfessionalCommissionsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let service: ProfessionalCommissionsService;

    beforeEach(() => {
        repo = new InMemoryProfessionalCommissionsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        repo.professionals.set(PROF_A_ID, {
            id: PROF_A_ID,
            name: 'Dra. Ana Paula',
            email: 'ana@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRO',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '12345',
            departments: [{ id: 'd1', name: 'Odontologia' }],
        });
        repo.professionals.set(PROF_B_ID, {
            id: PROF_B_ID,
            name: 'Dr. Bruno Lima',
            email: 'bruno@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRM',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '67890',
            departments: [{ id: 'd2', name: 'Cardiologia' }],
        });
        repo.services.set(SERVICE_1_ID, {
            id: SERVICE_1_ID,
            name: 'Implante Dentário',
            category: 'procedure',
        });

        permissionsByUser = new Map([
            [MANAGER_ID, [PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]],
            [PROF_A_ID, [PERMISSIONS.FINANCIAL_SHOW]],
        ]);

        const mockPermissionsProvider = {
            getPermissions: async (userId: string) => permissionsByUser.get(userId) ?? [],
        } as unknown as IUserPermissionsProvider;

        service = new ProfessionalCommissionsService(repo, mockPermissionsProvider, auditService);
    });

    it('deve configurar regra padrão + exceções por serviço e restringir leitura quando usuário só tem financial:show', async () => {
        const updated = await service.upsert(
            PROF_A_ID,
            {
                defaultPercentageBps: 6000,
                commissionBase: 'gross',
                serviceExceptions: [{ serviceId: SERVICE_1_ID, percentageBps: 7000 }],
            },
            MANAGER_ID,
        );

        expect(updated.rule?.defaultPercentageBps).toBe(6000);
        expect(updated.rule?.commissionBase).toBe('gross');
        expect(updated.serviceExceptions).toHaveLength(1);
        expect(updated.serviceExceptions[0]?.percentageBps).toBe(7000);

        const managerList = await service.list({ page: 1, limit: 20 }, MANAGER_ID);
        expect(managerList.commissions).toHaveLength(2);
        expect(managerList.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });

        const selfList = await service.list({ page: 1, limit: 20 }, PROF_A_ID);
        expect(selfList.commissions).toHaveLength(1);
        expect(selfList.commissions[0]?.professional.id).toBe(PROF_A_ID);
        expect(selfList.meta.total).toBe(1);

        expect(auditRepo.items[0]?.action).toBe(AUDIT_ACTIONS.PROFESSIONAL_COMMISSION_UPDATED);
    });

    it('deve paginar a listagem de profissionais e aplicar busca por nome, e-mail ou departamento', async () => {
        for (let index = 0; index < 5; index += 1) {
            const id = `44444444-4444-4444-8444-44444444444${index}`;
            repo.professionals.set(id, {
                id,
                name: `Profissional ${index}`,
                email: `prof${index}@clinica.com`,
                isActive: true,
                professionalCouncilType: null,
                professionalCouncilState: null,
                professionalCouncilNumber: null,
                departments: index === 3 ? [{ id: 'd3', name: 'Ortopedia' }] : [],
            });
        }

        const firstPage = await service.list({ page: 1, limit: 3 }, MANAGER_ID);
        expect(firstPage.commissions).toHaveLength(3);
        expect(firstPage.meta).toEqual({ page: 1, limit: 3, total: 7, totalPages: 3 });

        const secondPage = await service.list({ page: 2, limit: 3 }, MANAGER_ID);
        expect(secondPage.commissions).toHaveLength(3);
        const ids = new Set([...firstPage.commissions, ...secondPage.commissions].map((c) => c.professional.id));
        expect(ids.size).toBe(6);

        const lastPage = await service.list({ page: 3, limit: 3 }, MANAGER_ID);
        expect(lastPage.commissions).toHaveLength(1);

        const byName = await service.list({ page: 1, limit: 20, search: 'Bruno' }, MANAGER_ID);
        expect(byName.commissions.map((c) => c.professional.id)).toEqual([PROF_B_ID]);

        const byEmail = await service.list({ page: 1, limit: 20, search: 'ana@clinica' }, MANAGER_ID);
        expect(byEmail.commissions.map((c) => c.professional.id)).toEqual([PROF_A_ID]);

        const byDepartment = await service.list({ page: 1, limit: 20, search: 'Ortopedia' }, MANAGER_ID);
        expect(byDepartment.commissions).toHaveLength(1);
        expect(byDepartment.commissions[0]?.professional.name).toBe('Profissional 3');
    });

    it('deve retornar regra padrão de 70% e base líquida para profissional sem regra persistida', async () => {
        const list = await service.list({ page: 1, limit: 20 }, MANAGER_ID);
        const profB = list.commissions.find((c) => c.professional.id === PROF_B_ID);
        expect(profB?.rule?.defaultPercentageBps).toBe(7000);
        expect(profB?.rule?.commissionBase).toBe('net');
    });

    it('deve validar paginação e busca na query da listagem de regras de repasse', () => {
        expect(professionalCommissionsListQuerySchema.parse({})).toMatchObject({
            page: 1,
            limit: 20,
        });
        expect(
            professionalCommissionsListQuerySchema.parse({ page: '2', limit: '15', search: '  Ana  ' }),
        ).toMatchObject({ page: 2, limit: 15, search: 'Ana' });
        expect(professionalCommissionsListQuerySchema.parse({ search: '   ' }).search).toBeUndefined();
        expect(() => professionalCommissionsListQuerySchema.parse({ page: 0 })).toThrow();
        expect(() => professionalCommissionsListQuerySchema.parse({ limit: 101 })).toThrow();
    });

    it('deve retornar 404 para profissional inexistente e 400 para serviço inválido', async () => {
        await expect(
            service.upsert('99999999-9999-4999-8999-999999999999', { defaultPercentageBps: 5000, commissionBase: 'net', serviceExceptions: [] }, MANAGER_ID),
        ).rejects.toMatchObject({ statusCode: 404 });

        await expect(
            service.upsert(
                PROF_A_ID,
                {
                    defaultPercentageBps: 5000,
                    commissionBase: 'net',
                    serviceExceptions: [{ serviceId: '99999999-9999-4999-8999-999999999999', percentageBps: 5500 }],
                },
                MANAGER_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
    });
});
