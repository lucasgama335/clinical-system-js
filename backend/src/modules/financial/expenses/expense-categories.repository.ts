import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { expenseCategories, financialExpenses, recurringExpenses } from '@/database/schema';
import { and, asc, count, eq, ilike, sql } from 'drizzle-orm';
import type { CategoryOptionsFilters, CreateExpenseCategoryInput, ExpenseCategory, UpdateExpenseCategoryInput } from './expenses.types';

export interface IExpenseCategoriesRepository {
    findMany(page: number, limit: number, filters?: { search?: string; isActive?: boolean }): Promise<{ categories: ExpenseCategory[]; total: number }>;
    findById(id: string): Promise<ExpenseCategory | null>;
    findByName(name: string, excludeId?: string): Promise<ExpenseCategory | null>;
    listOptions(filters?: CategoryOptionsFilters): Promise<ExpenseCategory[]>;
    isReferenced(id: string): Promise<boolean>;
    create(data: CreateExpenseCategoryInput & { createdById: string }, db?: TransactionClient): Promise<ExpenseCategory>;
    update(id: string, data: UpdateExpenseCategoryInput & { updatedById: string }, db?: TransactionClient): Promise<ExpenseCategory | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

export class DrizzleExpenseCategoriesRepository implements IExpenseCategoriesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: { search?: string; isActive?: boolean }) {
        const offset = (page - 1) * limit;
        const conditions = [];

        if (filters?.search) {
            conditions.push(ilike(expenseCategories.name, `%${escapeLikePattern(filters.search)}%`));
        }
        if (filters?.isActive !== undefined) {
            conditions.push(eq(expenseCategories.isActive, filters.isActive));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ total: count() }).from(expenseCategories).where(whereClause);
        const total = Number(countResult?.total ?? 0);

        if (total === 0 || offset >= total) {
            return { categories: [], total };
        }

        const categories = await this.db.select().from(expenseCategories).where(whereClause).orderBy(asc(expenseCategories.name)).limit(limit).offset(offset);

        return { categories, total };
    }

    async findById(id: string): Promise<ExpenseCategory | null> {
        const [row] = await this.db.select().from(expenseCategories).where(eq(expenseCategories.id, id)).limit(1);
        return row ?? null;
    }

    async findByName(name: string, excludeId?: string): Promise<ExpenseCategory | null> {
        const conditions = [sql`lower(${expenseCategories.name}) = lower(${name})`];
        if (excludeId) {
            conditions.push(sql`${expenseCategories.id} <> ${excludeId}`);
        }
        const [row] = await this.db
            .select()
            .from(expenseCategories)
            .where(and(...conditions))
            .limit(1);
        return row ?? null;
    }

    async listOptions(filters?: CategoryOptionsFilters): Promise<ExpenseCategory[]> {
        const conditions = [];
        if (!filters?.includeInactive) {
            conditions.push(eq(expenseCategories.isActive, true));
        }
        if (filters?.search) {
            conditions.push(ilike(expenseCategories.name, `%${escapeLikePattern(filters.search)}%`));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        return this.db.select().from(expenseCategories).where(whereClause).orderBy(asc(expenseCategories.name)).limit(500);
    }

    async isReferenced(id: string): Promise<boolean> {
        const [expense] = await this.db.select({ id: financialExpenses.id }).from(financialExpenses).where(eq(financialExpenses.categoryId, id)).limit(1);
        if (expense) return true;

        const [recurring] = await this.db.select({ id: recurringExpenses.id }).from(recurringExpenses).where(eq(recurringExpenses.categoryId, id)).limit(1);
        return Boolean(recurring);
    }

    async create(data: CreateExpenseCategoryInput & { createdById: string }, db?: TransactionClient): Promise<ExpenseCategory> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(expenseCategories)
            .values({
                name: data.name,
                description: data.description ?? null,
                isActive: data.isActive ?? true,
                createdById: data.createdById,
            })
            .returning();
        if (!created) throw new Error('Falha ao criar categoria de despesa.');
        return created;
    }

    async update(id: string, data: UpdateExpenseCategoryInput & { updatedById: string }, db?: TransactionClient): Promise<ExpenseCategory | null> {
        const executor = db ?? this.db;
        const values: Partial<typeof expenseCategories.$inferInsert> = {
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        if (data.name !== undefined) values.name = data.name;
        if (data.description !== undefined) values.description = data.description;
        if (data.isActive !== undefined) values.isActive = data.isActive;

        const [updated] = await executor.update(expenseCategories).set(values).where(eq(expenseCategories.id, id)).returning();
        return updated ?? null;
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(expenseCategories).where(eq(expenseCategories.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
