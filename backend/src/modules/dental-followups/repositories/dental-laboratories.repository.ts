import { DatabaseType, TransactionClient } from '@/database';
import { dentalFollowups, dentalLaboratories } from '@/database/schema';
import { asc, eq, sql } from 'drizzle-orm';
import type { DentalLaboratoryView } from '../dental-followups.types';

export type DentalLaboratoryRecord = typeof dentalLaboratories.$inferSelect;

export interface IDentalLaboratoriesRepository {
    findAllWithUsage(): Promise<DentalLaboratoryView[]>;
    findById(id: string, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null>;
    findByNameInsensitive(name: string, excludeId?: string, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null>;
    create(data: { name: string; whatsappPhone: string; createdById: string }, tx?: TransactionClient): Promise<DentalLaboratoryRecord>;
    update(id: string, data: { name?: string; whatsappPhone?: string; updatedById: string }, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null>;
    delete(id: string, tx?: TransactionClient): Promise<boolean>;
}

export class DrizzleDentalLaboratoriesRepository implements IDentalLaboratoriesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findAllWithUsage(): Promise<DentalLaboratoryView[]> {
        const rows = await this.db
            .select({
                id: dentalLaboratories.id,
                name: dentalLaboratories.name,
                whatsappPhone: dentalLaboratories.whatsappPhone,
                usageCount: sql<number>`(SELECT COUNT(*)::int FROM ${dentalFollowups} WHERE ${dentalFollowups.laboratoryId} = ${sql.raw('"dental_laboratories"."id"')})`,
            })
            .from(dentalLaboratories)
            .where(eq(dentalLaboratories.isActive, true))
            .orderBy(asc(dentalLaboratories.name));
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
            whatsappPhone: row.whatsappPhone,
            usageCount: Number(row.usageCount ?? 0),
        }));
    }

    async findById(id: string, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null> {
        const executor = tx ?? this.db;
        const [row] = await executor.select().from(dentalLaboratories).where(eq(dentalLaboratories.id, id)).limit(1);
        return row ?? null;
    }

    async findByNameInsensitive(name: string, excludeId?: string, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null> {
        const executor = tx ?? this.db;
        const condition = excludeId
            ? sql`LOWER(${dentalLaboratories.name}) = LOWER(${name}) AND ${dentalLaboratories.id} <> ${excludeId}`
            : sql`LOWER(${dentalLaboratories.name}) = LOWER(${name})`;
        const [row] = await executor.select().from(dentalLaboratories).where(condition).limit(1);
        return row ?? null;
    }

    async create(data: { name: string; whatsappPhone: string; createdById: string }, tx?: TransactionClient): Promise<DentalLaboratoryRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(dentalLaboratories)
            .values({
                name: data.name,
                whatsappPhone: data.whatsappPhone,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning();
        if (!created) {
            throw new Error('Não foi possível criar o laboratório.');
        }
        return created;
    }

    async update(id: string, data: { name?: string; whatsappPhone?: string; updatedById: string }, tx?: TransactionClient): Promise<DentalLaboratoryRecord | null> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(dentalLaboratories)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${dentalLaboratories.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(dentalLaboratories.id, id))
            .returning();
        return updated ?? null;
    }

    async delete(id: string, tx?: TransactionClient): Promise<boolean> {
        const executor = tx ?? this.db;
        const deleted = await executor.delete(dentalLaboratories).where(eq(dentalLaboratories.id, id)).returning({ id: dentalLaboratories.id });
        return deleted.length > 0;
    }
}
