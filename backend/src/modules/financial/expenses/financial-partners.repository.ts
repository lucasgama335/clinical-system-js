import { escapeLikePattern } from '@/common/utils/escape-like';
import { DatabaseType, TransactionClient } from '@/database';
import { financialExpenses, financialPartners, recurringExpenses } from '@/database/schema';
import { and, asc, count, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { CreatePartnerInput, FinancialPartner, FinancialPartnerKind, PartnerOption, PartnerOptionsFilters, PartnersListFilters, UpdatePartnerInput } from './expenses.types';

export interface IFinancialPartnersRepository {
    findMany(page: number, limit: number, filters?: PartnersListFilters): Promise<{ partners: FinancialPartner[]; total: number }>;
    findById(id: string): Promise<FinancialPartner | null>;
    findByDocument(document: string, excludeId?: string): Promise<FinancialPartner | null>;
    listOptions(filters?: PartnerOptionsFilters): Promise<PartnerOption[]>;
    isReferenced(id: string): Promise<boolean>;
    create(data: CreatePartnerInput & { createdById: string }, db?: TransactionClient): Promise<FinancialPartner>;
    update(id: string, data: UpdatePartnerInput & { updatedById: string }, db?: TransactionClient): Promise<FinancialPartner | null>;
    delete(id: string, db?: TransactionClient): Promise<void>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
}

const kindCondition = (kind: FinancialPartnerKind) => {
    if (kind === 'client') return inArray(financialPartners.kind, ['client', 'both']);
    if (kind === 'supplier') return inArray(financialPartners.kind, ['supplier', 'both']);
    return eq(financialPartners.kind, 'both');
};

export class DrizzleFinancialPartnersRepository implements IFinancialPartnersRepository {
    constructor(private readonly db: DatabaseType) {}

    async findMany(page: number, limit: number, filters?: PartnersListFilters) {
        const offset = (page - 1) * limit;
        const conditions = [];

        if (filters?.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(financialPartners.name, pattern), ilike(financialPartners.document, pattern), ilike(financialPartners.email, pattern)));
        }
        if (filters?.kind) {
            conditions.push(kindCondition(filters.kind));
        }
        if (filters?.isActive !== undefined) {
            conditions.push(eq(financialPartners.isActive, filters.isActive));
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [countResult] = await this.db.select({ total: count() }).from(financialPartners).where(whereClause);
        const total = Number(countResult?.total ?? 0);

        if (total === 0 || offset >= total) {
            return { partners: [], total };
        }

        const partners = await this.db.select().from(financialPartners).where(whereClause).orderBy(asc(financialPartners.name)).limit(limit).offset(offset);

        return { partners, total };
    }

    async findById(id: string): Promise<FinancialPartner | null> {
        const [row] = await this.db.select().from(financialPartners).where(eq(financialPartners.id, id)).limit(1);
        return row ?? null;
    }

    async findByDocument(document: string, excludeId?: string): Promise<FinancialPartner | null> {
        const conditions = [eq(financialPartners.document, document)];
        if (excludeId) {
            conditions.push(sql`${financialPartners.id} <> ${excludeId}`);
        }
        const [row] = await this.db
            .select()
            .from(financialPartners)
            .where(and(...conditions))
            .limit(1);
        return row ?? null;
    }

    async listOptions(filters?: PartnerOptionsFilters): Promise<PartnerOption[]> {
        const conditions: SQL[] = [eq(financialPartners.isActive, true)];

        if (filters?.kind && filters.kind !== 'all') {
            conditions.push(kindCondition(filters.kind));
        }
        if (filters?.search) {
            const pattern = `%${escapeLikePattern(filters.search)}%`;
            conditions.push(or(ilike(financialPartners.name, pattern), ilike(financialPartners.document, pattern))!);
        }

        return this.db
            .select({
                id: financialPartners.id,
                name: financialPartners.name,
                kind: financialPartners.kind,
                document: financialPartners.document,
            })
            .from(financialPartners)
            .where(and(...conditions))
            .orderBy(asc(financialPartners.name))
            .limit(500);
    }

    async isReferenced(id: string): Promise<boolean> {
        const [expense] = await this.db.select({ id: financialExpenses.id }).from(financialExpenses).where(eq(financialExpenses.supplierId, id)).limit(1);
        if (expense) return true;

        const [recurring] = await this.db.select({ id: recurringExpenses.id }).from(recurringExpenses).where(eq(recurringExpenses.supplierId, id)).limit(1);
        return Boolean(recurring);
    }

    async create(data: CreatePartnerInput & { createdById: string }, db?: TransactionClient): Promise<FinancialPartner> {
        const executor = db ?? this.db;
        const [created] = await executor
            .insert(financialPartners)
            .values({
                kind: data.kind ?? 'supplier',
                personType: data.personType ?? 'company',
                name: data.name,
                document: data.document ?? null,
                email: data.email ?? null,
                phone: data.phone ?? null,
                notes: data.notes ?? null,
                isActive: data.isActive ?? true,
                createdById: data.createdById,
            })
            .returning();
        if (!created) throw new Error('Falha ao criar parceiro financeiro.');
        return created;
    }

    async update(id: string, data: UpdatePartnerInput & { updatedById: string }, db?: TransactionClient): Promise<FinancialPartner | null> {
        const executor = db ?? this.db;
        const values: Partial<typeof financialPartners.$inferInsert> = {
            updatedById: data.updatedById,
            updatedAt: new Date(),
        };
        if (data.kind !== undefined) values.kind = data.kind;
        if (data.personType !== undefined) values.personType = data.personType;
        if (data.name !== undefined) values.name = data.name;
        if (data.document !== undefined) values.document = data.document;
        if (data.email !== undefined) values.email = data.email;
        if (data.phone !== undefined) values.phone = data.phone;
        if (data.notes !== undefined) values.notes = data.notes;
        if (data.isActive !== undefined) values.isActive = data.isActive;

        const [updated] = await executor.update(financialPartners).set(values).where(eq(financialPartners.id, id)).returning();
        return updated ?? null;
    }

    async delete(id: string, db?: TransactionClient): Promise<void> {
        const executor = db ?? this.db;
        await executor.delete(financialPartners).where(eq(financialPartners.id, id));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
