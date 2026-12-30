import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { expenseCategories, expensePayments, financialExpenses, financialPartners, financialPayments, recurringExpenses } from '@/database/schema';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
    AddExpensePaymentDTO,
    CancelExpenseDTO,
    CashFlowPeriod,
    CashFlowSummary,
    CreateExpenseDTO,
    ExpensePaymentView,
    FinancialExpenseView,
    FinancialExpensesListFilters,
    FinancialExpensesListResult,
    FinancialExpenseStatus,
    UpdateExpenseDTO,
} from './expenses.types';

type DbExecutor = DatabaseType | TransactionClient;

export interface CashFlowAggregate {
    incomeReceivedCents: number;
    expensesPaidCents: number;
    openPayablesCents: number;
    overduePayablesCents: number;
    activeRecurringMonthlyCents: number;
}

export interface IFinancialExpensesRepository {
    findMany(filters: FinancialExpensesListFilters, todayIso: string): Promise<FinancialExpensesListResult>;
    findById(id: string): Promise<FinancialExpenseView | null>;
    findByIdForUpdate(id: string, db: TransactionClient): Promise<FinancialExpenseView | null>;
    create(data: CreateExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView>;
    update(id: string, data: UpdateExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    addPayment(data: AddExpensePaymentDTO, db?: TransactionClient): Promise<ExpensePaymentView>;
    findPaymentById(expenseId: string, paymentId: string, db?: TransactionClient): Promise<ExpensePaymentView | null>;
    removePayment(expenseId: string, paymentId: string, db?: TransactionClient): Promise<boolean>;
    syncPaymentSummary(expenseId: string, actorId: string, db?: TransactionClient): Promise<FinancialExpenseView | null>;
    cancel(id: string, data: CancelExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView | null>;
    getCashFlowAggregate(period: CashFlowPeriod, todayIso: string): Promise<CashFlowAggregate>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleFinancialExpensesRepository implements IFinancialExpensesRepository {
    constructor(private readonly db: DatabaseType) {}

    private buildConditions(filters: FinancialExpensesListFilters, todayIso: string): SQL[] {
        const conditions: SQL[] = [];

        if (filters.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(financialExpenses.description, pattern), ilike(financialPartners.name, pattern))!);
        }
        if (filters.status === 'open') {
            conditions.push(inArray(financialExpenses.status, ['pending', 'partial']));
        } else if (filters.status === 'overdue') {
            conditions.push(inArray(financialExpenses.status, ['pending', 'partial']));
            conditions.push(lt(financialExpenses.dueDate, todayIso));
        } else if (filters.status) {
            conditions.push(eq(financialExpenses.status, filters.status));
        }
        if (filters.supplierId) conditions.push(eq(financialExpenses.supplierId, filters.supplierId));
        if (filters.categoryId) conditions.push(eq(financialExpenses.categoryId, filters.categoryId));
        if (filters.professionalId) conditions.push(eq(financialExpenses.professionalId, filters.professionalId));
        if (filters.departmentId) conditions.push(eq(financialExpenses.departmentId, filters.departmentId));
        if (filters.origin) conditions.push(eq(financialExpenses.origin, filters.origin));
        if (filters.dueFrom) conditions.push(gte(financialExpenses.dueDate, filters.dueFrom));
        if (filters.dueTo) conditions.push(lte(financialExpenses.dueDate, filters.dueTo));

        return conditions;
    }

    private mapRow(
        row: {
            expense: typeof financialExpenses.$inferSelect;
            supplierName: string | null;
            categoryName: string;
        },
        todayIso: string,
        payments?: ExpensePaymentView[],
    ): FinancialExpenseView {
        const expense = row.expense;
        const remainingCents = Math.max(0, expense.amountCents - expense.paidTotalCents);
        return {
            ...expense,
            supplierName: row.supplierName ?? null,
            categoryName: row.categoryName,
            remainingCents,
            isOverdue: (expense.status === 'pending' || expense.status === 'partial') && expense.dueDate < todayIso,
            ...(payments !== undefined ? { payments } : {}),
        };
    }

    private async loadById(id: string, executor: DbExecutor, todayIso: string, includePayments: boolean): Promise<FinancialExpenseView | null> {
        const [row] = await executor
            .select({
                expense: financialExpenses,
                supplierName: financialPartners.name,
                categoryName: expenseCategories.name,
            })
            .from(financialExpenses)
            .leftJoin(financialPartners, eq(financialExpenses.supplierId, financialPartners.id))
            .innerJoin(expenseCategories, eq(financialExpenses.categoryId, expenseCategories.id))
            .where(eq(financialExpenses.id, id))
            .limit(1);

        if (!row) return null;

        if (!includePayments) {
            return this.mapRow(row, todayIso);
        }

        const payments = await executor
            .select()
            .from(expensePayments)
            .where(eq(expensePayments.expenseId, id))
            .orderBy(asc(expensePayments.paidAt), asc(expensePayments.createdAt));

        return this.mapRow(row, todayIso, payments);
    }

    async findMany(filters: FinancialExpensesListFilters, todayIso: string): Promise<FinancialExpensesListResult> {
        const offset = (filters.page - 1) * filters.limit;
        const conditions = this.buildConditions(filters, todayIso);
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const [summaryRow] = await this.db
            .select({
                totalCount: count(),
                totalAmountCents: sql<number>`COALESCE(SUM(${financialExpenses.amountCents}), 0)`,
                openCount: sql<number>`COALESCE(COUNT(*) FILTER (WHERE ${financialExpenses.status} IN ('pending', 'partial')), 0)`,
                openTotalCents: sql<number>`COALESCE(SUM(CASE WHEN ${financialExpenses.status} IN ('pending', 'partial') THEN ${financialExpenses.amountCents} - ${financialExpenses.paidTotalCents} ELSE 0 END), 0)`,
                overdueCount: sql<number>`COALESCE(COUNT(*) FILTER (WHERE ${financialExpenses.status} IN ('pending', 'partial') AND ${financialExpenses.dueDate} < ${todayIso}), 0)`,
                overdueTotalCents: sql<number>`COALESCE(SUM(CASE WHEN ${financialExpenses.status} IN ('pending', 'partial') AND ${financialExpenses.dueDate} < ${todayIso} THEN ${financialExpenses.amountCents} - ${financialExpenses.paidTotalCents} ELSE 0 END), 0)`,
                paidTotalCents: sql<number>`COALESCE(SUM(${financialExpenses.paidTotalCents}), 0)`,
            })
            .from(financialExpenses)
            .leftJoin(financialPartners, eq(financialExpenses.supplierId, financialPartners.id))
            .where(whereClause);

        const total = Number(summaryRow?.totalCount ?? 0);
        const summary = {
            totalCount: total,
            totalAmountCents: Number(summaryRow?.totalAmountCents ?? 0),
            openCount: Number(summaryRow?.openCount ?? 0),
            openTotalCents: Number(summaryRow?.openTotalCents ?? 0),
            overdueCount: Number(summaryRow?.overdueCount ?? 0),
            overdueTotalCents: Number(summaryRow?.overdueTotalCents ?? 0),
            paidTotalCents: Number(summaryRow?.paidTotalCents ?? 0),
        };

        if (total === 0 || offset >= total) {
            return { expenses: [], summary, total };
        }

        const orderBy =
            filters.orderBy === 'due_asc'
                ? [asc(financialExpenses.dueDate), asc(financialExpenses.id)]
                : filters.orderBy === 'due_desc'
                  ? [desc(financialExpenses.dueDate), desc(financialExpenses.id)]
                  : [desc(financialExpenses.createdAt), desc(financialExpenses.id)];

        const rows = await this.db
            .select({
                expense: financialExpenses,
                supplierName: financialPartners.name,
                categoryName: expenseCategories.name,
            })
            .from(financialExpenses)
            .leftJoin(financialPartners, eq(financialExpenses.supplierId, financialPartners.id))
            .innerJoin(expenseCategories, eq(financialExpenses.categoryId, expenseCategories.id))
            .where(whereClause)
            .orderBy(...orderBy)
            .limit(filters.limit)
            .offset(offset);

        return {
            expenses: rows.map((row) => this.mapRow(row, todayIso)),
            summary,
            total,
        };
    }

    async findById(id: string): Promise<FinancialExpenseView | null> {
        return this.loadById(id, this.db, this.todayIso(), true);
    }

    async findByIdForUpdate(id: string, db: TransactionClient): Promise<FinancialExpenseView | null> {
        const [locked] = await db
            .select({ id: financialExpenses.id })
            .from(financialExpenses)
            .where(eq(financialExpenses.id, id))
            .for('update')
            .limit(1);
        if (!locked) return null;
        return this.loadById(id, db, this.todayIso(), true);
    }

    async create(data: CreateExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(financialExpenses)
            .values({
                description: data.description,
                supplierId: data.supplierId,
                categoryId: data.categoryId,
                professionalId: data.professionalId,
                professionalName: data.professionalName,
                departmentId: data.departmentId,
                departmentName: data.departmentName,
                amountCents: data.amountCents,
                paidTotalCents: 0,
                status: 'pending',
                origin: 'one_off',
                dueDate: data.dueDate,
                competenceDate: null,
                notes: data.notes,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning({ id: financialExpenses.id });
        if (!created) throw new Error('Falha ao criar despesa.');

        const loaded = await this.loadById(created.id, executor, this.todayIso(), false);
        if (!loaded) throw new Error('Falha ao recarregar despesa criada.');
        return loaded;
    }

    private todayIso(): string {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date());
    }

    async update(id: string, data: UpdateExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView | null> {
        const executor = db ?? this.db;
        const values: Partial<typeof financialExpenses.$inferInsert> = {
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        if (data.description !== undefined) values.description = data.description;
        if (data.supplierId !== undefined) values.supplierId = data.supplierId;
        if (data.categoryId !== undefined) values.categoryId = data.categoryId;
        if (data.professionalId !== undefined) values.professionalId = data.professionalId;
        if (data.professionalName !== undefined) values.professionalName = data.professionalName;
        if (data.departmentId !== undefined) values.departmentId = data.departmentId;
        if (data.departmentName !== undefined) values.departmentName = data.departmentName;
        if (data.amountCents !== undefined) values.amountCents = data.amountCents;
        if (data.paidTotalCents !== undefined) values.paidTotalCents = data.paidTotalCents;
        if (data.status !== undefined) values.status = data.status;
        if (data.dueDate !== undefined) values.dueDate = data.dueDate;
        if (data.notes !== undefined) values.notes = data.notes;

        const [updated] = await executor.update(financialExpenses).set(values).where(eq(financialExpenses.id, id)).returning({ id: financialExpenses.id });
        if (!updated) return null;
        return this.loadById(id, executor, this.todayIso(), true);
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(financialExpenses).where(eq(financialExpenses.id, id));
    }

    async addPayment(data: AddExpensePaymentDTO, db?: TransactionClient): Promise<ExpensePaymentView> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(expensePayments)
            .values({
                expenseId: data.expenseId,
                amountCents: data.amountCents,
                paidAt: data.paidAt,
                paymentMethodId: data.paymentMethodId,
                paymentMethodName: data.paymentMethodName,
                notes: data.notes,
                createdById: data.createdById,
            })
            .returning();
        if (!created) throw new Error('Falha ao registrar pagamento da despesa.');
        return created;
    }

    async findPaymentById(expenseId: string, paymentId: string, db?: TransactionClient): Promise<ExpensePaymentView | null> {
        const executor = db ?? this.db;
        const [row] = await executor
            .select()
            .from(expensePayments)
            .where(and(eq(expensePayments.expenseId, expenseId), eq(expensePayments.id, paymentId)))
            .limit(1);
        return row ?? null;
    }

    async removePayment(expenseId: string, paymentId: string, db?: TransactionClient): Promise<boolean> {
        const executor = db ?? this.db;
        const deleted = await executor
            .delete(expensePayments)
            .where(and(eq(expensePayments.expenseId, expenseId), eq(expensePayments.id, paymentId)))
            .returning({ id: expensePayments.id });
        return deleted.length > 0;
    }

    async syncPaymentSummary(expenseId: string, actorId: string, db?: TransactionClient): Promise<FinancialExpenseView | null> {
        const executor = db ?? this.db;
        const [expense] = await executor
            .select({
                amountCents: financialExpenses.amountCents,
                status: financialExpenses.status,
            })
            .from(financialExpenses)
            .where(eq(financialExpenses.id, expenseId))
            .limit(1);
        if (!expense) return null;

        const [sumRow] = await executor
            .select({ total: sql<number>`COALESCE(SUM(${expensePayments.amountCents}), 0)` })
            .from(expensePayments)
            .where(eq(expensePayments.expenseId, expenseId));
        const paidTotal = Number(sumRow?.total ?? 0);

        let nextStatus: FinancialExpenseStatus = 'pending';
        if (paidTotal >= expense.amountCents) nextStatus = 'paid';
        else if (paidTotal > 0) nextStatus = 'partial';
        if (expense.status === 'cancelled') nextStatus = 'cancelled';

        await executor
            .update(financialExpenses)
            .set({
                paidTotalCents: paidTotal,
                status: nextStatus,
                updatedById: actorId,
                updatedAt: new Date(),
            })
            .where(eq(financialExpenses.id, expenseId));

        return this.loadById(expenseId, executor, this.todayIso(), true);
    }

    async cancel(id: string, data: CancelExpenseDTO, db?: TransactionClient): Promise<FinancialExpenseView | null> {
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(financialExpenses)
            .set({
                status: 'cancelled',
                cancelledAt: data.cancelledAt,
                cancelledById: data.cancelledById,
                cancellationReason: data.cancellationReason,
                updatedById: data.cancelledById,
                updatedAt: new Date(),
            })
            .where(eq(financialExpenses.id, id))
            .returning({ id: financialExpenses.id });
        if (!updated) return null;
        return this.loadById(id, executor, this.todayIso(), true);
    }

    async getCashFlowAggregate(period: CashFlowPeriod, todayIso: string): Promise<CashFlowAggregate> {
        const paymentConditions = [];
        if (period.startDate) paymentConditions.push(gte(financialPayments.paidAt, period.startDate));
        if (period.endDate) paymentConditions.push(lte(financialPayments.paidAt, period.endDate));
        const paymentWhere = paymentConditions.length > 0 ? and(...paymentConditions) : undefined;

        const expensePaymentConditions = [];
        if (period.startDate) expensePaymentConditions.push(gte(expensePayments.paidAt, period.startDate));
        if (period.endDate) expensePaymentConditions.push(lte(expensePayments.paidAt, period.endDate));
        const expensePaymentWhere = expensePaymentConditions.length > 0 ? and(...expensePaymentConditions) : undefined;

        const [incomeRow] = await this.db
            .select({ total: sql<number>`COALESCE(SUM(${financialPayments.grossAmountCents}), 0)` })
            .from(financialPayments)
            .where(paymentWhere);
        const [expensesPaidRow] = await this.db
            .select({ total: sql<number>`COALESCE(SUM(${expensePayments.amountCents}), 0)` })
            .from(expensePayments)
            .where(expensePaymentWhere);
        const [openRow] = await this.db
            .select({
                total: sql<number>`COALESCE(SUM(${financialExpenses.amountCents} - ${financialExpenses.paidTotalCents}), 0)`,
            })
            .from(financialExpenses)
            .where(inArray(financialExpenses.status, ['pending', 'partial']));
        const [overdueRow] = await this.db
            .select({
                total: sql<number>`COALESCE(SUM(${financialExpenses.amountCents} - ${financialExpenses.paidTotalCents}), 0)`,
            })
            .from(financialExpenses)
            .where(and(inArray(financialExpenses.status, ['pending', 'partial']), lt(financialExpenses.dueDate, todayIso)));
        const [recurringRow] = await this.db
            .select({ total: sql<number>`COALESCE(SUM(${recurringExpenses.amountCents}), 0)` })
            .from(recurringExpenses)
            .where(
                and(
                    eq(recurringExpenses.isActive, true),
                    lte(recurringExpenses.startDate, todayIso),
                    or(isNull(recurringExpenses.endDate), gte(recurringExpenses.endDate, todayIso)),
                ),
            );

        return {
            incomeReceivedCents: Number(incomeRow?.total ?? 0),
            expensesPaidCents: Number(expensesPaidRow?.total ?? 0),
            openPayablesCents: Number(openRow?.total ?? 0),
            overduePayablesCents: Number(overdueRow?.total ?? 0),
            activeRecurringMonthlyCents: Number(recurringRow?.total ?? 0),
        };
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}

export type { CashFlowSummary };
