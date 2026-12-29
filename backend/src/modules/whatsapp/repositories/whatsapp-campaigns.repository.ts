import { DatabaseType, TransactionClient } from '@/database';
import { whatsappCampaigns, whatsappOutbox } from '@/database/schema';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';

export type WhatsappCampaign = typeof whatsappCampaigns.$inferSelect;
export type CreateWhatsappCampaignInput = Omit<
    typeof whatsappCampaigns.$inferInsert,
    | 'id'
    | 'createdAt'
    | 'updatedAt'
    | 'totalTargeted'
    | 'enqueuedCount'
    | 'sentCount'
    | 'deliveredCount'
    | 'readCount'
    | 'failedCount'
    | 'skippedCount'
    | 'startedAt'
    | 'completedAt'
>;
export type UpdateWhatsappCampaignInput = Partial<Omit<typeof whatsappCampaigns.$inferInsert, 'id' | 'createdAt' | 'updatedAt' | 'createdById'>>;

export interface WhatsappCampaignStatusCounts {
    pending: number;
    processing: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    dead: number;
    cancelled: number;
    skipped: number;
    total: number;
    unfinished: number;
}

export interface IWhatsappCampaignsRepository {
    findAll(): Promise<WhatsappCampaign[]>;
    findById(id: string): Promise<WhatsappCampaign | null>;
    findRunning(): Promise<WhatsappCampaign[]>;
    create(data: CreateWhatsappCampaignInput, db?: TransactionClient): Promise<WhatsappCampaign>;
    update(id: string, data: UpdateWhatsappCampaignInput, db?: TransactionClient): Promise<WhatsappCampaign | null>;
    updateIfStatusIn?(id: string, allowedStatuses: readonly WhatsappCampaign['status'][], data: UpdateWhatsappCampaignInput, db?: TransactionClient): Promise<WhatsappCampaign | null>;
    incrementEnqueued(id: string, amount: number): Promise<void>;
    getStatusCounts(campaignId: string): Promise<WhatsappCampaignStatusCounts>;
    getStatusCountsByCampaignIds?(campaignIds: readonly string[]): Promise<Map<string, WhatsappCampaignStatusCounts>>;
    findEnqueuedPatientIds(campaignId: string): Promise<Set<string>>;
    transaction?<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T>;
}

const EMPTY_COUNTS: WhatsappCampaignStatusCounts = {
    pending: 0,
    processing: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    dead: 0,
    cancelled: 0,
    skipped: 0,
    total: 0,
    unfinished: 0,
};

export class DrizzleWhatsappCampaignsRepository implements IWhatsappCampaignsRepository {
    constructor(private readonly db: DatabaseType) {}

    async findAll(): Promise<WhatsappCampaign[]> {
        return this.db.select().from(whatsappCampaigns).orderBy(desc(whatsappCampaigns.createdAt)).limit(200);
    }

    async findById(id: string): Promise<WhatsappCampaign | null> {
        const [row] = await this.db.select().from(whatsappCampaigns).where(eq(whatsappCampaigns.id, id)).limit(1);
        return row ?? null;
    }

    async findRunning(): Promise<WhatsappCampaign[]> {
        return this.db.select().from(whatsappCampaigns).where(eq(whatsappCampaigns.status, 'running'));
    }

    async create(data: CreateWhatsappCampaignInput, db?: TransactionClient): Promise<WhatsappCampaign> {
        const executor = db ?? this.db;
        const [created] = await executor.insert(whatsappCampaigns).values(data).returning();
        return created;
    }

    async update(id: string, data: UpdateWhatsappCampaignInput, db?: TransactionClient): Promise<WhatsappCampaign | null> {
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(whatsappCampaigns)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${whatsappCampaigns.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(whatsappCampaigns.id, id))
            .returning();
        return updated ?? null;
    }

    async updateIfStatusIn(
        id: string,
        allowedStatuses: readonly WhatsappCampaign['status'][],
        data: UpdateWhatsappCampaignInput,
        db?: TransactionClient,
    ): Promise<WhatsappCampaign | null> {
        if (allowedStatuses.length === 0) return null;
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(whatsappCampaigns)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${whatsappCampaigns.updatedAt} + interval '1 millisecond')`,
            })
            .where(and(eq(whatsappCampaigns.id, id), inArray(whatsappCampaigns.status, [...allowedStatuses])))
            .returning();
        return updated ?? null;
    }

    async incrementEnqueued(id: string, amount: number): Promise<void> {
        if (amount <= 0) return;
        await this.db
            .update(whatsappCampaigns)
            .set({ enqueuedCount: sql`${whatsappCampaigns.enqueuedCount} + ${amount}`, updatedAt: new Date() })
            .where(eq(whatsappCampaigns.id, id));
    }

    async getStatusCounts(campaignId: string): Promise<WhatsappCampaignStatusCounts> {
        const map = await this.getStatusCountsByCampaignIds([campaignId]);
        return map.get(campaignId) ?? { ...EMPTY_COUNTS };
    }

    async getStatusCountsByCampaignIds(campaignIds: readonly string[]): Promise<Map<string, WhatsappCampaignStatusCounts>> {
        const uniqueIds = [...new Set(campaignIds)];
        const result = new Map<string, WhatsappCampaignStatusCounts>();
        if (uniqueIds.length === 0) return result;
        for (const id of uniqueIds) {
            result.set(id, { ...EMPTY_COUNTS });
        }
        const rows = await this.db
            .select({ campaignId: whatsappOutbox.campaignId, status: whatsappOutbox.status, total: count() })
            .from(whatsappOutbox)
            .where(inArray(whatsappOutbox.campaignId, uniqueIds))
            .groupBy(whatsappOutbox.campaignId, whatsappOutbox.status);
        for (const row of rows) {
            if (!row.campaignId) continue;
            const counts = result.get(row.campaignId) ?? { ...EMPTY_COUNTS };
            const value = Number(row.total ?? 0);
            counts[row.status] = value;
            counts.total += value;
            counts.unfinished = counts.pending + counts.processing;
            result.set(row.campaignId, counts);
        }
        return result;
    }

    /** Pacientes que já tiveram qualquer item enfileirado nesta campanha (a chave de idempotência impede repetição). */
    async findEnqueuedPatientIds(campaignId: string): Promise<Set<string>> {
        const rows = await this.db.select({ patientId: whatsappOutbox.patientId }).from(whatsappOutbox).where(eq(whatsappOutbox.campaignId, campaignId));
        const ids = new Set<string>();
        for (const row of rows) {
            if (row.patientId) ids.add(row.patientId);
        }
        return ids;
    }

    async transaction<T>(fn: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(fn);
    }
}
