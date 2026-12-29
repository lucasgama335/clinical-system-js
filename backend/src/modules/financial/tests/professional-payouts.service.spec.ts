import { PERMISSIONS } from '@/common/constants/permissions';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinancialOrdersService } from '../services/financial-orders.service';
import { ProfessionalPayoutsService } from '../services/professional-payouts.service';
import { InMemoryClinicalServicesRepository } from './repositories/in-memory-clinical-services.repository';
import { InMemoryFinancialOrdersRepository } from './repositories/in-memory-financial-orders.repository';
import { InMemoryPaymentMethodsRepository } from './repositories/in-memory-payment-methods.repository';
import { InMemoryProfessionalCommissionsRepository } from './repositories/in-memory-professional-commissions.repository';
import { InMemoryProfessionalPayoutsRepository } from './repositories/in-memory-professional-payouts.repository';

const MANAGER_ID = '11111111-1111-4111-8111-111111111111';
const PROF_A_ID = '22222222-2222-4222-8222-222222222221';
const PROF_B_ID = '22222222-2222-4222-8222-222222222222';

describe('[UNIT TEST]: Módulo Financeiro - ProfessionalPayoutsService', () => {
    let ordersRepo: InMemoryFinancialOrdersRepository;
    let payoutsRepo: InMemoryProfessionalPayoutsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let ordersService: FinancialOrdersService;
    let payoutsService: ProfessionalPayoutsService;
    let serviceId: string;
    let creditId: string;

    beforeEach(async () => {
        ordersRepo = new InMemoryFinancialOrdersRepository();
        payoutsRepo = new InMemoryProfessionalPayoutsRepository(ordersRepo);
        const servicesRepo = new InMemoryClinicalServicesRepository();
        const paymentMethodsRepo = new InMemoryPaymentMethodsRepository();
        const commissionsRepo = new InMemoryProfessionalCommissionsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        const auditService = new AuditLogsService(auditRepo);

        const svc = await servicesRepo.create({
            name: 'Prótese Unitária',
            category: 'procedure',
            cashPriceCents: 100000,
            installmentPriceCents: 100000,
            defaultMaterialCostCents: 20000,
            createdById: MANAGER_ID,
        });
        serviceId = svc.id;

        const credit = await paymentMethodsRepo.create({
            name: 'Cartão de Crédito',
            pricingMode: 'installment',
            supportsInstallments: true,
            maxInstallments: 6,
            defaultFeeBps: 500,
            isActive: true,
            fees: [{ installments: 1, feeBps: 500 }],
            createdById: MANAGER_ID,
        });
        creditId = credit.id;

        for (const prof of [
            {
                id: PROF_A_ID,
                name: 'Dra. Ana Paula',
                email: 'ana@clinica.com',
                professionalCouncilType: 'CRO',
                professionalCouncilState: 'SP',
                professionalCouncilNumber: '12345',
            },
            {
                id: PROF_B_ID,
                name: 'Dr. Bruno Silva',
                email: 'bruno@clinica.com',
                professionalCouncilType: 'CRO',
                professionalCouncilState: 'SP',
                professionalCouncilNumber: '67890',
            },
        ]) {
            payoutsRepo.professionals.set(prof.id, prof);
            commissionsRepo.professionals.set(prof.id, { ...prof, isActive: true, departments: [] });
            await commissionsRepo.upsert(prof.id, {
                defaultPercentageBps: 5000,
                commissionBase: 'net',
                serviceExceptions: [],
                updatedById: MANAGER_ID,
            });
        }
        commissionsRepo.services.set(serviceId, {
            id: serviceId,
            name: svc.name,
            category: svc.category,
        });

        const permissionsByUser = new Map<string, string[]>([
            [
                MANAGER_ID,
                [PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE, PERMISSIONS.FINANCIAL_DELETE, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE],
            ],
            [PROF_A_ID, [PERMISSIONS.FINANCIAL_SHOW]],
        ]);

        const mockPerms = {
            getPermissions: async (uid: string) => permissionsByUser.get(uid) ?? [],
        } as unknown as IUserPermissionsProvider;

        ordersService = new FinancialOrdersService(
            ordersRepo,
            servicesRepo,
            paymentMethodsRepo,
            commissionsRepo,
            { findById: async () => null } as Pick<IAppointmentsRepository, 'findById'>,
            { findById: async () => null } as Pick<IPatientsRepository, 'findById'>,
            { findById: async () => null } as Pick<IUsersRepository, 'findById'>,
            mockPerms,
            auditService,
        );

        payoutsService = new ProfessionalPayoutsService(payoutsRepo, mockPerms, auditService);
    });

    it('deve filtrar extrato e histórico de repasses pelos departamentos dos profissionais', async () => {
        const DEPT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
        const DEPT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
        payoutsRepo.userDepartments.set(PROF_A_ID, [DEPT_A]);
        payoutsRepo.userDepartments.set(PROF_B_ID, [DEPT_B]);

        for (const professionalId of [PROF_A_ID, PROF_B_ID]) {
            await ordersService.create(
                {
                    patientName: `Paciente ${professionalId === PROF_A_ID ? 'A' : 'B'}`,
                    occurredAt: new Date('2026-12-10T14:00:00.000Z'),
                    items: [{ serviceId, professionalId, quantity: 1 }],
                    payments: [{ paymentMethodId: creditId, installments: 1, grossAmountCents: 100000 }],
                },
                MANAGER_ID,
            );
        }

        const statementA = await payoutsService.getStatement({ departmentIds: [DEPT_A] }, MANAGER_ID);
        expect(statementA.professionals.map((entry) => entry.professional.id)).toEqual([PROF_A_ID]);
        expect(statementA.totals.eligibleItemsCount).toBe(1);

        const statementBoth = await payoutsService.getStatement({ departmentIds: [DEPT_A, DEPT_B] }, MANAGER_ID);
        expect(statementBoth.professionals.map((entry) => entry.professional.id).sort()).toEqual([PROF_A_ID, PROF_B_ID].sort());

        const payoutA = await payoutsService.create(
            { professionalId: PROF_A_ID, periodStart: '2026-12-01', periodEnd: '2026-12-31' },
            MANAGER_ID,
        );
        await payoutsService.create(
            { professionalId: PROF_B_ID, periodStart: '2026-12-01', periodEnd: '2026-12-31' },
            MANAGER_ID,
        );

        const historyA = await payoutsService.list({ page: 1, limit: 10, departmentIds: [DEPT_A] }, MANAGER_ID);
        expect(historyA.meta.total).toBe(1);
        expect(historyA.payouts[0]?.id).toBe(payoutA.id);
    });

    it('deve agrupar elegíveis vs aguardando quitação, fechar lote travando comanda e liberar ao estornar', async () => {
        const paidOrder = await ordersService.create(
            {
                patientName: 'Paciente Quitado',
                occurredAt: new Date('2026-12-10T14:00:00.000Z'),
                items: [{ serviceId, professionalId: PROF_A_ID, quantity: 1 }],
                payments: [{ paymentMethodId: creditId, installments: 1, grossAmountCents: 100000 }],
            },
            MANAGER_ID,
        );

        await ordersService.create(
            {
                patientName: 'Paciente Parcial',
                occurredAt: new Date('2026-12-11T14:00:00.000Z'),
                items: [{ serviceId, professionalId: PROF_A_ID, quantity: 1 }],
                payments: [{ paymentMethodId: creditId, installments: 1, grossAmountCents: 30000 }],
            },
            MANAGER_ID,
        );

        await ordersService.create(
            {
                patientName: 'Paciente Prof B',
                occurredAt: new Date('2026-12-12T14:00:00.000Z'),
                items: [{ serviceId, professionalId: PROF_B_ID, quantity: 1 }],
                payments: [{ paymentMethodId: creditId, installments: 1, grossAmountCents: 100000 }],
            },
            MANAGER_ID,
        );

        // Prof A só vê próprios itens e não vê margem da clínica
        const ownStatement = await payoutsService.getStatement({}, PROF_A_ID);
        expect(ownStatement.scope).toBe('own');
        expect(ownStatement.professionals).toHaveLength(1);
        const profAEntry = ownStatement.professionals[0]!;
        expect(profAEntry.eligible.itemsCount).toBe(1);
        expect(profAEntry.awaitingSettlement.itemsCount).toBe(1);
        expect(profAEntry.eligible.clinicTotalCents).toBe(0);
        // 100000 - 5000 taxa - 20000 material = 75000 base * 50% = 37500
        expect(profAEntry.eligible.professionalTotalCents).toBe(37500);

        // Manager fecha lote para Prof A
        const closedPayout = await payoutsService.create(
            {
                professionalId: PROF_A_ID,
                periodStart: '2026-12-01',
                periodEnd: '2026-12-31',
                notes: 'Repasse dezembro',
            },
            MANAGER_ID,
        );
        expect(closedPayout.status).toBe('paid');
        expect(closedPayout.itemsCount).toBe(1);
        expect(closedPayout.professionalTotalCents).toBe(37500);
        expect(closedPayout.clinicTotalCents).toBe(37500);
        expect(closedPayout.itemsSnapshot).toHaveLength(1);

        // Tentar fechar novamente falha com 409
        await expect(payoutsService.create({ professionalId: PROF_A_ID, periodStart: '2026-12-01', periodEnd: '2026-12-31' }, MANAGER_ID)).rejects.toMatchObject({
            statusCode: 409,
        });

        // Comanda vinculada ao lote fechado bloqueia edição e exclusão
        await expect(ordersService.delete(paidOrder.id, MANAGER_ID)).rejects.toMatchObject({
            statusCode: 409,
        });

        // Estorno reabre itens e permite alteração novamente
        const reopened = await payoutsService.reopen(closedPayout.id, { reason: 'Ajuste no valor de laboratório' }, MANAGER_ID);
        expect(reopened.status).toBe('cancelled');
        expect(reopened.cancellationReason).toBe('Ajuste no valor de laboratório');

        const reloadedOrder = await ordersRepo.findById(paidOrder.id);
        expect(reloadedOrder?.items[0]?.payoutId).toBeNull();

        await ordersService.delete(paidOrder.id, MANAGER_ID);
        expect(await ordersRepo.findById(paidOrder.id)).toBeNull();

        const actions = auditRepo.items.map((l) => l.action);
        expect(actions).toContain(AUDIT_ACTIONS.PROFESSIONAL_PAYOUT_CREATED);
        expect(actions).toContain(AUDIT_ACTIONS.PROFESSIONAL_PAYOUT_REOPENED);
    });
});
