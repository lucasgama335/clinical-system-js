import { PERMISSIONS } from '@/common/constants/permissions';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import type { AppointmentDetailView } from '@/modules/appointments/types/appointments.types';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinancialOrdersService } from '../services/financial-orders.service';
import { InMemoryClinicalServicesRepository } from './repositories/in-memory-clinical-services.repository';
import { InMemoryFinancialOrdersRepository } from './repositories/in-memory-financial-orders.repository';
import { InMemoryPaymentMethodsRepository } from './repositories/in-memory-payment-methods.repository';
import { InMemoryProfessionalCommissionsRepository } from './repositories/in-memory-professional-commissions.repository';

const OPERATOR_ID = '11111111-1111-4111-8111-111111111111';
const OPERATOR_WITH_DISCOUNT_ID = '11111111-1111-4111-8111-111111111112';
const PROF_ID = '22222222-2222-4222-8222-222222222221';
const PATIENT_ID = '33333333-3333-4333-8333-333333333331';
const APPOINTMENT_ID = '44444444-4444-4444-8444-444444444441';

describe('[UNIT TEST]: Módulo Financeiro - FinancialOrdersService', () => {
    let ordersRepo: InMemoryFinancialOrdersRepository;
    let servicesRepo: InMemoryClinicalServicesRepository;
    let paymentMethodsRepo: InMemoryPaymentMethodsRepository;
    let commissionsRepo: InMemoryProfessionalCommissionsRepository;
    let auditRepo: InMemoryAuditLogsRepository;
    let timelineRecorder: { record: ReturnType<typeof vi.fn> };
    let permissionsByUser: Map<string, string[]>;
    let serviceId: string;
    let pixId: string;
    let creditId: string;
    let service: FinancialOrdersService;

    beforeEach(async () => {
        ordersRepo = new InMemoryFinancialOrdersRepository();
        servicesRepo = new InMemoryClinicalServicesRepository();
        paymentMethodsRepo = new InMemoryPaymentMethodsRepository();
        commissionsRepo = new InMemoryProfessionalCommissionsRepository();
        auditRepo = new InMemoryAuditLogsRepository();
        const auditService = new AuditLogsService(auditRepo);
        timelineRecorder = { record: vi.fn(async () => undefined) };

        const svc = await servicesRepo.create({
            name: 'Avaliação Odontológica',
            category: 'consultation',
            cashPriceCents: 20000,
            installmentPriceCents: 22000,
            defaultMaterialCostCents: 2000,
            createdById: OPERATOR_ID,
        });
        serviceId = svc.id;

        const pix = await paymentMethodsRepo.create({
            name: 'Pix',
            pricingMode: 'cash',
            supportsInstallments: false,
            maxInstallments: 1,
            defaultFeeBps: 0,
            isActive: true,
            fees: [{ installments: 1, feeBps: 0 }],
            createdById: OPERATOR_ID,
        });
        pixId = pix.id;

        const credit = await paymentMethodsRepo.create({
            name: 'Cartão de Crédito',
            pricingMode: 'installment',
            supportsInstallments: true,
            maxInstallments: 6,
            defaultFeeBps: 300,
            isActive: true,
            fees: [
                { installments: 1, feeBps: 300 },
                { installments: 2, feeBps: 450 },
                { installments: 3, feeBps: 500 },
            ],
            createdById: OPERATOR_ID,
        });
        creditId = credit.id;

        commissionsRepo.professionals.set(PROF_ID, {
            id: PROF_ID,
            name: 'Dra. Ana',
            email: 'ana@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRO',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '1234',
            departments: [],
        });
        commissionsRepo.services.set(serviceId, {
            id: serviceId,
            name: svc.name,
            category: svc.category,
        });
        await commissionsRepo.upsert(PROF_ID, {
            defaultPercentageBps: 6000,
            commissionBase: 'net',
            serviceExceptions: [],
            updatedById: OPERATOR_ID,
        });

        permissionsByUser = new Map([
            [OPERATOR_ID, [PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE, PERMISSIONS.FINANCIAL_DELETE]],
            [OPERATOR_WITH_DISCOUNT_ID, [PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE, PERMISSIONS.FINANCIAL_DISCOUNT]],
            [PROF_ID, [PERMISSIONS.FINANCIAL_SHOW]],
        ]);

        const mockAppointmentsRepo = {
            findById: async (id: string) =>
                id === APPOINTMENT_ID
                    ? ({
                          id: APPOINTMENT_ID,
                          patientId: PATIENT_ID,
                          patientName: 'Maria Souza',
                          professionalId: PROF_ID,
                          professionalName: 'Dra. Ana',
                      } as AppointmentDetailView)
                    : null,
        } as Pick<IAppointmentsRepository, 'findById'>;

        const mockPatientsRepo = {
            findById: async (id: string) =>
                id === PATIENT_ID
                    ? ({
                          id: PATIENT_ID,
                          fullName: 'Maria Souza',
                          socialName: null,
                          coverageType: 'particular',
                      } as Patient)
                    : null,
        } as Pick<IPatientsRepository, 'findById'>;

        const mockUsersRepo = {
            findById: async () => null,
        } as Pick<IUsersRepository, 'findById'>;

        const mockPermissionsProvider = {
            getPermissions: async (uid: string) => permissionsByUser.get(uid) ?? [],
        } as unknown as IUserPermissionsProvider;

        service = new FinancialOrdersService(
            ordersRepo,
            servicesRepo,
            paymentMethodsRepo,
            commissionsRepo,
            mockAppointmentsRepo,
            mockPatientsRepo,
            mockUsersRepo,
            mockPermissionsProvider,
            auditService,
            timelineRecorder as unknown as IPatientTimelineRecorder,
        );
    });

    it('deve impedir desconto sem permissão financial:discount e detectar pagamento a prazo automaticamente', async () => {
        await expect(
            service.create(
                {
                    appointmentId: APPOINTMENT_ID,
                    discountCents: 1000,
                    items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                    payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 19000 }],
                },
                OPERATOR_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 403 });

        const order = await service.create(
            {
                appointmentId: APPOINTMENT_ID,
                discountCents: 2000,
                items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                payments: [
                    { paymentMethodId: pixId, installments: 1, grossAmountCents: 10000 },
                    { paymentMethodId: creditId, installments: 3, grossAmountCents: 10000 },
                ],
            },
            OPERATOR_WITH_DISCOUNT_ID,
        );

        // Credit 3x -> installment table (22000 - 2000 = 20000)
        expect(order.pricingMode).toBe('installment');
        expect(order.billingType).toBe('private');
        expect(order.status).toBe('paid');
        expect(order.grossTotalCents).toBe(20000);
        expect(order.totalFeeCents).toBe(500);
        expect(timelineRecorder.record).toHaveBeenCalledTimes(1);

        // Impede duplicidade de comanda ativa no mesmo agendamento
        await expect(
            service.create(
                {
                    appointmentId: APPOINTMENT_ID,
                    items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                    payments: [],
                },
                OPERATOR_WITH_DISCOUNT_ID,
            ),
        ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('deve permitir recebimento parcial posterior, bloquear alterações em item com payoutId fechado e auditar exclusão', async () => {
        const partial = await service.create(
            {
                patientId: PATIENT_ID,
                items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 8000 }],
            },
            OPERATOR_ID,
        );
        expect(partial.status).toBe('partial');

        const settled = await service.recordPayments(
            partial.id,
            {
                payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 12000 }],
                expectedUpdatedAt: partial.updatedAt.toISOString(),
            },
            OPERATOR_ID,
        );
        expect(settled.status).toBe('paid');
        expect(settled.totalPaidCents).toBe(20000);

        // Simula fechamento de repasse no item
        settled.items[0]!.payoutId = '99999999-9999-4999-8999-999999999999';
        await expect(service.update(settled.id, { notes: 'Tentativa após repasse' }, OPERATOR_ID)).rejects.toMatchObject({ statusCode: 409 });
        await expect(service.delete(settled.id, OPERATOR_ID)).rejects.toMatchObject({ statusCode: 409 });

        // Destrava e exclui
        settled.items[0]!.payoutId = null;
        await service.delete(settled.id, OPERATOR_ID);
        expect(await ordersRepo.findById(settled.id)).toBeNull();
        expect(auditRepo.items.some((i) => i.action === AUDIT_ACTIONS.FINANCIAL_ORDER_DELETED)).toBe(true);
    });

    it('deve bloquear por padrão e permitir forçar a exclusão de comanda de orçamento com pagamentos e repasse fechado', async () => {
        const BUDGET_ID = '55555555-5555-4555-8555-555555555555';
        const paid = await service.create(
            {
                patientId: PATIENT_ID,
                items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 20000 }],
            },
            OPERATOR_ID,
        );
        const stored = ordersRepo.orders.get(paid.id);
        if (!stored) throw new Error('Comanda não encontrada no repositório em memória.');
        stored.budgetId = BUDGET_ID;
        stored.items[0]!.payoutId = '66666666-6666-4666-8666-666666666666';

        await ordersRepo.transaction(async (tx) => {
            await expect(
                service.deleteForBudgetInTransaction(tx, BUDGET_ID, OPERATOR_ID),
            ).rejects.toMatchObject({ statusCode: 409, code: 'BUDGET_FINANCIAL_ORDER_IN_USE' });
            expect(await ordersRepo.findById(paid.id)).not.toBeNull();

            await service.deleteForBudgetInTransaction(tx, BUDGET_ID, OPERATOR_ID, { force: true });
        });

        expect(await ordersRepo.findById(paid.id)).toBeNull();
        expect(auditRepo.items.some((item) => item.action === AUDIT_ACTIONS.FINANCIAL_ORDER_DELETED)).toBe(true);
    });

    it('deve listar comandas com KPIs agregados, filtros e restringir scope own para financial:show', async () => {
        const OTHER_PROF_ID = '22222222-2222-4222-8222-222222222299';
        commissionsRepo.professionals.set(OTHER_PROF_ID, {
            id: OTHER_PROF_ID,
            name: 'Dr. Marcos',
            email: 'marcos@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRM',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '9999',
            departments: [],
        });

        await service.create(
            {
                patientName: 'Paciente Avulso 1',
                items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 20000 }],
            },
            OPERATOR_ID,
        );

        await service.create(
            {
                patientName: 'Paciente Outro Profissional',
                items: [{ serviceId, professionalId: OTHER_PROF_ID, quantity: 1 }],
                payments: [],
            },
            OPERATOR_ID,
        );

        const allResult = await service.list({ page: 1, limit: 20 }, OPERATOR_ID);
        expect(allResult.summary.scope).toBe('all');
        expect(allResult.summary.ordersCount).toBe(2);
        expect(allResult.summary.paidOrdersCount).toBe(1);
        expect(allResult.summary.grossBilledCents).toBe(40000);
        expect(allResult.summary.receivedPaidCents).toBe(20000);
        expect(allResult.summary.pendingBalanceCents).toBe(20000);

        const filteredByMethod = await service.list({ page: 1, limit: 20, paymentMethodId: pixId }, OPERATOR_ID);
        expect(filteredByMethod.meta.total).toBe(1);
        expect(filteredByMethod.orders[0]?.patientName).toBe('Paciente Avulso 1');

        // PROF_ID possui apenas financial:show -> scope 'own' mesmo se passar professionalId de outro profissional
        const ownResult = await service.list({ page: 1, limit: 20, professionalId: OTHER_PROF_ID }, PROF_ID);
        expect(ownResult.summary.scope).toBe('own');
        expect(ownResult.meta.total).toBe(1);
        expect(ownResult.orders[0]?.items[0]?.professionalId).toBe(PROF_ID);
    });

    it('deve impedir edição de lançamento cancelado e não vazar totais ou pagamentos de colegas no escopo próprio', async () => {
        const OTHER_PROF_ID = '22222222-2222-4222-8222-222222222288';
        commissionsRepo.professionals.set(OTHER_PROF_ID, {
            id: OTHER_PROF_ID,
            name: 'Dr. Colega',
            email: 'colega@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRM',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '8888',
            departments: [],
        });

        const multiOrder = await service.create(
            {
                patientName: 'Paciente Multiprofissional',
                items: [
                    { serviceId, professionalId: PROF_ID, quantity: 1 },
                    { serviceId, professionalId: OTHER_PROF_ID, quantity: 2 },
                ],
                payments: [{ paymentMethodId: pixId, installments: 1, grossAmountCents: 60000 }],
            },
            OPERATOR_ID,
        );

        const ownView = await service.show(multiOrder.id, PROF_ID);
        expect(ownView.items).toHaveLength(1);
        expect(ownView.items[0]?.professionalId).toBe(PROF_ID);
        expect(ownView.grossTotalCents).toBe(ownView.items[0]?.grossAmountCents);
        expect(ownView.subtotalCents).toBe((ownView.items[0]?.grossAmountCents ?? 0) + (ownView.items[0]?.allocatedDiscountCents ?? 0));
        expect(ownView.totalPaidCents).toBe(ownView.grossTotalCents);
        expect(ownView.payments).toEqual([]);

        const stored = ordersRepo.orders.get(multiOrder.id);
        if (!stored) throw new Error('Comanda não encontrada.');
        stored.status = 'cancelled';
        await expect(service.update(multiOrder.id, { notes: 'Tentativa em cancelado' }, OPERATOR_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'FINANCIAL_ORDER_CANCELLED',
        });
    });

    it('deve filtrar lançamentos e indicadores pelos profissionais vinculados aos departamentos selecionados', async () => {
        const OTHER_PROF_ID = '22222222-2222-4222-8222-222222222277';
        const DEPT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
        const DEPT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';

        commissionsRepo.professionals.set(OTHER_PROF_ID, {
            id: OTHER_PROF_ID,
            name: 'Dr. Outro Departamento',
            email: 'outro@clinica.com',
            isActive: true,
            professionalCouncilType: 'CRM',
            professionalCouncilState: 'SP',
            professionalCouncilNumber: '7777',
            departments: [],
        });
        await commissionsRepo.upsert(OTHER_PROF_ID, {
            defaultPercentageBps: 5000,
            commissionBase: 'net',
            serviceExceptions: [],
            updatedById: OPERATOR_ID,
        });
        ordersRepo.userDepartments.set(PROF_ID, [DEPT_A]);
        ordersRepo.userDepartments.set(OTHER_PROF_ID, [DEPT_B]);

        const orderA = await service.create(
            {
                patientName: 'Paciente Departamento A',
                items: [{ serviceId, professionalId: PROF_ID, quantity: 1 }],
                payments: [],
            },
            OPERATOR_ID,
        );
        const orderB = await service.create(
            {
                patientName: 'Paciente Departamento B',
                items: [{ serviceId, professionalId: OTHER_PROF_ID, quantity: 1 }],
                payments: [],
            },
            OPERATOR_ID,
        );

        const onlyDeptA = await service.list({ page: 1, limit: 20, departmentIds: [DEPT_A] }, OPERATOR_ID);
        expect(onlyDeptA.meta.total).toBe(1);
        expect(onlyDeptA.orders[0]?.id).toBe(orderA.id);
        expect(onlyDeptA.summary.grossBilledCents).toBe(orderA.grossTotalCents);

        const bothDepartments = await service.list({ page: 1, limit: 20, departmentIds: [DEPT_A, DEPT_B] }, OPERATOR_ID);
        expect(bothDepartments.meta.total).toBe(2);
        expect(bothDepartments.summary.grossBilledCents).toBe(orderA.grossTotalCents + orderB.grossTotalCents);
    });
});
