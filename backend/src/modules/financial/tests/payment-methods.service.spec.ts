import { PERMISSIONS } from '@/common/constants/permissions';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { beforeEach, describe, expect, it } from 'vitest';
import { PaymentMethodsService } from '../services/payment-methods.service';
import { InMemoryPaymentMethodsRepository } from './repositories/in-memory-payment-methods.repository';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const CHECKOUT_USER_ID = '22222222-2222-4222-8222-222222222222';
const DEPT_ODONTO_ID = '33333333-3333-4333-8333-333333333331';
const PROF_ANA_ID = '44444444-4444-4444-8444-444444444441';
const PROF_CARLOS_ID = '44444444-4444-4444-8444-444444444442';

describe('[UNIT TEST]: Módulo Financeiro - PaymentMethodsService', () => {
    let repo: InMemoryPaymentMethodsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let auditService: AuditLogsService;
    let permissionsByUser: Map<string, string[]>;
    let service: PaymentMethodsService;

    beforeEach(() => {
        repo = new InMemoryPaymentMethodsRepository();
        repo.departments.set(DEPT_ODONTO_ID, 'Odontologia');
        repo.professionals.set(PROF_ANA_ID, 'Dra. Ana');
        repo.professionals.set(PROF_CARLOS_ID, 'Dr. Carlos');
        repo.userDepartments.set(PROF_ANA_ID, [DEPT_ODONTO_ID]);
        auditRepo = new InMemoryAuditLogsRepository();
        auditService = new AuditLogsService(auditRepo);

        permissionsByUser = new Map([
            [ADMIN_ID, [PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]],
            [CHECKOUT_USER_ID, [PERMISSIONS.FINANCIAL_CREATE]],
        ]);

        const mockPermissionsProvider = {
            getPermissions: async (userId: string) => permissionsByUser.get(userId) ?? [],
        } as unknown as IUserPermissionsProvider;

        service = new PaymentMethodsService(repo, mockPermissionsProvider, auditService);
    });

    it('deve normalizar tabela de taxas de 1x até maxInstallments e filtrar ativos para operador', async () => {
        const credit = await service.create(
            {
                name: 'Cartão de Crédito',
                pricingMode: 'installment',
                supportsInstallments: true,
                maxInstallments: 4,
                defaultFeeBps: 299,
                isActive: true,
                fees: [
                    { installments: 1, feeBps: 299 },
                    { installments: 3, feeBps: 549 },
                ],
            },
            ADMIN_ID,
        );

        expect(credit.fees).toEqual([
            { installments: 1, feeBps: 299 },
            { installments: 2, feeBps: 299 },
            { installments: 3, feeBps: 549 },
            { installments: 4, feeBps: 299 },
        ]);

        await service.create(
            {
                name: 'Boleto Desativado',
                pricingMode: 'cash',
                supportsInstallments: false,
                maxInstallments: 1,
                defaultFeeBps: 150,
                isActive: false,
            },
            ADMIN_ID,
        );

        expect(await service.list(ADMIN_ID)).toHaveLength(2);
        const operatorVisible = await service.list(CHECKOUT_USER_ID, { isActive: false });
        expect(operatorVisible).toHaveLength(1);
        expect(operatorVisible[0]?.name).toBe('Cartão de Crédito');

        const updated = await service.update(
            credit.id,
            {
                maxInstallments: 2,
                fees: [
                    { installments: 1, feeBps: 310 },
                    { installments: 2, feeBps: 420 },
                ],
                expectedUpdatedAt: credit.updatedAt.toISOString(),
            },
            ADMIN_ID,
        );
        expect(updated.defaultFeeBps).toBe(310);
        expect(updated.fees).toHaveLength(2);

        const actions = auditRepo.items.map((l) => l.action);
        expect(actions).toContain(AUDIT_ACTIONS.PAYMENT_METHOD_CREATED);
        expect(actions).toContain(AUDIT_ACTIONS.PAYMENT_METHOD_UPDATED);
    });

    it('deve filtrar meios de pagamento vinculados a profissional, departamento ou globais', async () => {
        const pixGlobal = await service.create(
            {
                name: 'Pix Clínica',
                pricingMode: 'cash',
                supportsInstallments: false,
                maxInstallments: 1,
                defaultFeeBps: 0,
            },
            ADMIN_ID,
        );

        const pixOdonto = await service.create(
            {
                name: 'Pix Odontologia',
                pricingMode: 'cash',
                supportsInstallments: false,
                maxInstallments: 1,
                defaultFeeBps: 0,
                departmentIds: [DEPT_ODONTO_ID],
            },
            ADMIN_ID,
        );

        const carlosOnly = await service.create(
            {
                name: 'Link Dr. Carlos',
                pricingMode: 'cash',
                supportsInstallments: false,
                maxInstallments: 1,
                defaultFeeBps: 0,
                professionalIds: [PROF_CARLOS_ID],
            },
            ADMIN_ID,
        );

        const anaMethods = await service.list(CHECKOUT_USER_ID, { forProfessionalId: PROF_ANA_ID });
        expect(anaMethods.map((m) => m.id).sort()).toEqual([pixGlobal.id, pixOdonto.id].sort());

        const carlosMethods = await service.list(CHECKOUT_USER_ID, { forProfessionalId: PROF_CARLOS_ID });
        expect(carlosMethods.map((m) => m.id).sort()).toEqual([pixGlobal.id, carlosOnly.id].sort());
    });
});
