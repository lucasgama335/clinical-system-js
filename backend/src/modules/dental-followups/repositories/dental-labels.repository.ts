import { DatabaseType, TransactionClient } from '@/database';
import { dentalFollowups, dentalLabels } from '@/database/schema';
import { asc, eq, sql } from 'drizzle-orm';
import type { DentalLabelView } from '../dental-followups.types';

export type DentalLabelRecord = typeof dentalLabels.$inferSelect;

export interface IDentalLabelsRepository {
    findAllWithUsage(): Promise<DentalLabelView[]>;
    findById(id: string, tx?: TransactionClient): Promise<DentalLabelRecord | null>;
    findByNameInsensitive(name: string, excludeId?: string, tx?: TransactionClient): Promise<DentalLabelRecord | null>;
    create(data: { name: string; color: string; createdById: string }, tx?: TransactionClient): Promise<DentalLabelRecord>;
    update(id: string, data: { name?: string; color?: string; updatedById: string }, tx?: TransactionClient): Promise<DentalLabelRecord | null>;
    delete(id: string, tx?: TransactionClient): Promise<boolean>;
}

export class DrizzleDentalLabelsRepository implements IDentalLabelsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findAllWithUsage(): Promise<DentalLabelView[]> {
        const rows = await this.db
            .select({
                id: dentalLabels.id,
                name: dentalLabels.name,
                color: dentalLabels.color,
                usageCount: sql<number>`(SELECT COUNT(*)::int FROM ${dentalFollowups} WHERE ${dentalFollowups.labelId} = ${sql.raw('"dental_labels"."id"')})`,
            })
            .from(dentalLabels)
            .where(eq(dentalLabels.isActive, true))
            .orderBy(asc(dentalLabels.name));
        return rows.map((row) => ({
            id: row.id,
            name: row.name,
            color: row.color,
            usageCount: Number(row.usageCount ?? 0),
        }));
    }

    async findById(id: string, tx?: TransactionClient): Promise<DentalLabelRecord | null> {
        const executor = tx ?? this.db;
        const [row] = await executor.select().from(dentalLabels).where(eq(dentalLabels.id, id)).limit(1);
        return row ?? null;
    }

    async findByNameInsensitive(name: string, excludeId?: string, tx?: TransactionClient): Promise<DentalLabelRecord | null> {
        const executor = tx ?? this.db;
        const condition = excludeId ? sql`LOWER(${dentalLabels.name}) = LOWER(${name}) AND ${dentalLabels.id} <> ${excludeId}` : sql`LOWER(${dentalLabels.name}) = LOWER(${name})`;
        const [row] = await executor.select().from(dentalLabels).where(condition).limit(1);
        return row ?? null;
    }

    async create(data: { name: string; color: string; createdById: string }, tx?: TransactionClient): Promise<DentalLabelRecord> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(dentalLabels)
            .values({
                name: data.name,
                color: data.color,
                createdById: data.createdById,
                updatedById: data.createdById,
            })
            .returning();
        if (!created) {
            throw new Error('Não foi possível criar o rótulo.');
        }
        return created;
    }

    async update(id: string, data: { name?: string; color?: string; updatedById: string }, tx?: TransactionClient): Promise<DentalLabelRecord | null> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(dentalLabels)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${dentalLabels.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(dentalLabels.id, id))
            .returning();
        return updated ?? null;
    }

    async delete(id: string, tx?: TransactionClient): Promise<boolean> {
        const executor = tx ?? this.db;
        const deleted = await executor.delete(dentalLabels).where(eq(dentalLabels.id, id)).returning({ id: dentalLabels.id });
        return deleted.length > 0;
    }
}
