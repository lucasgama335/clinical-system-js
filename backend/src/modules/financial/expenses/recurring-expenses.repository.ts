import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { expenseCategories, financialExpenses, financialPartners, recurringExpenses } from '@/database/schema';
import { and, asc, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { CreateRecurringExpenseDTO, RecurringExpenseView, RecurringExpensesListFilters, UpdateRecurringExpenseDTO } from './expenses.types';

export interface IRecurringExpensesRepository {
    findMany(page: number, limit: number, filters?: RecurringExpensesListFilters): Promise<{ items: RecurringExpenseView[]; total: number }>;
    findById(id: string): Promise<RecurringExpenseView | null>;
    listActive(): Promise<RecurringExpenseView[]>;
    findOccurrenceByCompetence(recurringExpenseId: string, competenceDate: string): Promise<{ id: string } | null>;
    createOccurrence(
        recurring: RecurringExpenseView,
        data: { competenceDate: string; dueDate: string; createdById: string | null },
        db?: TransactionClient,
    ): Promise<{ created: boolean; id?: string }>;
    create(data: CreateRecurringExpenseDTO, db?: TransactionClient): Promise<RecurringExpenseView>;
    update(id: string, data: UpdateRecurringExpenseDTO, db?: TransactionClient): Promise<RecurringExpenseView | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

type DbExecutor = DatabaseType | TransactionClient;

export class DrizzleRecurringExpensesRepository implements IRecurringExpensesRepository {
    constructor(private readonly db: DatabaseType) {}

    private mapRow(row: { recurring: typeof recurringExpenses.$inferSelect; supplierName: string | null; categoryName: string }): RecurringExpenseView {
        return {
            ...row.recurring,
            supplierName: row.supplierName ?? null,
            categoryName: row.categoryName,
        };
    }

    private async selectView(whereClause: SQL | undefined, executor: DbExecutor = this.db): Promise<RecurringExpenseView[]> {
        const rows = await executor
            .select({
                recurring: recurringExpenses,
                supplierName: financialPartners.name,
                categoryName: expenseCategories.name,
            })
            .from(recurringExpenses)
            .leftJoin(financialPartners, eq(recurringExpenses.supplierId, financialPartners.id))
            .innerJoin(expenseCategories, eq(recurringExpenses.categoryId, expenseCategories.id))
            .where(whereClause)
            .orderBy(desc(recurringExpenses.createdAt), desc(recurringExpenses.id));

        return rows.map((row) => this.mapRow(row));
    }

    async findMany(page: number, limit: number, filters?: RecurringExpensesListFilters) {
        const offset = (page - 1) * limit;
        const conditions: SQL[] = [];

        if (filters?.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(recurringExpenses.description, pattern), ilike(financialPartners.name, pattern))!);
        }
        if (filters?.isActive !== undefined) {
            conditions.push(eq(recurringExpenses.isActive, filters.isActive));
        }
        if (filters?.supplierId) {
            conditions.push(eq(recurringExpenses.supplierId, filters.supplierId));
        }
        if (filters?.categoryId) {
            conditions.push(eq(recurringExpenses.categoryId, filters.categoryId));
        }
        if (filters?.professionalId) {
            conditions.push(eq(recurringExpenses.professionalId, filters.professionalId));
        }
        if (filters?.departmentId) {
            conditions.push(eq(recurringExpenses.departmentId, filters.departmentId));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const [countRow] = await this.db
            .select({ total: count() })
            .from(recurringExpenses)
            .leftJoin(financialPartners, eq(recurringExpenses.supplierId, financialPartners.id))
            .where(whereClause);
        const total = Number(countRow?.total ?? 0);

        if (total === 0 || offset >= total) {
            return { items: [], total };
        }

        const rows = await this.db
            .select({
                recurring: recurringExpenses,
                supplierName: financialPartners.name,
                categoryName: expenseCategories.name,
            })
            .from(recurringExpenses)
            .leftJoin(financialPartners, eq(recurringExpenses.supplierId, financialPartners.id))
            .innerJoin(expenseCategories, eq(recurringExpenses.categoryId, expenseCategories.id))
            .where(whereClause)
            .orderBy(desc(recurringExpenses.createdAt), desc(recurringExpenses.id))
            .limit(limit)
            .offset(offset);

        return { items: rows.map((row) => this.mapRow(row)), total };
    }

    async findById(id: string): Promise<RecurringExpenseView | null> {
        const items = await this.selectView(eq(recurringExpenses.id, id));
        return items[0] ?? null;
    }

    async listActive(): Promise<RecurringExpenseView[]> {
        const rows = await this.db
            .select({
                recurring: recurringExpenses,
                supplierName: financialPartners.name,
                categoryName: expenseCategories.name,
            })
            .from(recurringExpenses)
            .leftJoin(financialPartners, eq(recurringExpenses.supplierId, financialPartners.id))
            .innerJoin(expenseCategories, eq(recurringExpenses.categoryId, expenseCategories.id))
            .where(eq(recurringExpenses.isActive, true))
            .orderBy(asc(recurringExpenses.description));

        return rows.map((row) => this.mapRow(row));
    }

    async findOccurrenceByCompetence(recurringExpenseId: string, competenceDate: string): Promise<{ id: string } | null> {
        const [row] = await this.db
            .select({ id: financialExpenses.id })
            .from(financialExpenses)
            .where(and(eq(financialExpenses.recurringExpenseId, recurringExpenseId), eq(financialExpenses.competenceDate, competenceDate)))
            .limit(1);
        return row ?? null;
    }

    async createOccurrence(
        recurring: RecurringExpenseView,
        data: { competenceDate: string; dueDate: string; createdById: string | null },
        db?: TransactionClient,
    ): Promise<{ created: boolean; id?: string }> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(financialExpenses)
            .values({
                description: recurring.description,
                supplierId: recurring.supplierId,
                categoryId: recurring.categoryId,
                professionalId: recurring.professionalId,
                professionalName: recurring.professionalName,
                departmentId: recurring.departmentId,
                departmentName: recurring.departmentName,
                amountCents: recurring.amountCents,
                paidTotalCents: 0,
                status: 'pending',
                origin: 'recurring',
                dueDate: data.dueDate,
                competenceDate: data.competenceDate,
                recurringExpenseId: recurring.id,
                notes: recurring.notes,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .onConflictDoNothing()
            .returning({ id: financialExpenses.id });

        if (!created) {
            return { created: false };
        }
        return { created: true, id: created.id };
    }

    async create(data: CreateRecurringExpenseDTO, db?: TransactionClient): Promise<RecurringExpenseView> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(recurringExpenses)
            .values({
                description: data.description,
                supplierId: data.supplierId,
                categoryId: data.categoryId,
                professionalId: data.professionalId,
                professionalName: data.professionalName,
                departmentId: data.departmentId,
                departmentName: data.departmentName,
                amountCents: data.amountCents,
                dayOfMonth: data.dayOfMonth,
                startDate: data.startDate,
                endDate: data.endDate,
                isActive: data.isActive,
                notes: data.notes,
                createdById: data.createdById,
            })
            .returning();
        if (!created) throw new Error('Falha ao criar despesa recorrente.');

        const [view] = await this.selectView(eq(recurringExpenses.id, created.id), executor);
        if (!view) throw new Error('Falha ao recarregar despesa recorrente.');
        return view;
    }

    async update(id: string, data: UpdateRecurringExpenseDTO, db?: TransactionClient): Promise<RecurringExpenseView | null> {
        const executor = db ?? this.db;
        const values: Partial<typeof recurringExpenses.$inferInsert> = {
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
        if (data.dayOfMonth !== undefined) values.dayOfMonth = data.dayOfMonth;
        if (data.startDate !== undefined) values.startDate = data.startDate;
        if (data.endDate !== undefined) values.endDate = data.endDate;
        if (data.isActive !== undefined) values.isActive = data.isActive;
        if (data.notes !== undefined) values.notes = data.notes;

        const [updated] = await executor.update(recurringExpenses).set(values).where(eq(recurringExpenses.id, id)).returning();
        if (!updated) return null;

        const [view] = await this.selectView(eq(recurringExpenses.id, id), executor);
        return view ?? null;
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(recurringExpenses).where(eq(recurringExpenses.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
