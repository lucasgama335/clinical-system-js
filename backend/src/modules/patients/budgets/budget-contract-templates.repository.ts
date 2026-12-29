import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { budgetContractTemplates } from '@/database/schema';
import { and, asc, count, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import type {
    BudgetContractTemplateRow,
    BudgetContractTemplatesListFilters,
    BudgetContractTemplateSummaryView,
    BudgetContractTemplateView,
    UpsertBudgetContractTemplateInput,
} from './budget-contract-templates.types';

export interface IBudgetContractTemplatesRepository {
    findPaginated(filters: BudgetContractTemplatesListFilters): Promise<{
        templates: BudgetContractTemplateSummaryView[];
        total: number;
    }>;
    findById(id: string, db?: DatabaseType | TransactionClient): Promise<BudgetContractTemplateView | null>;
    findByNameInsensitive(name: string, excludeId?: string): Promise<{ id: string; name: string } | null>;
    create(
        data: UpsertBudgetContractTemplateInput & { createdById: string },
        db?: TransactionClient,
    ): Promise<BudgetContractTemplateView>;
    update(
        id: string,
        data: Partial<UpsertBudgetContractTemplateInput> & { updatedById: string },
        db?: TransactionClient,
    ): Promise<BudgetContractTemplateView | null>;
    clearDefault(db: TransactionClient, excludeId?: string): Promise<void>;
    delete(id: string, db?: TransactionClient): Promise<boolean>;
    transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

function toSummaryView(row: BudgetContractTemplateRow): BudgetContractTemplateSummaryView {
    return {
        id: row.id,
        name: row.name,
        title: row.title,
        allowPatientSignature: row.allowPatientSignature,
        allowProfessionalSignature: row.allowProfessionalSignature,
        isDefault: row.isDefault,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

function toView(row: BudgetContractTemplateRow): BudgetContractTemplateView {
    return {
        ...toSummaryView(row),
        content: row.content,
    };
}

export class DrizzleBudgetContractTemplatesRepository implements IBudgetContractTemplatesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findPaginated(filters: BudgetContractTemplatesListFilters): Promise<{
        templates: BudgetContractTemplateSummaryView[];
        total: number;
    }> {
        const conditions = filters.search
            ? or(
                  ilike(budgetContractTemplates.name, `%${escapeLikePattern(filters.search)}%`),
                  ilike(budgetContractTemplates.title, `%${escapeLikePattern(filters.search)}%`),
              )
            : undefined;
        const offset = (filters.page - 1) * filters.limit;

        const [rows, totalRows] = await Promise.all([
            this.db
                .select({
                    id: budgetContractTemplates.id,
                    name: budgetContractTemplates.name,
                    title: budgetContractTemplates.title,
                    allowPatientSignature: budgetContractTemplates.allowPatientSignature,
                    allowProfessionalSignature: budgetContractTemplates.allowProfessionalSignature,
                    isDefault: budgetContractTemplates.isDefault,
                    createdAt: budgetContractTemplates.createdAt,
                    updatedAt: budgetContractTemplates.updatedAt,
                })
                .from(budgetContractTemplates)
                .where(conditions)
                .orderBy(desc(budgetContractTemplates.isDefault), asc(budgetContractTemplates.name), asc(budgetContractTemplates.id))
                .limit(filters.limit)
                .offset(offset),
            this.db.select({ total: count() }).from(budgetContractTemplates).where(conditions),
        ]);

        return {
            templates: rows,
            total: Number(totalRows[0]?.total ?? 0),
        };
    }

    async findById(id: string, db: DatabaseType | TransactionClient = this.db): Promise<BudgetContractTemplateView | null> {
        const [row] = await db.select().from(budgetContractTemplates).where(eq(budgetContractTemplates.id, id)).limit(1);
        return row ? toView(row) : null;
    }

    async findByNameInsensitive(name: string, excludeId?: string): Promise<{ id: string; name: string } | null> {
        const nameClause = sql`lower(${budgetContractTemplates.name}) = lower(${name})`;
        const whereClause = excludeId ? and(nameClause, ne(budgetContractTemplates.id, excludeId)) : nameClause;
        const [row] = await this.db
            .select({ id: budgetContractTemplates.id, name: budgetContractTemplates.name })
            .from(budgetContractTemplates)
            .where(whereClause)
            .limit(1);
        return row ?? null;
    }

    async create(
        data: UpsertBudgetContractTemplateInput & { createdById: string },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<BudgetContractTemplateView> {
        const now = new Date();
        const [row] = await db
            .insert(budgetContractTemplates)
            .values({
                name: data.name,
                title: data.title,
                content: data.content,
                allowPatientSignature: data.allowPatientSignature,
                allowProfessionalSignature: data.allowProfessionalSignature,
                isDefault: data.isDefault,
                createdById: data.createdById,
                updatedById: data.createdById,
                createdAt: now,
                updatedAt: now,
            })
            .returning();
        return toView(row);
    }

    async update(
        id: string,
        data: Partial<UpsertBudgetContractTemplateInput> & { updatedById: string },
        db: TransactionClient = this.db as unknown as TransactionClient,
    ): Promise<BudgetContractTemplateView | null> {
        const [row] = await db
            .update(budgetContractTemplates)
            .set({
                ...(data.name !== undefined ? { name: data.name } : {}),
                ...(data.title !== undefined ? { title: data.title } : {}),
                ...(data.content !== undefined ? { content: data.content } : {}),
                ...(data.allowPatientSignature !== undefined ? { allowPatientSignature: data.allowPatientSignature } : {}),
                ...(data.allowProfessionalSignature !== undefined
                    ? { allowProfessionalSignature: data.allowProfessionalSignature }
                    : {}),
                ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
                updatedById: data.updatedById,
                updatedAt: new Date(),
            })
            .where(eq(budgetContractTemplates.id, id))
            .returning();
        return row ? toView(row) : null;
    }

    async clearDefault(db: TransactionClient, excludeId?: string): Promise<void> {
        const whereClause = excludeId
            ? and(eq(budgetContractTemplates.isDefault, true), ne(budgetContractTemplates.id, excludeId))
            : eq(budgetContractTemplates.isDefault, true);
        await db.update(budgetContractTemplates).set({ isDefault: false, updatedAt: new Date() }).where(whereClause);
    }

    async delete(id: string, db: TransactionClient = this.db as unknown as TransactionClient): Promise<boolean> {
        const deleted = await db
            .delete(budgetContractTemplates)
            .where(eq(budgetContractTemplates.id, id))
            .returning({ id: budgetContractTemplates.id });
        return deleted.length > 0;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
