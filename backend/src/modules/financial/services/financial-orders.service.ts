import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { assertActorId } from '@/common/utils/assert-actor-id';
import type { TransactionClient } from '@/database';
import type { IAppointmentsRepository } from '@/modules/appointments/repositories/appointments.repository';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { CreateFinancialOrderFromBudgetInput, IBudgetFinancialOrderGateway } from '@/modules/patients/budgets/patient-budgets.gateway';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import { IPatientActivityTracker, noopPatientActivityTracker } from '@/modules/patients/shared/patient-activity-tracker';
import { IPatientTimelineRecorder, noopPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { IMetricsVersionInvalidator, noopMetricsVersionInvalidator } from '@/modules/metrics/utils/metrics-cache';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import type { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { calculateFinancialOrder, resolveAutoPricingMode, type CalculatorItemInput, type CalculatorPaymentInput } from '../domain/financial-calculator';
import {
    DEFAULT_PROFESSIONAL_COMMISSION_BASE,
    DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
} from '../domain/professional-commission-defaults';
import type { IClinicalServicesRepository } from '../repositories/clinical-services.repository';
import type { IFinancialOrdersRepository } from '../repositories/financial-orders.repository';
import type { IPaymentMethodsRepository } from '../repositories/payment-methods.repository';
import type { IProfessionalCommissionsRepository } from '../repositories/professional-commissions.repository';
import type {
    AddFinancialOrderPaymentsInput,
    CheckoutProfessionalOption,
    CreateFinancialOrderInput,
    FinancialBillingType,
    FinancialOrderItemInput,
    FinancialOrderPaymentInput,
    FinancialOrderView,
    FinancialOrdersListFilters,
    FinancialOrdersListResult,
    UpdateFinancialOrderInput,
} from '../types/financial-orders.types';
import type { FinancialPricingMode } from '../types/financial-settings.types';

const READ_ANY_ORDER_PERMISSIONS: readonly string[] = [PERMISSIONS.ALL, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE];

function formatCentsPtBr(cents: number): string {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatCouncilSubtitle(prof: {
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
    departments: { id: string; name: string }[];
}): string | null {
    if (prof.professionalCouncilType && prof.professionalCouncilState && prof.professionalCouncilNumber) {
        return `${prof.professionalCouncilType}-${prof.professionalCouncilState} ${prof.professionalCouncilNumber}`;
    }
    if (prof.departments.length > 0) {
        return prof.departments.map((d) => d.name).join(', ');
    }
    return null;
}

export function redactOrderForOwnScope(order: FinancialOrderView, actorId: string): FinancialOrderView {
    const ownItems = order.items
        .filter((item) => item.professionalId === actorId)
        .map((item) => ({
            ...item,
            clinicAmountCents: 0,
        }));
    const discountCents = ownItems.reduce((acc, item) => acc + item.allocatedDiscountCents, 0);
    const grossTotalCents = ownItems.reduce((acc, item) => acc + item.grossAmountCents, 0);
    const subtotalCents = grossTotalCents + discountCents;
    const totalFeeCents = ownItems.reduce((acc, item) => acc + item.allocatedFeeCents, 0);
    const totalMaterialCostCents = ownItems.reduce((acc, item) => acc + item.materialCostCents, 0);
    const netTotalCents = ownItems.reduce((acc, item) => acc + item.netAmountCents, 0);
    let totalPaidCents = 0;
    if (order.status === 'paid') {
        totalPaidCents = grossTotalCents;
    } else if (order.status === 'partial' && order.grossTotalCents > 0) {
        totalPaidCents = Math.min(grossTotalCents, Math.round((order.totalPaidCents * grossTotalCents) / order.grossTotalCents));
    }
    return {
        ...order,
        subtotalCents,
        discountCents,
        grossTotalCents,
        totalPaidCents,
        totalFeeCents,
        totalMaterialCostCents,
        netTotalCents,
        items: ownItems,
        payments: [],
    };
}

export class FinancialOrdersService implements IBudgetFinancialOrderGateway {
    constructor(
        private readonly financialOrdersRepository: IFinancialOrdersRepository,
        private readonly clinicalServicesRepository: IClinicalServicesRepository,
        private readonly paymentMethodsRepository: IPaymentMethodsRepository,
        private readonly professionalCommissionsRepository: IProfessionalCommissionsRepository,
        private readonly appointmentsRepository: Pick<IAppointmentsRepository, 'findById'>,
        private readonly patientsRepository: Pick<IPatientsRepository, 'findById'>,
        private readonly usersRepository: Pick<IUsersRepository, 'findById'>,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly patientTimelineRecorder: IPatientTimelineRecorder = noopPatientTimelineRecorder,
        private readonly departmentsRepository?: Pick<IDepartmentsRepository, 'findById'>,
        private readonly patientActivityTracker: IPatientActivityTracker = noopPatientActivityTracker,
        private readonly metricsVersionInvalidator: IMetricsVersionInvalidator = noopMetricsVersionInvalidator,
    ) {}

    private async resolveDepartmentSnapshot(departmentId: string | null | undefined): Promise<{ id: string | null; name: string | null }> {
        if (!departmentId) return { id: null, name: null };
        const department = await this.departmentsRepository?.findById(departmentId);
        if (!department) {
            throw new AppError('Departamento informado não foi encontrado.', 400);
        }
        return { id: department.id, name: department.name };
    }

    async getCheckoutContext(actorId: string): Promise<{ professionals: CheckoutProfessionalOption[] }> {
        assertActorId(actorId);
        const commissions = await this.professionalCommissionsRepository.findAll();

        const professionals: CheckoutProfessionalOption[] = commissions
            .filter((entry) => entry.professional.isActive)
            .map((entry) => ({
                id: entry.professional.id,
                name: entry.professional.name,
                subtitle: formatCouncilSubtitle(entry.professional),
                departmentIds: entry.professional.departments.map((d) => d.id),
                defaultPercentageBps: entry.rule?.defaultPercentageBps ?? DEFAULT_PROFESSIONAL_COMMISSION_PERCENTAGE_BPS,
                commissionBase: entry.rule?.commissionBase ?? DEFAULT_PROFESSIONAL_COMMISSION_BASE,
                serviceExceptions: entry.serviceExceptions.map((exc) => ({
                    serviceId: exc.serviceId,
                    percentageBps: exc.percentageBps,
                })),
            }));

        return { professionals };
    }

    async list(filters: FinancialOrdersListFilters, actorId: string): Promise<FinancialOrdersListResult> {
        assertActorId(actorId);
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canReadAll = READ_ANY_ORDER_PERMISSIONS.some((p) => permissions.includes(p));
        const scope: 'all' | 'own' = canReadAll ? 'all' : 'own';
        const effectiveFilters: FinancialOrdersListFilters = canReadAll ? filters : { ...filters, professionalId: actorId };

        const { orders, total, summary } = await this.financialOrdersRepository.findManyAndSummarize(effectiveFilters, scope);
        const totalPages = Math.ceil(total / effectiveFilters.limit) || 1;

        return {
            orders: scope === 'own' ? orders.map((order) => redactOrderForOwnScope(order, actorId)) : orders,
            summary: scope === 'own' ? { ...summary, clinicNetCents: 0 } : summary,
            meta: {
                page: effectiveFilters.page,
                limit: effectiveFilters.limit,
                total,
                totalPages,
            },
        };
    }

    async show(orderId: string, actorId: string): Promise<FinancialOrderView> {
        assertActorId(actorId);
        const order = await this.financialOrdersRepository.findById(orderId);
        if (!order) {
            throw new AppError('Lançamento financeiro não encontrado.', 404);
        }

        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const canReadAny = READ_ANY_ORDER_PERMISSIONS.some((p) => permissions.includes(p));
        if (!canReadAny) {
            const hasOwnItem = order.items.some((item) => item.professionalId === actorId);
            if (!hasOwnItem) {
                throw new AppError('Você só pode visualizar lançamentos vinculados aos seus atendimentos.', 403);
            }
            return redactOrderForOwnScope(order, actorId);
        }

        return order;
    }

    private async assertDiscountPermission(discountCents: number, actorId: string): Promise<void> {
        if (discountCents <= 0) return;
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        if (permissions.includes(PERMISSIONS.ALL) || permissions.includes(PERMISSIONS.FINANCIAL_DISCOUNT)) {
            return;
        }
        throw new AppError('Você não possui permissão para conceder descontos no lançamento financeiro.', 403);
    }

    private async resolvePayments(inputs: readonly FinancialOrderPaymentInput[]): Promise<{ resolved: CalculatorPaymentInput[]; methodPricingModes: FinancialPricingMode[] }> {
        const allMethods = await this.paymentMethodsRepository.findMany();
        const methodById = new Map(allMethods.map((m) => [m.id, m]));

        const resolved: CalculatorPaymentInput[] = [];
        const methodPricingModes: FinancialPricingMode[] = [];

        for (const entry of inputs) {
            const method = methodById.get(entry.paymentMethodId);
            if (!method || !method.isActive) {
                throw new AppError('Meio de pagamento não encontrado ou inativo.', 400);
            }
            if (!method.supportsInstallments && entry.installments > 1) {
                throw new AppError(`O meio "${method.name}" não permite parcelamento.`, 400);
            }
            if (entry.installments > method.maxInstallments) {
                throw new AppError(`O meio "${method.name}" aceita no máximo ${method.maxInstallments}x.`, 400);
            }

            const feeEntry = method.fees.find((f) => f.installments === entry.installments);
            const feeBps = feeEntry ? feeEntry.feeBps : method.defaultFeeBps;

            methodPricingModes.push(method.pricingMode);
            resolved.push({
                paymentMethodId: method.id,
                paymentMethodName: method.name,
                installments: entry.installments,
                grossAmountCents: entry.grossAmountCents,
                feeBps,
                paidAt: entry.paidAt ?? new Date(),
            });
        }

        return { resolved, methodPricingModes };
    }

    private async resolveItems(
        inputs: readonly FinancialOrderItemInput[],
        pricingMode: FinancialPricingMode,
        actorId: string,
        defaultDepartment: { id: string | null; name: string | null } = { id: null, name: null },
    ): Promise<CalculatorItemInput[]> {
        const commissions = await this.professionalCommissionsRepository.findAll();
        const commissionMap = new Map(commissions.map((c) => [c.professional.id, c]));
        const resolved: CalculatorItemInput[] = [];

        for (const item of inputs) {
            let serviceName = item.serviceName?.trim() ?? '';
            let category = item.category;
            let unitPriceCents = item.unitPriceCents;
            let defaultMaterialCostTotal = 0;
            let catalogDepartment: { id: string; name: string } | null = null;

            if (item.serviceId) {
                const catalogService = await this.clinicalServicesRepository.findById(item.serviceId);
                if (!catalogService) {
                    throw new AppError('Serviço clínico informado não foi encontrado.', 400);
                }
                if (!serviceName) {
                    serviceName = catalogService.name;
                }
                if (!category) {
                    category = catalogService.category;
                }
                const catalogPriceCents = pricingMode === 'installment' ? catalogService.installmentPriceCents : catalogService.cashPriceCents;
                if (unitPriceCents === undefined) {
                    unitPriceCents = catalogPriceCents;
                } else if (unitPriceCents < catalogPriceCents) {
                    await this.assertDiscountPermission(catalogPriceCents - unitPriceCents, actorId);
                }
                defaultMaterialCostTotal = catalogService.defaultMaterialCostCents * item.quantity;
                if (catalogService.departmentId && catalogService.departmentName) {
                    catalogDepartment = {
                        id: catalogService.departmentId,
                        name: catalogService.departmentName,
                    };
                }
            }

            if (!serviceName || !category || unitPriceCents === undefined) {
                throw new AppError('Dados incompletos para o item de serviço informado.', 400);
            }

            const profEntry = commissionMap.get(item.professionalId);
            let professionalName = profEntry?.professional.name;
            if (!professionalName) {
                const user = await this.usersRepository.findById(item.professionalId);
                if (!user) {
                    throw new AppError('Profissional executor informado não foi encontrado.', 400);
                }
                professionalName = `${user.firstName} ${user.lastName}`.trim();
            }

            const rule = profEntry?.rule;
            const exception = item.serviceId ? profEntry?.serviceExceptions.find((exc) => exc.serviceId === item.serviceId) : undefined;

            resolved.push({
                serviceId: item.serviceId ?? null,
                serviceName,
                category,
                professionalId: item.professionalId,
                professionalName,
                departmentId: defaultDepartment.id ?? catalogDepartment?.id ?? null,
                departmentName: defaultDepartment.id ? defaultDepartment.name : (catalogDepartment?.name ?? null),
                quantity: item.quantity,
                unitPriceCents,
                materialCostCents: item.materialCostCents ?? defaultMaterialCostTotal,
                materialCostNotes: item.materialCostNotes ?? null,
                commissionBase: rule?.commissionBase ?? 'net',
                professionalPercentageBps: exception?.percentageBps ?? rule?.defaultPercentageBps ?? 0,
            });
        }

        return resolved;
    }

    async create(input: CreateFinancialOrderInput, actorId: string): Promise<FinancialOrderView> {
        assertActorId(actorId);

        const discountCents = input.discountCents ?? 0;
        await this.assertDiscountPermission(discountCents, actorId);

        let patientId: string | null = input.patientId ?? null;
        let patientName = input.patientName?.trim() || '';
        const appointmentId: string | null = input.appointmentId ?? null;
        let billingType: FinancialBillingType = input.billingType ?? 'private';
        let defaultDepartment: { id: string | null; name: string | null } = {
            id: null,
            name: null,
        };

        if (appointmentId) {
            const appointment = await this.appointmentsRepository.findById(appointmentId, false);
            if (!appointment) {
                throw new AppError('Agendamento vinculado não foi encontrado.', 404);
            }

            const existingForAppointment = await this.financialOrdersRepository.findActiveByAppointmentId(appointmentId);
            if (existingForAppointment) {
                throw new AppError('Já existe um lançamento financeiro ativo para este agendamento.', 409);
            }

            patientId = patientId ?? appointment.patientId;
            if (!patientName) {
                patientName = appointment.patientName;
            }
            if (appointment.departmentId) {
                defaultDepartment = {
                    id: appointment.departmentId,
                    name: appointment.departmentName,
                };
            }
        }

        if (patientId) {
            const patient = await this.patientsRepository.findById(patientId);
            if (!patient) {
                throw new AppError('Paciente informado não foi encontrado.', 404);
            }
            if (!patientName) {
                patientName = patient.socialName?.trim() || patient.fullName;
            }
            if (!input.billingType) {
                billingType = patient.coverageType === 'convenio' ? 'insurance' : 'private';
            }
        }

        if (patientName.length < 2) {
            throw new AppError('Informe o paciente ou o nome para o lançamento financeiro.', 400);
        }

        const explicitDepartment = await this.resolveDepartmentSnapshot(input.departmentId);
        if (!defaultDepartment.id && explicitDepartment.id) {
            defaultDepartment = explicitDepartment;
        }

        const { resolved: resolvedPayments, methodPricingModes } = await this.resolvePayments(input.payments);
        const pricingMode = input.pricingMode ?? resolveAutoPricingMode(methodPricingModes);
        const resolvedItems = await this.resolveItems(input.items, pricingMode, actorId, defaultDepartment);

        const calculated = calculateFinancialOrder({
            items: resolvedItems,
            payments: resolvedPayments,
            discountCents,
            settleZeroOrder: input.settleZeroOrder,
        });

        const occurredAt = input.occurredAt ?? new Date();

        const createdOrder = await this.financialOrdersRepository.transaction(async (tx) => {
            const created = await this.financialOrdersRepository.create(
                {
                    patientId,
                    patientName,
                    appointmentId,
                    billingType,
                    pricingMode,
                    notes: input.notes ?? null,
                    occurredAt,
                    actorId,
                    calculated,
                },
                tx,
            );

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_ORDER_CREATED,
                    entityType: 'financial_order',
                    entityId: created.id,
                    subjectId: created.patientId,
                    metadata: {
                        appointmentId: created.appointmentId,
                        status: created.status,
                        grossTotalCents: created.grossTotalCents,
                        totalPaidCents: created.totalPaidCents,
                        totalFeeCents: created.totalFeeCents,
                        totalMaterialCostCents: created.totalMaterialCostCents,
                    },
                },
                tx,
            );

            if (created.payments.length > 0) {
                await this.auditLogger.record(
                    {
                        actorId,
                        action: AUDIT_ACTIONS.FINANCIAL_PAYMENT_RECORDED,
                        entityType: 'financial_order',
                        entityId: created.id,
                        subjectId: created.patientId,
                        metadata: {
                            paymentsCount: created.payments.length,
                            totalPaidCents: created.totalPaidCents,
                        },
                    },
                    tx,
                );
            }

            if (created.patientId) {
                await this.patientTimelineRecorder.record(
                    {
                        patientId: created.patientId,
                        actorId,
                        category: 'financial',
                        visibility: 'administrative',
                        action: created.status === 'paid' ? PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_PAID : PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_CREATED,
                        title: created.status === 'paid' ? 'Pagamento financeiro registrado' : 'Lançamento financeiro criado',
                        summary: `Total ${formatCentsPtBr(created.grossTotalCents)} · Pago ${formatCentsPtBr(created.totalPaidCents)}`,
                        entityType: 'financial_order',
                        entityId: created.id,
                        occurredAt: created.occurredAt,
                    },
                    tx,
                );
            }

            if (created.patientId) {
                await this.patientActivityTracker.touchActivity(
                    {
                        patientId: created.patientId,
                        activityType: 'financial_order',
                        occurredAt: created.occurredAt,
                    },
                    tx,
                );
            }

            return created;
        });
        this.metricsVersionInvalidator.invalidateFinancial();
        return createdOrder;
    }

    async createFromBudget(tx: TransactionClient, input: CreateFinancialOrderFromBudgetInput): Promise<{ id: string }> {
        await this.assertDiscountPermission(input.discountCents, input.actorId);
        const resolvedItems = await this.resolveItems(
            input.items.map((item) => ({
                serviceId: item.serviceId,
                serviceName: item.serviceName,
                category: item.category,
                professionalId: item.professionalId,
                quantity: 1,
                unitPriceCents: item.unitPriceCents,
            })),
            'cash',
            input.actorId,
        );
        const calculated = calculateFinancialOrder({
            items: resolvedItems,
            payments: [],
            discountCents: input.discountCents,
            settleZeroOrder: false,
        });
        const created = await this.financialOrdersRepository.create(
            {
                patientId: input.patientId,
                patientName: input.patientName,
                appointmentId: null,
                budgetId: input.budgetId,
                billingType: input.billingType,
                pricingMode: 'cash',
                notes: input.notes,
                occurredAt: input.occurredAt,
                actorId: input.actorId,
                calculated,
            },
            tx,
        );

        await this.auditLogger.record(
            {
                actorId: input.actorId,
                action: AUDIT_ACTIONS.FINANCIAL_ORDER_CREATED,
                entityType: 'financial_order',
                entityId: created.id,
                subjectId: created.patientId,
                metadata: {
                    budgetId: input.budgetId,
                    status: created.status,
                    grossTotalCents: created.grossTotalCents,
                    discountCents: created.discountCents,
                },
            },
            tx,
        );
        await this.patientTimelineRecorder.record(
            {
                patientId: input.patientId,
                actorId: input.actorId,
                category: 'financial',
                visibility: 'administrative',
                action: PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_CREATED,
                title: 'Lançamento financeiro criado pelo orçamento',
                summary: `Total ${formatCentsPtBr(created.grossTotalCents)}`,
                entityType: 'financial_order',
                entityId: created.id,
                metadata: { budgetId: input.budgetId },
                occurredAt: created.occurredAt,
            },
            tx,
        );
        this.metricsVersionInvalidator.invalidateFinancial();
        return { id: created.id };
    }

    async deleteForBudgetInTransaction(
        tx: TransactionClient,
        budgetId: string,
        actorId: string,
        options?: { force?: boolean },
    ): Promise<void> {
        const order = await this.financialOrdersRepository.findByBudgetIdForUpdate(budgetId, tx);
        if (!order) return;
        const force = options?.force === true;
        if (!force) {
            if (order.payments.length > 0 || order.totalPaidCents > 0 || order.status === 'paid') {
                throw new AppError(
                    'Este orçamento possui lançamento financeiro com pagamentos registrados e não pode ser excluído. Cancele ou ajuste o lançamento no Financeiro primeiro.',
                    409,
                    'BUDGET_FINANCIAL_ORDER_IN_USE',
                );
            }
            if (order.items.some((item) => item.payoutId !== null)) {
                throw new AppError(
                    'Este orçamento possui lançamento financeiro vinculado a um lote de repasse fechado e não pode ser excluído.',
                    409,
                    'BUDGET_FINANCIAL_ORDER_IN_USE',
                );
            }
        }
        await this.financialOrdersRepository.delete(order.id, tx, { force, requireUnpaid: !force });
        await this.auditLogger.record(
            {
                actorId,
                action: AUDIT_ACTIONS.FINANCIAL_ORDER_DELETED,
                entityType: 'financial_order',
                entityId: order.id,
                subjectId: order.patientId,
                metadata: {
                    budgetId,
                    cascadeFromBudget: true,
                    forced: force,
                    status: order.status,
                    paymentsCount: order.payments.length,
                    totalPaidCents: order.totalPaidCents,
                },
            },
            tx,
        );
        if (order.patientId) {
            await this.patientTimelineRecorder.record(
                {
                    patientId: order.patientId,
                    actorId,
                    category: 'financial',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_DELETED,
                    title: 'Lançamento financeiro excluído',
                    summary: 'Lançamento removido junto com o orçamento de origem.',
                    entityType: 'financial_order',
                    entityId: order.id,
                    metadata: { budgetId },
                    occurredAt: new Date(),
                },
                tx,
            );
        }
        this.metricsVersionInvalidator.invalidateFinancial();
    }

    async recordPayments(orderId: string, input: AddFinancialOrderPaymentsInput, actorId: string): Promise<FinancialOrderView> {
        assertActorId(actorId);

        const updatedOrder = await this.financialOrdersRepository.transaction(async (tx) => {
            const existing = await this.financialOrdersRepository.findByIdForUpdate(orderId, tx);
            if (!existing) {
                throw new AppError('Lançamento financeiro não encontrado.', 404);
            }

            if (input.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
                throw new AppError('Este lançamento foi alterado por outro usuário. Recarregue antes de salvar.', 409);
            }

            if (existing.items.some((item) => item.payoutId !== null)) {
                throw new AppError('Este lançamento pertence a um lote de repasse fechado. Estorne o lote de repasse para realizar alterações.', 409);
            }

            if (existing.status === 'paid' || existing.status === 'cancelled') {
                throw new AppError('Este lançamento já está quitado ou cancelado.', 409);
            }

            const { resolved: newPayments, methodPricingModes } = await this.resolvePayments(input.payments);
            const existingPayments: CalculatorPaymentInput[] = existing.payments.map((p) => ({
                paymentMethodId: p.paymentMethodId,
                paymentMethodName: p.paymentMethodName,
                installments: p.installments,
                grossAmountCents: p.grossAmountCents,
                feeBps: p.feeBps,
                paidAt: p.paidAt,
            }));

            const nextPricingMode = input.pricingMode ?? (existing.payments.length === 0 ? resolveAutoPricingMode(methodPricingModes) : existing.pricingMode);

            const itemInputs: CalculatorItemInput[] = [];
            for (const item of existing.items) {
                let nextUnitPriceCents = item.unitPriceCents;
                if (nextPricingMode !== existing.pricingMode && item.serviceId) {
                    const catalog = await this.clinicalServicesRepository.findById(item.serviceId);
                    if (catalog) {
                        nextUnitPriceCents = nextPricingMode === 'installment' ? catalog.installmentPriceCents : catalog.cashPriceCents;
                    }
                }
                itemInputs.push({
                    serviceId: item.serviceId,
                    serviceName: item.serviceName,
                    category: item.category,
                    professionalId: item.professionalId,
                    professionalName: item.professionalName,
                    departmentId: item.departmentId ?? null,
                    departmentName: item.departmentName ?? null,
                    quantity: item.quantity,
                    unitPriceCents: nextUnitPriceCents,
                    materialCostCents: item.materialCostCents,
                    materialCostNotes: item.materialCostNotes,
                    commissionBase: item.commissionBase,
                    professionalPercentageBps: item.professionalPercentageBps,
                });
            }

            const calculated = calculateFinancialOrder({
                items: itemInputs,
                payments: [...existingPayments, ...newPayments],
                discountCents: existing.discountCents,
            });

            const updated = await this.financialOrdersRepository.replaceOrderGraph(
                orderId,
                {
                    billingType: existing.billingType,
                    pricingMode: nextPricingMode,
                    notes: existing.notes,
                    occurredAt: existing.occurredAt,
                    actorId,
                    calculated,
                },
                tx,
            );

            if (!updated) {
                throw new AppError('Lançamento financeiro não encontrado.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_PAYMENT_RECORDED,
                    entityType: 'financial_order',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        addedPaymentsCount: newPayments.length,
                        status: updated.status,
                        totalPaidCents: updated.totalPaidCents,
                    },
                },
                tx,
            );

            if (updated.patientId) {
                await this.patientTimelineRecorder.record(
                    {
                        patientId: updated.patientId,
                        actorId,
                        category: 'financial',
                        visibility: 'administrative',
                        action: updated.status === 'paid' ? PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_PAID : PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_UPDATED,
                        title: updated.status === 'paid' ? 'Lançamento financeiro quitado' : 'Recebimento parcial registrado',
                        summary: `Total ${formatCentsPtBr(updated.grossTotalCents)} · Pago ${formatCentsPtBr(updated.totalPaidCents)}`,
                        entityType: 'financial_order',
                        entityId: updated.id,
                        occurredAt: new Date(),
                    },
                    tx,
                );
            }

            if (updated.patientId) {
                await this.patientActivityTracker.recalculate(updated.patientId, tx);
            }

            return updated;
        });
        this.metricsVersionInvalidator.invalidateFinancial();
        return updatedOrder;
    }

    async update(orderId: string, input: UpdateFinancialOrderInput, actorId: string): Promise<FinancialOrderView> {
        assertActorId(actorId);

        const changedFields = Object.keys(input).filter((k) => k !== 'expectedUpdatedAt' && input[k as keyof UpdateFinancialOrderInput] !== undefined);

        const updatedOrder = await this.financialOrdersRepository.transaction(async (tx) => {
            const existing = await this.financialOrdersRepository.findByIdForUpdate(orderId, tx);
            if (!existing) {
                throw new AppError('Lançamento financeiro não encontrado.', 404);
            }
            if (existing.status === 'cancelled') {
                throw new AppError('Lançamentos cancelados não podem ser editados.', 409, 'FINANCIAL_ORDER_CANCELLED');
            }

            if (input.expectedUpdatedAt && existing.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) {
                throw new AppError('Este lançamento foi alterado por outro usuário. Recarregue antes de salvar.', 409);
            }

            if (existing.items.some((item) => item.payoutId !== null)) {
                throw new AppError('Este lançamento pertence a um lote de repasse fechado e não pode ser alterado.', 409);
            }

            const nextDiscountCents = input.discountCents ?? existing.discountCents;
            if (nextDiscountCents > 0 && nextDiscountCents !== existing.discountCents) {
                await this.assertDiscountPermission(nextDiscountCents, actorId);
            }

            let resolvedPayments: CalculatorPaymentInput[];
            let methodPricingModes: FinancialPricingMode[] = [];

            if (input.payments !== undefined) {
                const paymentResolution = await this.resolvePayments(input.payments);
                resolvedPayments = paymentResolution.resolved;
                methodPricingModes = paymentResolution.methodPricingModes;
            } else {
                resolvedPayments = existing.payments.map((p) => ({
                    paymentMethodId: p.paymentMethodId,
                    paymentMethodName: p.paymentMethodName,
                    installments: p.installments,
                    grossAmountCents: p.grossAmountCents,
                    feeBps: p.feeBps,
                    paidAt: p.paidAt,
                }));
            }

            const nextPricingMode =
                input.pricingMode ?? (input.payments !== undefined && methodPricingModes.length > 0 ? resolveAutoPricingMode(methodPricingModes) : existing.pricingMode);

            let defaultDepartment: { id: string | null; name: string | null } = {
                id: null,
                name: null,
            };
            if (input.departmentId !== undefined) {
                defaultDepartment = await this.resolveDepartmentSnapshot(input.departmentId);
            } else if (existing.appointmentId) {
                const appointment = await this.appointmentsRepository.findById(existing.appointmentId, false);
                if (appointment?.departmentId) {
                    defaultDepartment = {
                        id: appointment.departmentId,
                        name: appointment.departmentName,
                    };
                }
            }
            if (input.departmentId === undefined && !defaultDepartment.id && existing.items.length > 0) {
                const first = existing.items[0];
                const allSame = existing.items.every((item) => item.departmentId === first.departmentId && item.departmentName === first.departmentName);
                if (allSame && first.departmentId) {
                    defaultDepartment = { id: first.departmentId, name: first.departmentName };
                }
            }

            let resolvedItems: CalculatorItemInput[];
            if (input.items !== undefined) {
                resolvedItems = await this.resolveItems(input.items, nextPricingMode, actorId, defaultDepartment);
            } else {
                resolvedItems = [];
                for (const item of existing.items) {
                    let unitPriceCents = item.unitPriceCents;
                    if (nextPricingMode !== existing.pricingMode && item.serviceId) {
                        const catalog = await this.clinicalServicesRepository.findById(item.serviceId);
                        if (catalog) {
                            unitPriceCents = nextPricingMode === 'installment' ? catalog.installmentPriceCents : catalog.cashPriceCents;
                        }
                    }
                    resolvedItems.push({
                        serviceId: item.serviceId,
                        serviceName: item.serviceName,
                        category: item.category,
                        professionalId: item.professionalId,
                        professionalName: item.professionalName,
                        departmentId: item.departmentId ?? null,
                        departmentName: item.departmentName ?? null,
                        quantity: item.quantity,
                        unitPriceCents,
                        materialCostCents: item.materialCostCents,
                        materialCostNotes: item.materialCostNotes,
                        commissionBase: item.commissionBase,
                        professionalPercentageBps: item.professionalPercentageBps,
                    });
                }
            }

            const calculated = calculateFinancialOrder({
                items: resolvedItems,
                payments: resolvedPayments,
                discountCents: nextDiscountCents,
            });

            const nextBillingType = input.billingType ?? existing.billingType;
            const nextNotes = input.notes !== undefined ? input.notes : existing.notes;
            const nextOccurredAt = input.occurredAt ?? existing.occurredAt;

            const updated = await this.financialOrdersRepository.replaceOrderGraph(
                orderId,
                {
                    billingType: nextBillingType,
                    pricingMode: nextPricingMode,
                    notes: nextNotes,
                    occurredAt: nextOccurredAt,
                    actorId,
                    calculated,
                },
                tx,
            );

            if (!updated) {
                throw new AppError('Lançamento financeiro não encontrado.', 404);
            }

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_ORDER_UPDATED,
                    entityType: 'financial_order',
                    entityId: updated.id,
                    subjectId: updated.patientId,
                    metadata: {
                        changedFields,
                        status: updated.status,
                        grossTotalCents: updated.grossTotalCents,
                        totalPaidCents: updated.totalPaidCents,
                    },
                },
                tx,
            );

            if (updated.patientId) {
                await this.patientTimelineRecorder.record(
                    {
                        patientId: updated.patientId,
                        actorId,
                        category: 'financial',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_UPDATED,
                        title: 'Lançamento financeiro atualizado',
                        summary: `Total ${formatCentsPtBr(updated.grossTotalCents)} · Pago ${formatCentsPtBr(updated.totalPaidCents)}`,
                        entityType: 'financial_order',
                        entityId: updated.id,
                        occurredAt: new Date(),
                    },
                    tx,
                );
            }

            if (updated.patientId) {
                await this.patientActivityTracker.recalculate(updated.patientId, tx);
            }

            return updated;
        });
        this.metricsVersionInvalidator.invalidateFinancial();
        return updatedOrder;
    }

    async delete(orderId: string, actorId: string): Promise<void> {
        assertActorId(actorId);

        await this.financialOrdersRepository.transaction(async (tx) => {
            const existing = await this.financialOrdersRepository.findByIdForUpdate(orderId, tx);
            if (!existing) {
                throw new AppError('Lançamento financeiro não encontrado.', 404);
            }
            if (existing.status === 'cancelled') {
                throw new AppError('Lançamentos cancelados não podem ser editados.', 409, 'FINANCIAL_ORDER_CANCELLED');
            }

            if (existing.items.some((item) => item.payoutId !== null)) {
                throw new AppError('Este lançamento pertence a um lote de repasse fechado e não pode ser excluído.', 409);
            }

            await this.financialOrdersRepository.delete(orderId, tx);

            await this.auditLogger.record(
                {
                    actorId,
                    action: AUDIT_ACTIONS.FINANCIAL_ORDER_DELETED,
                    entityType: 'financial_order',
                    entityId: existing.id,
                    subjectId: existing.patientId,
                    metadata: {
                        appointmentId: existing.appointmentId,
                        status: existing.status,
                        grossTotalCents: existing.grossTotalCents,
                        totalPaidCents: existing.totalPaidCents,
                    },
                },
                tx,
            );

            if (existing.patientId) {
                await this.patientTimelineRecorder.record(
                    {
                        patientId: existing.patientId,
                        actorId,
                        category: 'financial',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.FINANCIAL_ORDER_DELETED,
                        title: 'Lançamento financeiro excluído',
                        summary: `Total anterior: ${formatCentsPtBr(existing.grossTotalCents)}`,
                        entityType: 'financial_order',
                        entityId: existing.id,
                        occurredAt: new Date(),
                    },
                    tx,
                );
            }

            if (existing.patientId) {
                await this.patientActivityTracker.recalculate(existing.patientId, tx);
            }
        });
        this.metricsVersionInvalidator.invalidateFinancial();
    }
}
