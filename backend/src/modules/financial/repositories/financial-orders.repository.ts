import { AppError } from '@/common/exceptions/AppError';
import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { financialOrderItems, financialOrders, financialPayments } from '@/database/schema';
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import type { CalculatedOrderSummary } from '../domain/financial-calculator';
import type {
    FinancialBillingType,
    FinancialOrderItemView,
    FinancialOrderView,
    FinancialOrdersKpiSummary,
    FinancialOrdersListFilters,
    FinancialPaymentView,
} from '../types/financial-orders.types';
import type { FinancialPricingMode } from '../types/financial-settings.types';
import { buildProfessionalInDepartmentsSql } from './professional-department-filter';

export interface PersistFinancialOrderPayload {
    patientId: string | null;
    patientName: string;
    appointmentId: string | null;
    budgetId?: string | null;
    billingType: FinancialBillingType;
    pricingMode: FinancialPricingMode;
    notes: string | null;
    occurredAt: Date;
    actorId: string;
    calculated: CalculatedOrderSummary;
}

export interface IFinancialOrdersRepository {
    findById(id: string): Promise<FinancialOrderView | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<FinancialOrderView | null>;
    findActiveByAppointmentId(appointmentId: string): Promise<FinancialOrderView | null>;
    findByBudgetId(budgetId: string, db?: DatabaseType | TransactionClient): Promise<FinancialOrderView | null>;
    findByBudgetIdForUpdate(budgetId: string, db: TransactionClient): Promise<FinancialOrderView | null>;
    findManyAndSummarize(filters: FinancialOrdersListFilters, scope: 'all' | 'own'): Promise<{ orders: FinancialOrderView[]; total: number; summary: FinancialOrdersKpiSummary }>;
    create(data: PersistFinancialOrderPayload, db?: TransactionClient): Promise<FinancialOrderView>;
    replaceOrderGraph(
        id: string,
        data: Omit<PersistFinancialOrderPayload, 'patientId' | 'patientName' | 'appointmentId'>,
        db?: TransactionClient,
    ): Promise<FinancialOrderView | null>;
    delete(id: string, db?: TransactionClient, options?: { force?: boolean; requireUnpaid?: boolean }): Promise<void>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleFinancialOrdersRepository implements IFinancialOrdersRepository {
    constructor(private readonly db: DatabaseType) {}

    private async hydrateOrder(orderRow: typeof financialOrders.$inferSelect | undefined, db: DatabaseType | TransactionClient = this.db): Promise<FinancialOrderView | null> {
        if (!orderRow) return null;

        const [items, payments] = await Promise.all([
            db.select().from(financialOrderItems).where(eq(financialOrderItems.orderId, orderRow.id)).orderBy(asc(financialOrderItems.serviceName), asc(financialOrderItems.id)),
            db.select().from(financialPayments).where(eq(financialPayments.orderId, orderRow.id)).orderBy(asc(financialPayments.paidAt), asc(financialPayments.createdAt)),
        ]);

        return {
            ...orderRow,
            items,
            payments,
        };
    }

    async findById(id: string, db: DatabaseType | TransactionClient = this.db): Promise<FinancialOrderView | null> {
        const [orderRow] = await db.select().from(financialOrders).where(eq(financialOrders.id, id)).limit(1);
        return this.hydrateOrder(orderRow, db);
    }

    async findByIdForUpdate(id: string, db: TransactionClient): Promise<FinancialOrderView | null> {
        const [orderRow] = await db.select().from(financialOrders).where(eq(financialOrders.id, id)).for('update').limit(1);
        return this.hydrateOrder(orderRow, db);
    }

    async findActiveByAppointmentId(appointmentId: string, db: DatabaseType | TransactionClient = this.db): Promise<FinancialOrderView | null> {
        const [orderRow] = await db
            .select()
            .from(financialOrders)
            .where(and(eq(financialOrders.appointmentId, appointmentId), ne(financialOrders.status, 'cancelled')))
            .limit(1);

        return this.hydrateOrder(orderRow, db);
    }

    async findByBudgetId(budgetId: string, db: DatabaseType | TransactionClient = this.db): Promise<FinancialOrderView | null> {
        const [orderRow] = await db.select().from(financialOrders).where(eq(financialOrders.budgetId, budgetId)).limit(1);
        return this.hydrateOrder(orderRow, db);
    }

    async findByBudgetIdForUpdate(budgetId: string, db: TransactionClient): Promise<FinancialOrderView | null> {
        const [orderRow] = await db.select().from(financialOrders).where(eq(financialOrders.budgetId, budgetId)).for('update').limit(1);
        return this.hydrateOrder(orderRow, db);
    }

    async findManyAndSummarize(
        filters: FinancialOrdersListFilters,
        scope: 'all' | 'own',
    ): Promise<{ orders: FinancialOrderView[]; total: number; summary: FinancialOrdersKpiSummary }> {
        const conditions: SQL[] = [];

        if (filters.search) {
            conditions.push(ilike(financialOrders.patientName, `%${escapeLikePattern(filters.search)}%`));
        }
        if (filters.status) {
            conditions.push(eq(financialOrders.status, filters.status));
        }
        if (filters.billingType) {
            conditions.push(eq(financialOrders.billingType, filters.billingType));
        }
        if (filters.startDate) {
            conditions.push(gte(financialOrders.occurredAt, filters.startDate));
        }
        if (filters.endDate) {
            conditions.push(lte(financialOrders.occurredAt, filters.endDate));
        }
        const selectedDepartmentIds = filters.departmentIds ?? [];
        if (filters.professionalId || selectedDepartmentIds.length > 0) {
            const itemConditions: SQL[] = [];
            if (filters.professionalId) {
                itemConditions.push(sql`foi.professional_id = ${filters.professionalId}`);
            }
            if (selectedDepartmentIds.length > 0) {
                itemConditions.push(buildProfessionalInDepartmentsSql(sql`foi.professional_id`, selectedDepartmentIds));
            }
            conditions.push(
                sql`EXISTS (SELECT 1 FROM ${financialOrderItems} foi WHERE foi.order_id = ${financialOrders.id} AND ${sql.join(itemConditions, sql` AND `)})`,
            );
        }
        if (filters.paymentMethodId) {
            conditions.push(sql`EXISTS (SELECT 1 FROM ${financialPayments} fp WHERE fp.order_id = ${financialOrders.id} AND fp.payment_method_id = ${filters.paymentMethodId})`);
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const summaryConditions = [...conditions, ne(financialOrders.status, 'cancelled')];
        const summaryWhereClause = and(...summaryConditions);

        const itemSummaryConditions: SQL[] = [ne(financialOrders.status, 'cancelled'), ...conditions];
        if (filters.professionalId) {
            itemSummaryConditions.push(eq(financialOrderItems.professionalId, filters.professionalId));
        }
        if (selectedDepartmentIds.length > 0) {
            itemSummaryConditions.push(buildProfessionalInDepartmentsSql(financialOrderItems.professionalId, selectedDepartmentIds));
        }
        const itemSummaryWhereClause = and(...itemSummaryConditions);

        const offset = (filters.page - 1) * filters.limit;

        const [orderRows, totalRows, orderAggRows, itemAggRows] = await Promise.all([
            this.db
                .select()
                .from(financialOrders)
                .where(whereClause)
                .orderBy(desc(financialOrders.occurredAt), desc(financialOrders.createdAt), desc(financialOrders.id))
                .limit(filters.limit)
                .offset(offset),
            this.db.select({ total: count() }).from(financialOrders).where(whereClause),
            this.db
                .select({
                    ordersCount: count(),
                    paidOrdersCount: sql<number>`COALESCE(COUNT(*) FILTER (WHERE ${financialOrders.status} = 'paid'), 0)`,
                    receivedPaidCents: sql<number>`COALESCE(SUM(${financialOrders.totalPaidCents}), 0)`,
                    pendingBalanceCents: sql<number>`COALESCE(SUM(${financialOrders.grossTotalCents} - ${financialOrders.totalPaidCents}), 0)`,
                })
                .from(financialOrders)
                .where(summaryWhereClause),
            this.db
                .select({
                    grossBilledCents: sql<number>`COALESCE(SUM(${financialOrderItems.grossAmountCents}), 0)`,
                    totalFeeCents: sql<number>`COALESCE(SUM(${financialOrderItems.allocatedFeeCents}), 0)`,
                    totalMaterialCostCents: sql<number>`COALESCE(SUM(${financialOrderItems.materialCostCents}), 0)`,
                    professionalCommissionCents: sql<number>`COALESCE(SUM(${financialOrderItems.professionalAmountCents}), 0)`,
                    clinicNetCents: sql<number>`COALESCE(SUM(${financialOrderItems.clinicAmountCents}), 0)`,
                    ownPaidItemsGrossCents: sql<number>`COALESCE(SUM(CASE WHEN ${financialOrders.status} = 'paid' THEN ${financialOrderItems.grossAmountCents} ELSE 0 END), 0)`,
                    ownPendingItemsGrossCents: sql<number>`COALESCE(SUM(CASE WHEN ${financialOrders.status} <> 'paid' THEN ${financialOrderItems.grossAmountCents} ELSE 0 END), 0)`,
                })
                .from(financialOrderItems)
                .innerJoin(financialOrders, eq(financialOrderItems.orderId, financialOrders.id))
                .where(itemSummaryWhereClause),
        ]);

        let hydratedOrders: FinancialOrderView[] = [];
        if (orderRows.length > 0) {
            const orderIds = orderRows.map((o) => o.id);
            const [itemRows, paymentRows] = await Promise.all([
                this.db
                    .select()
                    .from(financialOrderItems)
                    .where(inArray(financialOrderItems.orderId, orderIds))
                    .orderBy(asc(financialOrderItems.serviceName), asc(financialOrderItems.id)),
                this.db
                    .select()
                    .from(financialPayments)
                    .where(inArray(financialPayments.orderId, orderIds))
                    .orderBy(asc(financialPayments.paidAt), asc(financialPayments.createdAt)),
            ]);

            const itemsByOrder = new Map<string, FinancialOrderItemView[]>();
            for (const item of itemRows) {
                const list = itemsByOrder.get(item.orderId) ?? [];
                list.push(item);
                itemsByOrder.set(item.orderId, list);
            }

            const paymentsByOrder = new Map<string, FinancialPaymentView[]>();
            for (const pay of paymentRows) {
                const list = paymentsByOrder.get(pay.orderId) ?? [];
                list.push(pay);
                paymentsByOrder.set(pay.orderId, list);
            }

            hydratedOrders = orderRows.map((orderRow) => ({
                ...orderRow,
                items: itemsByOrder.get(orderRow.id) ?? [],
                payments: paymentsByOrder.get(orderRow.id) ?? [],
            }));
        }

        const orderAgg = orderAggRows[0];
        const itemAgg = itemAggRows[0];

        const summary: FinancialOrdersKpiSummary = {
            scope,
            ordersCount: Number(orderAgg?.ordersCount ?? 0),
            paidOrdersCount: Number(orderAgg?.paidOrdersCount ?? 0),
            grossBilledCents: Number(itemAgg?.grossBilledCents ?? 0),
            receivedPaidCents: scope === 'own' ? Number(itemAgg?.ownPaidItemsGrossCents ?? 0) : Number(orderAgg?.receivedPaidCents ?? 0),
            pendingBalanceCents: scope === 'own' ? Number(itemAgg?.ownPendingItemsGrossCents ?? 0) : Number(orderAgg?.pendingBalanceCents ?? 0),
            totalFeeCents: Number(itemAgg?.totalFeeCents ?? 0),
            totalMaterialCostCents: Number(itemAgg?.totalMaterialCostCents ?? 0),
            professionalCommissionCents: Number(itemAgg?.professionalCommissionCents ?? 0),
            clinicNetCents: Number(itemAgg?.clinicNetCents ?? 0),
        };

        return {
            orders: hydratedOrders,
            total: Number(totalRows[0]?.total ?? 0),
            summary,
        };
    }

    async create(data: PersistFinancialOrderPayload, db: TransactionClient = this.db as unknown as TransactionClient): Promise<FinancialOrderView> {
        const { calculated } = data;
        const [inserted] = await db
            .insert(financialOrders)
            .values({
                patientId: data.patientId,
                patientName: data.patientName,
                appointmentId: data.appointmentId,
                budgetId: data.budgetId ?? null,
                billingType: data.billingType,
                pricingMode: data.pricingMode,
                status: calculated.status,
                subtotalCents: calculated.subtotalCents,
                discountCents: calculated.discountCents,
                grossTotalCents: calculated.grossTotalCents,
                totalPaidCents: calculated.totalPaidCents,
                totalFeeCents: calculated.totalFeeCents,
                totalMaterialCostCents: calculated.totalMaterialCostCents,
                netTotalCents: calculated.netTotalCents,
                notes: data.notes,
                occurredAt: data.occurredAt,
                createdById: data.actorId,
                updatedById: data.actorId,
            })
            .returning();

        if (calculated.items.length > 0) {
            await db.insert(financialOrderItems).values(
                calculated.items.map((item) => ({
                    orderId: inserted.id,
                    ...item,
                })),
            );
        }

        if (calculated.payments.length > 0) {
            await db.insert(financialPayments).values(
                calculated.payments.map((payment) => ({
                    orderId: inserted.id,
                    ...payment,
                    createdById: data.actorId,
                })),
            );
        }

        const hydrated = await this.hydrateOrder(inserted, db);
        if (!hydrated) {
            throw new Error('Falha ao carregar lançamento financeiro recém-criado.');
        }
        return hydrated;
    }

    async replaceOrderGraph(
        id: string,
        data: Omit<PersistFinancialOrderPayload, 'patientId' | 'patientName' | 'appointmentId'>,
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<FinancialOrderView | null> {
        const { calculated } = data;
        const [updated] = await db
            .update(financialOrders)
            .set({
                billingType: data.billingType,
                pricingMode: data.pricingMode,
                status: calculated.status,
                subtotalCents: calculated.subtotalCents,
                discountCents: calculated.discountCents,
                grossTotalCents: calculated.grossTotalCents,
                totalPaidCents: calculated.totalPaidCents,
                totalFeeCents: calculated.totalFeeCents,
                totalMaterialCostCents: calculated.totalMaterialCostCents,
                netTotalCents: calculated.netTotalCents,
                notes: data.notes,
                occurredAt: data.occurredAt,
                updatedById: data.actorId,
                updatedAt: new Date(),
            })
            .where(eq(financialOrders.id, id))
            .returning();

        if (!updated) return null;

        const paidOutItems = await db
            .select({ id: financialOrderItems.id })
            .from(financialOrderItems)
            .where(and(eq(financialOrderItems.orderId, id), sql`${financialOrderItems.payoutId} IS NOT NULL`))
            .limit(1);
        if (paidOutItems.length > 0) {
            throw new AppError('Este lançamento pertence a um lote de repasse fechado. Estorne o lote de repasse para realizar alterações.', 409);
        }

        await db.delete(financialOrderItems).where(eq(financialOrderItems.orderId, id));
        await db.delete(financialPayments).where(eq(financialPayments.orderId, id));

        if (calculated.items.length > 0) {
            await db.insert(financialOrderItems).values(
                calculated.items.map((item) => ({
                    orderId: id,
                    ...item,
                })),
            );
        }

        if (calculated.payments.length > 0) {
            await db.insert(financialPayments).values(
                calculated.payments.map((payment) => ({
                    orderId: id,
                    ...payment,
                    createdById: data.actorId,
                })),
            );
        }

        return this.hydrateOrder(updated, db);
    }

    async delete(
        id: string,
        db: TransactionClient = this.db as unknown as TransactionClient,
        options?: { force?: boolean; requireUnpaid?: boolean },
    ): Promise<void> {
        if (!options?.force) {
            const paidOutItems = await db
                .select({ id: financialOrderItems.id })
                .from(financialOrderItems)
                .where(and(eq(financialOrderItems.orderId, id), sql`${financialOrderItems.payoutId} IS NOT NULL`))
                .limit(1);
            if (paidOutItems.length > 0) {
                throw new AppError('Este lançamento pertence a um lote de repasse fechado e não pode ser excluído.', 409);
            }
        }
        const whereCondition = options?.requireUnpaid
            ? and(eq(financialOrders.id, id), eq(financialOrders.totalPaidCents, 0), ne(financialOrders.status, 'paid'))
            : eq(financialOrders.id, id);
        const deleted = await db.delete(financialOrders).where(whereCondition).returning({ id: financialOrders.id });
        if (options?.requireUnpaid && deleted.length === 0) {
            throw new AppError(
                'Este orçamento possui lançamento financeiro com pagamentos registrados e não pode ser excluído. Cancele ou ajuste o lançamento no Financeiro primeiro.',
                409,
                'BUDGET_FINANCIAL_ORDER_IN_USE',
            );
        }
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
