import { DatabaseType, TransactionClient } from '@/database';
import { trustedDevices } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { and, desc, eq, gt, inArray, isNull, lt, not, or, sql } from 'drizzle-orm';
import { TrustedDevice } from '../types/authentication.types';

export interface CreateTrustedDeviceInput {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    ipAddress: string;
    browser: string | null;
    os: string | null;
    deviceType: string | null;
}

export interface ITrustedDevicesRepository {
    create(data: CreateTrustedDeviceInput): Promise<TrustedDevice>;
    findValidByTokenHash(userId: string, tokenHash: string): Promise<TrustedDevice | null>;
    touchLastUsed(id: string): Promise<void>;
    findActiveByUserId(userId: string): Promise<TrustedDevice[]>;
    revokeById(userId: string, deviceId: string): Promise<TrustedDevice | null>;
    revokeAllByUser(userId: string, exceptTokenHash?: string, db?: TransactionClient): Promise<void>;
    revokeOldestActiveDevicesBeyondLimit(userId: string, maxTrustedDevices: number, db?: TransactionClient): Promise<number>;
    deleteExpiredOrOldRevoked(revokedBeforeDate: Date): Promise<number>;
}

export class DrizzleTrustedDevicesRepository implements ITrustedDevicesRepository {
    constructor(private readonly db: DatabaseType) {}

    async create(data: CreateTrustedDeviceInput): Promise<TrustedDevice> {
        const [device] = await this.db
            .insert(trustedDevices)
            .values({
                userId: data.userId,
                tokenHash: data.tokenHash,
                expiresAt: data.expiresAt,
                revokedAt: null,
                lastUsedAt: new Date(),
                ipAddress: data.ipAddress,
                browser: data.browser,
                os: data.os,
                deviceType: data.deviceType,
            })
            .returning();

        return device;
    }

    async findValidByTokenHash(userId: string, tokenHash: string): Promise<TrustedDevice | null> {
        const [device] = await this.db
            .select()
            .from(trustedDevices)
            .where(and(eq(trustedDevices.userId, userId), eq(trustedDevices.tokenHash, tokenHash), isNull(trustedDevices.revokedAt), gt(trustedDevices.expiresAt, new Date())));

        return device || null;
    }

    async touchLastUsed(id: string): Promise<void> {
        await this.db.update(trustedDevices).set({ lastUsedAt: new Date() }).where(eq(trustedDevices.id, id));
    }

    async findActiveByUserId(userId: string): Promise<TrustedDevice[]> {
        return this.db
            .select()
            .from(trustedDevices)
            .where(and(eq(trustedDevices.userId, userId), isNull(trustedDevices.revokedAt), gt(trustedDevices.expiresAt, new Date())))
            .orderBy(desc(trustedDevices.createdAt));
    }

    async revokeById(userId: string, deviceId: string): Promise<TrustedDevice | null> {
        const [revoked] = await this.db
            .update(trustedDevices)
            .set({ revokedAt: new Date() })
            .where(and(eq(trustedDevices.id, deviceId), eq(trustedDevices.userId, userId), isNull(trustedDevices.revokedAt)))
            .returning();

        return revoked || null;
    }

    async revokeAllByUser(userId: string, exceptTokenHash?: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        const conditions = [eq(trustedDevices.userId, userId), isNull(trustedDevices.revokedAt)];
        if (exceptTokenHash) {
            conditions.push(not(eq(trustedDevices.tokenHash, exceptTokenHash)));
        }

        await executor
            .update(trustedDevices)
            .set({ revokedAt: new Date() })
            .where(and(...conditions));
    }

    async revokeOldestActiveDevicesBeyondLimit(userId: string, maxTrustedDevices: number, db?: TransactionClient): Promise<number> {
        const executor = db || this.db;
        const now = new Date();
        const limit = Math.max(1, maxTrustedDevices);

        const excessDevices = await executor
            .select({ id: trustedDevices.id })
            .from(trustedDevices)
            .where(and(eq(trustedDevices.userId, userId), isNull(trustedDevices.revokedAt), gt(trustedDevices.expiresAt, now)))
            .orderBy(desc(sql`COALESCE(${trustedDevices.lastUsedAt}, ${trustedDevices.createdAt})`), desc(trustedDevices.createdAt), desc(trustedDevices.id))
            .offset(limit);

        if (excessDevices.length === 0) {
            return 0;
        }

        const excessIds = excessDevices.map((row) => row.id);
        const revoked = await executor
            .update(trustedDevices)
            .set({ revokedAt: now })
            .where(and(inArray(trustedDevices.id, excessIds), isNull(trustedDevices.revokedAt)))
            .returning({ id: trustedDevices.id });

        return revoked.length;
    }

    async deleteExpiredOrOldRevoked(revokedBeforeDate: Date): Promise<number> {
        const now = new Date();
        return deleteInBatches(this.db, trustedDevices, trustedDevices.id, or(lt(trustedDevices.expiresAt, now), lt(trustedDevices.revokedAt, revokedBeforeDate)));
    }
}
