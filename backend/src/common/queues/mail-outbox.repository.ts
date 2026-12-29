import { sanitizeSensitiveErrorText } from '@/common/utils/sanitize-sentry-event';
import { DatabaseType, TransactionClient } from '@/database';
import { mailOutbox } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { and, asc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';

export type MailOutboxRecord = typeof mailOutbox.$inferSelect;

export interface EnqueueMailOutboxInput {
    encryptedPayload: string;
    scheduledFor?: Date;
    maxAttempts?: number;
}

export interface StaleLockRecoveryResult {
    requeued: number;
    deadLettered: number;
}

export interface IMailOutboxRepository {
    enqueue(data: EnqueueMailOutboxInput, tx?: TransactionClient): Promise<MailOutboxRecord>;
    recoverStaleLocks(staleLockMs: number): Promise<StaleLockRecoveryResult>;
    claimBatch(workerId: string, batchSize: number): Promise<MailOutboxRecord[]>;
    markSent(id: string, workerId: string): Promise<boolean>;
    markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null, workerId: string): Promise<boolean>;
    deleteFinishedOlderThan(beforeDate: Date): Promise<number>;
}

export const MAIL_OUTBOX_NOTIFY_CHANNEL = 'mail_outbox_enqueued';

const MAX_ERROR_LENGTH = 500;

function sanitizeAndTruncateError(message: string): string {
    const sanitized = sanitizeSensitiveErrorText(message).trim();
    return sanitized.length > MAX_ERROR_LENGTH ? `${sanitized.slice(0, MAX_ERROR_LENGTH - 3)}...` : sanitized;
}

export class DrizzleMailOutboxRepository implements IMailOutboxRepository {
    constructor(private readonly db: DatabaseType) {}

    async enqueue(data: EnqueueMailOutboxInput, tx?: TransactionClient): Promise<MailOutboxRecord> {
        const executor = tx || this.db;
        const [created] = await executor
            .insert(mailOutbox)
            .values({
                status: 'pending',
                encryptedPayload: data.encryptedPayload,
                scheduledFor: data.scheduledFor ?? new Date(),
                maxAttempts: data.maxAttempts ?? 5,
            })
            .returning();

        // NOTIFY transacional: entregue pelo PostgreSQL somente após o COMMIT (ou imediatamente fora de tx),
        // acordando o worker dedicado sem depender de polling.
        await executor.execute(sql`SELECT pg_notify(${MAIL_OUTBOX_NOTIFY_CHANNEL}, ${created.id})`);

        return created;
    }

    async recoverStaleLocks(staleLockMs: number): Promise<StaleLockRecoveryResult> {
        const now = new Date();
        const staleBefore = new Date(now.getTime() - staleLockMs);

        return this.db.transaction(async (tx) => {
            // Usa o índice parcial `mail_outbox_processing_locked_at_idx` (status = 'processing', locked_at)
            const deadRows = await tx
                .update(mailOutbox)
                .set({
                    status: 'dead',
                    lockedAt: null,
                    lockedBy: null,
                    lastError: 'Worker interrompido após atingir o limite máximo de tentativas.',
                    updatedAt: now,
                })
                .where(and(eq(mailOutbox.status, 'processing'), lte(mailOutbox.lockedAt, staleBefore), gte(mailOutbox.attempts, mailOutbox.maxAttempts)))
                .returning({ id: mailOutbox.id });

            const requeuedRows = await tx
                .update(mailOutbox)
                .set({
                    status: 'pending',
                    scheduledFor: now,
                    lockedAt: null,
                    lockedBy: null,
                    lastError: 'Worker interrompido durante o envio; job reenfileirado automaticamente.',
                    updatedAt: now,
                })
                .where(and(eq(mailOutbox.status, 'processing'), lte(mailOutbox.lockedAt, staleBefore), lt(mailOutbox.attempts, mailOutbox.maxAttempts)))
                .returning({ id: mailOutbox.id });

            return {
                deadLettered: deadRows.length,
                requeued: requeuedRows.length,
            };
        });
    }

    async claimBatch(workerId: string, batchSize: number): Promise<MailOutboxRecord[]> {
        const now = new Date();

        return this.db.transaction(async (tx) => {
            // Query sem OR: Index Scan puro no índice parcial `mail_outbox_pending_scheduled_idx`
            const candidates = await tx
                .select({ id: mailOutbox.id })
                .from(mailOutbox)
                .where(and(eq(mailOutbox.status, 'pending'), lte(mailOutbox.scheduledFor, now)))
                .orderBy(asc(mailOutbox.scheduledFor), asc(mailOutbox.createdAt))
                .limit(batchSize)
                .for('update', { skipLocked: true });

            if (candidates.length === 0) {
                return [];
            }

            const ids = candidates.map((row) => row.id);

            return tx
                .update(mailOutbox)
                .set({
                    status: 'processing',
                    lockedAt: now,
                    lockedBy: workerId,
                    attempts: sql`${mailOutbox.attempts} + 1`,
                    updatedAt: now,
                })
                .where(inArray(mailOutbox.id, ids))
                .returning();
        });
    }

    async markSent(id: string, workerId: string): Promise<boolean> {
        const now = new Date();
        // Fencing token: só finaliza se o job ainda estiver em 'processing' sob a posse deste worker
        const updated = await this.db
            .update(mailOutbox)
            .set({
                status: 'sent',
                sentAt: now,
                // Minimização LGPD: apaga PII e tokens assim que a entrega SMTP é confirmada
                encryptedPayload: null,
                lockedAt: null,
                lockedBy: null,
                lastError: null,
                updatedAt: now,
            })
            .where(and(eq(mailOutbox.id, id), eq(mailOutbox.status, 'processing'), eq(mailOutbox.lockedBy, workerId)))
            .returning({ id: mailOutbox.id });

        return updated.length > 0;
    }

    async markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null, workerId: string): Promise<boolean> {
        const now = new Date();
        // Fencing token: impede que um worker atrasado sobrescreva um job já assumido/entregue por outro worker
        const updated = await this.db
            .update(mailOutbox)
            .set({
                status: nextAttemptAt ? 'pending' : 'dead',
                scheduledFor: nextAttemptAt ?? now,
                lockedAt: null,
                lockedBy: null,
                lastError: sanitizeAndTruncateError(errorMessage),
                updatedAt: now,
            })
            .where(and(eq(mailOutbox.id, id), eq(mailOutbox.status, 'processing'), eq(mailOutbox.lockedBy, workerId)))
            .returning({ id: mailOutbox.id });

        return updated.length > 0;
    }

    async deleteFinishedOlderThan(beforeDate: Date): Promise<number> {
        return deleteInBatches(this.db, mailOutbox, mailOutbox.id, and(inArray(mailOutbox.status, ['sent', 'dead']), lt(mailOutbox.updatedAt, beforeDate)));
    }
}
