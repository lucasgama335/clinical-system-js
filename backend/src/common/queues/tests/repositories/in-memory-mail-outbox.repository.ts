import { sanitizeSensitiveErrorText } from '@/common/utils/sanitize-sentry-event';
import { TransactionClient } from '@/database';
import crypto from 'node:crypto';
import { EnqueueMailOutboxInput, IMailOutboxRepository, MailOutboxRecord, StaleLockRecoveryResult } from '../../mail-outbox.repository';

export class InMemoryMailOutboxRepository implements IMailOutboxRepository {
    public items: MailOutboxRecord[] = [];

    async enqueue(data: EnqueueMailOutboxInput, _tx?: TransactionClient): Promise<MailOutboxRecord> {
        const now = new Date();
        const record: MailOutboxRecord = {
            id: crypto.randomUUID(),
            status: 'pending',
            encryptedPayload: data.encryptedPayload,
            attempts: 0,
            maxAttempts: data.maxAttempts ?? 5,
            scheduledFor: data.scheduledFor ?? now,
            lockedAt: null,
            lockedBy: null,
            lastError: null,
            sentAt: null,
            createdAt: now,
            updatedAt: now,
        };
        this.items.push(record);
        return record;
    }

    async recoverStaleLocks(staleLockMs: number): Promise<StaleLockRecoveryResult> {
        const now = new Date();
        const staleBefore = new Date(now.getTime() - staleLockMs);
        let deadLettered = 0;
        let requeued = 0;

        for (const item of this.items) {
            if (item.status !== 'processing' || item.lockedAt === null || item.lockedAt > staleBefore) {
                continue;
            }

            item.lockedAt = null;
            item.lockedBy = null;
            item.updatedAt = now;

            if (item.attempts >= item.maxAttempts) {
                item.status = 'dead';
                item.lastError = 'Worker interrompido após atingir o limite máximo de tentativas.';
                deadLettered += 1;
            } else {
                item.status = 'pending';
                item.scheduledFor = now;
                item.lastError = 'Worker interrompido durante o envio; job reenfileirado automaticamente.';
                requeued += 1;
            }
        }

        return { requeued, deadLettered };
    }

    async claimBatch(workerId: string, batchSize: number): Promise<MailOutboxRecord[]> {
        const now = new Date();
        const claimed: MailOutboxRecord[] = [];

        for (const item of this.items) {
            if (claimed.length >= batchSize) break;

            if (item.status === 'pending' && item.scheduledFor <= now) {
                item.status = 'processing';
                item.lockedAt = now;
                item.lockedBy = workerId;
                item.attempts += 1;
                item.updatedAt = now;
                claimed.push({ ...item });
            }
        }

        return claimed;
    }

    async markSent(id: string, workerId: string): Promise<boolean> {
        const item = this.items.find((i) => i.id === id && i.status === 'processing' && i.lockedBy === workerId);
        if (!item) return false;

        item.status = 'sent';
        item.sentAt = new Date();
        item.encryptedPayload = null;
        item.lockedAt = null;
        item.lockedBy = null;
        item.lastError = null;
        item.updatedAt = new Date();
        return true;
    }

    async markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null, workerId: string): Promise<boolean> {
        const item = this.items.find((i) => i.id === id && i.status === 'processing' && i.lockedBy === workerId);
        if (!item) return false;

        item.status = nextAttemptAt ? 'pending' : 'dead';
        item.scheduledFor = nextAttemptAt ?? new Date();
        item.lockedAt = null;
        item.lockedBy = null;
        item.lastError = sanitizeSensitiveErrorText(errorMessage).trim();
        item.updatedAt = new Date();
        return true;
    }

    async deleteFinishedOlderThan(beforeDate: Date): Promise<number> {
        const beforeCount = this.items.length;
        this.items = this.items.filter((i) => !((i.status === 'sent' || i.status === 'dead') && i.updatedAt < beforeDate));
        return beforeCount - this.items.length;
    }
}
