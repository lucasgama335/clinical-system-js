import { DatabaseType, TransactionClient } from '@/database';
import { patients, whatsappCampaigns, whatsappMessageCategory, whatsappOutbox, whatsappTemplates } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { and, asc, count, desc, eq, exists, gte, inArray, isNotNull, isNull, like, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm';

export type WhatsappOutboxRecord = typeof whatsappOutbox.$inferSelect;
export type WhatsappMessageCategory = (typeof whatsappMessageCategory.enumValues)[number];
export type WhatsappOutboxStatus = (typeof whatsappOutbox.$inferSelect)['status'];

export interface EnqueueWhatsappOutboxInput {
    patientId?: string | null;
    appointmentId?: string | null;
    campaignId?: string | null;
    automationRuleId?: string | null;
    templateId?: string | null;
    category: WhatsappMessageCategory;
    priority?: number;
    idempotencyKey?: string | null;
    recipientType?: string;
    encryptedPayload?: string | null;
    scheduledFor?: Date;
    expiresAt?: Date | null;
    maxAttempts?: number;
    createdById?: string | null;
}

export interface ClaimNextWhatsappOutboxInput {
    now: Date;
    excludedCategories: WhatsappMessageCategory[];
    workerId: string;
}

export interface MarkWhatsappOutboxSentInput {
    waMessageId: string;
    recipientType: string;
    recipientPhoneLast4: string | null;
    templateVariantIndex: number | null;
    sentAt: Date;
}

export interface WhatsappDailyUsage {
    today: number;
    todayByCategory: Record<WhatsappMessageCategory, number>;
}

export interface WhatsappMessageListFilters {
    page: number;
    limit: number;
    status?: WhatsappOutboxStatus;
    category?: WhatsappMessageCategory;
    patientId?: string;
    campaignId?: string;
    from?: Date;
    to?: Date;
}

export interface WhatsappMessageListItem {
    id: string;
    patientId: string | null;
    patientName: string | null;
    campaignId: string | null;
    appointmentId: string | null;
    category: WhatsappMessageCategory;
    status: WhatsappOutboxStatus;
    recipientType: string;
    recipientPhoneLast4: string | null;
    templateSlug: string | null;
    templateName: string | null;
    scheduledFor: Date;
    sentAt: Date | null;
    deliveredAt: Date | null;
    readAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    skipReason: string | null;
    lastError: string | null;
    fallbackEmailEnqueuedAt: Date | null;
    fallbackEmailReason: string | null;
    attempts: number;
}

export interface WhatsappMetricsSummary {
    from: string;
    to: string;
    total: number;
    byStatus: Record<WhatsappOutboxStatus, number>;
    byCategory: Record<WhatsappMessageCategory, number>;
    sentTotal: number;
    deliveredTotal: number;
    readTotal: number;
    failedTotal: number;
    skippedTotal: number;
    pendingTotal: number;
    /** Percentuais de 0 a 100 sobre as mensagens aceitas pelo WhatsApp (sent + delivered + read). */
    deliveryRate: number;
    readRate: number;
    fallbackEmails: number;
    skipReasons: Array<{ reason: string; total: number }>;
}

const ALL_OUTBOX_STATUSES: WhatsappOutboxStatus[] = ['pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped'];

export interface IWhatsappOutboxRepository {
    enqueue(data: EnqueueWhatsappOutboxInput, tx?: TransactionClient): Promise<WhatsappOutboxRecord | null>;
    /** Já existe solicitação de confirmação (manual ou automática) para este agendamento/horário? */
    hasConfirmationRequest(appointmentId: string, startsAtEpoch: number): Promise<boolean>;
    /** Cancela confirmações automáticas ainda pendentes do agendamento/horário (ex.: após um envio manual). */
    cancelPendingConfirmationRequests(appointmentId: string, startsAtEpoch: number, excludeId?: string): Promise<number>;
    findById(id: string): Promise<WhatsappOutboxRecord | null>;
    claimNext(input: ClaimNextWhatsappOutboxInput): Promise<WhatsappOutboxRecord | null>;
    markSent(id: string, workerId: string, data: MarkWhatsappOutboxSentInput): Promise<boolean>;
    markRetryableFailure(id: string, workerId: string, input: { error: string; retryAt: Date }): Promise<boolean>;
    markDefinitiveFailure(id: string, workerId: string, input: { error: string }): Promise<boolean>;
    markDead(id: string, input: { error: string; workerId?: string | null }): Promise<boolean>;
    markSkipped(id: string, workerId: string, skipReason: string): Promise<boolean>;
    cancelPending(id: string, tx?: TransactionClient): Promise<boolean>;
    cancelPendingByAppointment(appointmentId: string, tx?: TransactionClient): Promise<number>;
    cancelPendingByPatient(patientId: string, tx?: TransactionClient): Promise<number>;
    cancelPendingByCampaign(campaignId: string, tx?: TransactionClient): Promise<number>;
    findStalePending(cutoff: Date, limit?: number): Promise<WhatsappOutboxRecord[]>;
    updateAck(waMessageId: string, ack: 'delivered' | 'read'): Promise<boolean>;
    recoverStaleProcessingAsDead(error: string): Promise<number>;
    markFallbackEnqueued(id: string, reason: string): Promise<boolean>;
    /** Pacientes com pedido de avaliação pós-consulta ainda aberto ou já enviado desde `since` (trava de 90 dias). */
    findPatientIdsWithOpenOrSentReviewRequests(since: Date): Promise<Set<string>>;
    countSentSince(since: Date): Promise<number>;
    countSentByCategorySince(since: Date): Promise<WhatsappDailyUsage>;
    deleteFinishedOlderThan(before: Date): Promise<number>;
    listMessages(filters: WhatsappMessageListFilters): Promise<{ messages: WhatsappMessageListItem[]; total: number }>;
    getMetricsSummary(from: Date, to: Date): Promise<WhatsappMetricsSummary>;
}

const FINISHED_STATUSES: WhatsappOutboxStatus[] = ['sent', 'delivered', 'read', 'failed', 'dead', 'cancelled', 'skipped'];
const MAX_ERROR_LENGTH = 500;

function truncateError(error: string): string {
    const trimmed = error.trim();
    return trimmed.length > MAX_ERROR_LENGTH ? `${trimmed.slice(0, MAX_ERROR_LENGTH - 3)}...` : trimmed;
}

export class DrizzleWhatsappOutboxRepository implements IWhatsappOutboxRepository {
    constructor(private readonly db: DatabaseType) {}

    async enqueue(data: EnqueueWhatsappOutboxInput, tx?: TransactionClient): Promise<WhatsappOutboxRecord | null> {
        const executor = tx ?? this.db;
        const [created] = await executor
            .insert(whatsappOutbox)
            .values({
                patientId: data.patientId ?? null,
                appointmentId: data.appointmentId ?? null,
                campaignId: data.campaignId ?? null,
                automationRuleId: data.automationRuleId ?? null,
                templateId: data.templateId ?? null,
                category: data.category,
                priority: data.priority ?? (data.category === 'alert' ? 1 : data.category === 'recommendation' ? 2 : 3),
                idempotencyKey: data.idempotencyKey ?? null,
                recipientType: data.recipientType ?? 'patient',
                encryptedPayload: data.encryptedPayload ?? null,
                scheduledFor: data.scheduledFor ?? new Date(),
                expiresAt: data.expiresAt ?? null,
                maxAttempts: data.maxAttempts ?? 3,
                createdById: data.createdById ?? null,
            })
            .onConflictDoNothing()
            .returning();
        return created ?? null;
    }

    async hasConfirmationRequest(appointmentId: string, startsAtEpoch: number): Promise<boolean> {
        const [row] = await this.db
            .select({ id: whatsappOutbox.id })
            .from(whatsappOutbox)
            .where(
                and(
                    eq(whatsappOutbox.appointmentId, appointmentId),
                    like(whatsappOutbox.idempotencyKey, `alert:confirm-%:${appointmentId}:${startsAtEpoch}`),
                ),
            )
            .limit(1);
        return Boolean(row);
    }

    async cancelPendingConfirmationRequests(appointmentId: string, startsAtEpoch: number, excludeId?: string): Promise<number> {
        const conditions = [
            eq(whatsappOutbox.appointmentId, appointmentId),
            eq(whatsappOutbox.status, 'pending'),
            like(whatsappOutbox.idempotencyKey, `alert:confirm-%:${appointmentId}:${startsAtEpoch}`),
        ];
        if (excludeId) {
            conditions.push(ne(whatsappOutbox.id, excludeId));
        }
        const updated = await this.db
            .update(whatsappOutbox)
            .set({ status: 'cancelled', encryptedPayload: null, updatedAt: new Date() })
            .where(and(...conditions))
            .returning({ id: whatsappOutbox.id });
        return updated.length;
    }

    async findById(id: string): Promise<WhatsappOutboxRecord | null> {
        const [row] = await this.db.select().from(whatsappOutbox).where(eq(whatsappOutbox.id, id)).limit(1);
        return row ?? null;
    }

    async claimNext(input: ClaimNextWhatsappOutboxInput): Promise<WhatsappOutboxRecord | null> {
        return this.db.transaction(async (tx) => {
            const campaignRunning = or(
                isNull(whatsappOutbox.campaignId),
                exists(
                    tx
                        .select({ id: whatsappCampaigns.id })
                        .from(whatsappCampaigns)
                        .where(and(eq(whatsappCampaigns.id, whatsappOutbox.campaignId), eq(whatsappCampaigns.status, 'running'))),
                ),
            );
            const conditions = [eq(whatsappOutbox.status, 'pending'), lte(whatsappOutbox.scheduledFor, input.now), campaignRunning!];
            if (input.excludedCategories.length > 0) {
                conditions.push(notInArray(whatsappOutbox.category, input.excludedCategories));
            }
            const [candidate] = await tx
                .select({ id: whatsappOutbox.id })
                .from(whatsappOutbox)
                .where(and(...conditions))
                .orderBy(asc(whatsappOutbox.priority), asc(whatsappOutbox.scheduledFor), asc(whatsappOutbox.createdAt))
                .limit(1)
                .for('update', { skipLocked: true });
            if (!candidate) {
                return null;
            }
            const [claimed] = await tx
                .update(whatsappOutbox)
                .set({
                    status: 'processing',
                    lockedAt: input.now,
                    lockedBy: input.workerId,
                    attempts: sql`${whatsappOutbox.attempts} + 1`,
                    updatedAt: input.now,
                })
                .where(eq(whatsappOutbox.id, candidate.id))
                .returning();
            return claimed ?? null;
        });
    }

    async markSent(id: string, workerId: string, data: MarkWhatsappOutboxSentInput): Promise<boolean> {
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'sent',
                waMessageId: data.waMessageId,
                recipientType: data.recipientType,
                recipientPhoneLast4: data.recipientPhoneLast4,
                templateVariantIndex: data.templateVariantIndex,
                sentAt: data.sentAt,
                // LGPD: o payload avulso é apagado assim que o envio é confirmado
                encryptedPayload: null,
                lockedAt: null,
                lockedBy: null,
                lastError: null,
                updatedAt: data.sentAt,
            })
            .where(and(eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'processing'), eq(whatsappOutbox.lockedBy, workerId)))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async markRetryableFailure(id: string, workerId: string, input: { error: string; retryAt: Date }): Promise<boolean> {
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'pending',
                scheduledFor: input.retryAt,
                lockedAt: null,
                lockedBy: null,
                lastError: truncateError(input.error),
                updatedAt: new Date(),
            })
            .where(and(eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'processing'), eq(whatsappOutbox.lockedBy, workerId)))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async markDefinitiveFailure(id: string, workerId: string, input: { error: string }): Promise<boolean> {
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'failed',
                encryptedPayload: null,
                lockedAt: null,
                lockedBy: null,
                lastError: truncateError(input.error),
                updatedAt: new Date(),
            })
            .where(and(eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'processing'), eq(whatsappOutbox.lockedBy, workerId)))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async markDead(id: string, input: { error: string; workerId?: string | null }): Promise<boolean> {
        const conditions = [eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'processing')];
        if (input.workerId) {
            conditions.push(eq(whatsappOutbox.lockedBy, input.workerId));
        }
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'dead',
                lockedAt: null,
                lockedBy: null,
                lastError: truncateError(input.error),
                updatedAt: new Date(),
            })
            .where(and(...conditions))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async markSkipped(id: string, workerId: string, skipReason: string): Promise<boolean> {
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'skipped',
                skipReason,
                encryptedPayload: null,
                lockedAt: null,
                lockedBy: null,
                updatedAt: new Date(),
            })
            .where(and(eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'processing'), eq(whatsappOutbox.lockedBy, workerId)))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async cancelPending(id: string, tx?: TransactionClient): Promise<boolean> {
        const executor = tx ?? this.db;
        const [updated] = await executor
            .update(whatsappOutbox)
            .set({
                status: 'cancelled',
                encryptedPayload: null,
                updatedAt: new Date(),
            })
            .where(and(eq(whatsappOutbox.id, id), eq(whatsappOutbox.status, 'pending')))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async cancelPendingByAppointment(appointmentId: string, tx?: TransactionClient): Promise<number> {
        const executor = tx ?? this.db;
        const updated = await executor
            .update(whatsappOutbox)
            .set({ status: 'cancelled', encryptedPayload: null, updatedAt: new Date() })
            .where(and(eq(whatsappOutbox.appointmentId, appointmentId), eq(whatsappOutbox.status, 'pending')))
            .returning({ id: whatsappOutbox.id });
        return updated.length;
    }

    async cancelPendingByPatient(patientId: string, tx?: TransactionClient): Promise<number> {
        const executor = tx ?? this.db;
        const updated = await executor
            .update(whatsappOutbox)
            .set({ status: 'cancelled', encryptedPayload: null, updatedAt: new Date() })
            .where(and(eq(whatsappOutbox.patientId, patientId), eq(whatsappOutbox.status, 'pending')))
            .returning({ id: whatsappOutbox.id });
        return updated.length;
    }

    async cancelPendingByCampaign(campaignId: string, tx?: TransactionClient): Promise<number> {
        const executor = tx ?? this.db;
        const updated = await executor
            .update(whatsappOutbox)
            .set({ status: 'cancelled', encryptedPayload: null, updatedAt: new Date() })
            .where(and(eq(whatsappOutbox.campaignId, campaignId), eq(whatsappOutbox.status, 'pending')))
            .returning({ id: whatsappOutbox.id });
        return updated.length;
    }

    async findStalePending(cutoff: Date, limit = 100): Promise<WhatsappOutboxRecord[]> {
        return this.db
            .select()
            .from(whatsappOutbox)
            .where(and(eq(whatsappOutbox.status, 'pending'), lte(whatsappOutbox.scheduledFor, cutoff), inArray(whatsappOutbox.category, ['alert', 'recommendation'])))
            .orderBy(asc(whatsappOutbox.scheduledFor))
            .limit(limit);
    }

    async updateAck(waMessageId: string, ack: 'delivered' | 'read'): Promise<boolean> {
        const now = new Date();
        if (ack === 'delivered') {
            const [updated] = await this.db
                .update(whatsappOutbox)
                .set({ status: 'delivered', deliveredAt: now, updatedAt: now })
                .where(and(eq(whatsappOutbox.waMessageId, waMessageId), eq(whatsappOutbox.status, 'sent')))
                .returning({ id: whatsappOutbox.id });
            return Boolean(updated);
        }
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'read',
                readAt: now,
                deliveredAt: sql`COALESCE(${whatsappOutbox.deliveredAt}, ${now})`,
                updatedAt: now,
            })
            .where(and(eq(whatsappOutbox.waMessageId, waMessageId), inArray(whatsappOutbox.status, ['sent', 'delivered'])))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    /** No boot do worker: itens presos em `processing` podem ter sido enviados — viram `dead`, nunca são reenviados. */
    async recoverStaleProcessingAsDead(error: string): Promise<number> {
        const updated = await this.db
            .update(whatsappOutbox)
            .set({
                status: 'dead',
                lockedAt: null,
                lockedBy: null,
                lastError: truncateError(error),
                updatedAt: new Date(),
            })
            .where(eq(whatsappOutbox.status, 'processing'))
            .returning({ id: whatsappOutbox.id });
        return updated.length;
    }

    async markFallbackEnqueued(id: string, reason: string): Promise<boolean> {
        const [updated] = await this.db
            .update(whatsappOutbox)
            .set({ fallbackEmailEnqueuedAt: new Date(), fallbackEmailReason: reason, updatedAt: new Date() })
            .where(and(eq(whatsappOutbox.id, id), isNull(whatsappOutbox.fallbackEmailEnqueuedAt)))
            .returning({ id: whatsappOutbox.id });
        return Boolean(updated);
    }

    async findPatientIdsWithOpenOrSentReviewRequests(since: Date): Promise<Set<string>> {
        const rows = await this.db
            .selectDistinct({ patientId: whatsappOutbox.patientId })
            .from(whatsappOutbox)
            .where(
                and(
                    isNotNull(whatsappOutbox.patientId),
                    gte(whatsappOutbox.createdAt, since),
                    sql`${whatsappOutbox.idempotencyKey} LIKE 'review:%'`,
                    inArray(whatsappOutbox.status, ['pending', 'processing', 'sent', 'delivered', 'read']),
                ),
            );
        return new Set(rows.map((row) => row.patientId).filter((patientId): patientId is string => Boolean(patientId)));
    }

    async countSentSince(since: Date): Promise<number> {
        const [row] = await this.db
            .select({ total: count() })
            .from(whatsappOutbox)
            .where(and(isNotNull(whatsappOutbox.sentAt), gte(whatsappOutbox.sentAt, since)));
        return Number(row?.total ?? 0);
    }

    async countSentByCategorySince(since: Date): Promise<WhatsappDailyUsage> {
        const rows = await this.db
            .select({ category: whatsappOutbox.category, total: count() })
            .from(whatsappOutbox)
            .where(and(isNotNull(whatsappOutbox.sentAt), gte(whatsappOutbox.sentAt, since)))
            .groupBy(whatsappOutbox.category);
        const todayByCategory: Record<WhatsappMessageCategory, number> = { alert: 0, recommendation: 0, recall: 0 };
        let total = 0;
        for (const row of rows) {
            const value = Number(row.total ?? 0);
            todayByCategory[row.category] = value;
            total += value;
        }
        return { today: total, todayByCategory };
    }

    async deleteFinishedOlderThan(before: Date): Promise<number> {
        return deleteInBatches(this.db, whatsappOutbox, whatsappOutbox.id, and(inArray(whatsappOutbox.status, FINISHED_STATUSES), lt(whatsappOutbox.updatedAt, before)));
    }

    async listMessages(filters: WhatsappMessageListFilters): Promise<{ messages: WhatsappMessageListItem[]; total: number }> {
        const conditions = [];
        if (filters.status) conditions.push(eq(whatsappOutbox.status, filters.status));
        if (filters.category) conditions.push(eq(whatsappOutbox.category, filters.category));
        if (filters.patientId) conditions.push(eq(whatsappOutbox.patientId, filters.patientId));
        if (filters.campaignId) conditions.push(eq(whatsappOutbox.campaignId, filters.campaignId));
        if (filters.from) conditions.push(gte(whatsappOutbox.createdAt, filters.from));
        if (filters.to) conditions.push(lte(whatsappOutbox.createdAt, filters.to));
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const [countRow] = await this.db.select({ total: count() }).from(whatsappOutbox).where(whereClause);
        const total = Number(countRow?.total ?? 0);
        const offset = (filters.page - 1) * filters.limit;
        if (total === 0 || offset >= total) {
            return { messages: [], total };
        }

        const rows = await this.db
            .select({
                id: whatsappOutbox.id,
                patientId: whatsappOutbox.patientId,
                patientName: patients.fullName,
                campaignId: whatsappOutbox.campaignId,
                appointmentId: whatsappOutbox.appointmentId,
                category: whatsappOutbox.category,
                status: whatsappOutbox.status,
                recipientType: whatsappOutbox.recipientType,
                recipientPhoneLast4: whatsappOutbox.recipientPhoneLast4,
                templateSlug: whatsappTemplates.slug,
                templateName: whatsappTemplates.name,
                scheduledFor: whatsappOutbox.scheduledFor,
                sentAt: whatsappOutbox.sentAt,
                deliveredAt: whatsappOutbox.deliveredAt,
                readAt: whatsappOutbox.readAt,
                createdAt: whatsappOutbox.createdAt,
                updatedAt: whatsappOutbox.updatedAt,
                skipReason: whatsappOutbox.skipReason,
                lastError: whatsappOutbox.lastError,
                fallbackEmailEnqueuedAt: whatsappOutbox.fallbackEmailEnqueuedAt,
                fallbackEmailReason: whatsappOutbox.fallbackEmailReason,
                attempts: whatsappOutbox.attempts,
            })
            .from(whatsappOutbox)
            .leftJoin(patients, eq(whatsappOutbox.patientId, patients.id))
            .leftJoin(whatsappTemplates, eq(whatsappOutbox.templateId, whatsappTemplates.id))
            .where(whereClause)
            .orderBy(desc(whatsappOutbox.createdAt), desc(whatsappOutbox.id))
            .limit(filters.limit)
            .offset(offset);

        return { messages: rows, total };
    }

    async getMetricsSummary(from: Date, to: Date): Promise<WhatsappMetricsSummary> {
        const range = and(gte(whatsappOutbox.createdAt, from), lte(whatsappOutbox.createdAt, to));

        const [grouped, skipRows] = await Promise.all([
            this.db
                .select({
                    status: whatsappOutbox.status,
                    category: whatsappOutbox.category,
                    total: count(),
                    fallbackTotal: sql<number>`COUNT(*) FILTER (WHERE ${whatsappOutbox.fallbackEmailEnqueuedAt} IS NOT NULL)`,
                })
                .from(whatsappOutbox)
                .where(range)
                .groupBy(whatsappOutbox.status, whatsappOutbox.category),
            this.db
                .select({ reason: whatsappOutbox.skipReason, total: count() })
                .from(whatsappOutbox)
                .where(and(range, eq(whatsappOutbox.status, 'skipped')))
                .groupBy(whatsappOutbox.skipReason),
        ]);

        const byStatus = Object.fromEntries(ALL_OUTBOX_STATUSES.map((status) => [status, 0])) as Record<WhatsappOutboxStatus, number>;
        const byCategory: Record<WhatsappMessageCategory, number> = { alert: 0, recommendation: 0, recall: 0 };
        let total = 0;
        let fallbackEmails = 0;
        for (const row of grouped) {
            const value = Number(row.total ?? 0);
            byStatus[row.status] = (byStatus[row.status] ?? 0) + value;
            byCategory[row.category] += value;
            total += value;
            fallbackEmails += Number(row.fallbackTotal ?? 0);
        }

        const skipReasons = skipRows.map((row) => ({ reason: row.reason ?? 'unknown', total: Number(row.total ?? 0) })).sort((a, b) => b.total - a.total);

        const acceptedByWhatsapp = byStatus.sent + byStatus.delivered + byStatus.read;
        const delivered = byStatus.delivered + byStatus.read;
        const read = byStatus.read;
        const rate = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

        return {
            from: from.toISOString(),
            to: to.toISOString(),
            total,
            byStatus,
            byCategory,
            sentTotal: acceptedByWhatsapp,
            deliveredTotal: delivered,
            readTotal: read,
            failedTotal: byStatus.failed + byStatus.dead,
            skippedTotal: byStatus.skipped,
            pendingTotal: byStatus.pending + byStatus.processing,
            deliveryRate: rate(delivered, acceptedByWhatsapp),
            readRate: rate(read, acceptedByWhatsapp),
            fallbackEmails,
            skipReasons,
        };
    }
}
