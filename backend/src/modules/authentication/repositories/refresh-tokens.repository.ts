import { DatabaseType, TransactionClient } from '@/database';
import { refreshTokens } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { and, desc, eq, gt, inArray, isNull, lt, not, or } from 'drizzle-orm';
import { RefreshToken } from '../types/authentication.types';

export interface IRefreshTokensRepository {
    create(
        userId: string,
        hashedToken: string,
        expiresAt: Date,
        ipAddress: string,
        city: string | null,
        region: string | null,
        country: string | null,
        os: string | null,
        deviceType: string | null,
        db?: TransactionClient,
        isPersistent?: boolean,
        browser?: string | null,
    ): Promise<string>;
    findById(id: string): Promise<RefreshToken | null>;
    findByTokenHash(hashedToken: string): Promise<RefreshToken | null>;
    findActiveByUserId(userId: string): Promise<RefreshToken[]>;
    revokeToken(id: string, db?: TransactionClient, expireImmediately?: boolean): Promise<boolean>;
    revokeAllTokensByUser(userId: string, exceptHashedToken?: string, db?: TransactionClient): Promise<void>;
    revokeOldestActiveSessionsBeyondLimit(userId: string, maxActiveSessions: number, db?: TransactionClient): Promise<string[]>;
    deleteExpiredOrOldRevoked(revokedBeforeDate: Date): Promise<number>;
    transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T>;
    findByTokenHashForUpdate(hashedToken: string, db: TransactionClient): Promise<RefreshToken | null>;
}

export class DrizzleRefreshsTokenRepository implements IRefreshTokensRepository {
    constructor(private readonly db: DatabaseType) {}

    async create(
        userId: string,
        hashedToken: string,
        expiresAt: Date,
        ipAddress: string,
        city: string | null,
        region: string | null,
        country: string | null,
        os: string | null,
        deviceType: string | null,
        db?: TransactionClient,
        isPersistent = true,
        browser: string | null = null,
    ): Promise<string> {
        const executor = db || this.db;
        const [tokenRecord] = await executor
            .insert(refreshTokens)
            .values({
                userId,
                hashedToken,
                expiresAt,
                isPersistent,
                revokedAt: null,
                ipAddress,
                city,
                region,
                country,
                browser,
                os,
                deviceType,
            })
            .returning();

        return tokenRecord.id;
    }

    async findById(id: string): Promise<RefreshToken | null> {
        const [tokenRecord] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.id, id));

        return tokenRecord || null;
    }

    async findByTokenHash(hashedToken: string): Promise<RefreshToken | null> {
        const [tokenRecord] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.hashedToken, hashedToken));

        return tokenRecord || null;
    }

    async findActiveByUserId(userId: string): Promise<RefreshToken[]> {
        return this.db
            .select()
            .from(refreshTokens)
            .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt), gt(refreshTokens.expiresAt, new Date())))
            .orderBy(desc(refreshTokens.createdAt));
    }

    async revokeToken(id: string, db?: TransactionClient, expireImmediately = false): Promise<boolean> {
        const executor = db || this.db;
        const now = new Date();
        const updatePayload: { revokedAt: Date; updatedAt: Date; expiresAt?: Date } = {
            revokedAt: now,
            updatedAt: now,
        };
        if (expireImmediately) {
            updatePayload.expiresAt = new Date(now.getTime() - 1);
        }

        const result = await executor
            .update(refreshTokens)
            .set(updatePayload)
            .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
            .returning({ id: refreshTokens.id });

        return result.length > 0;
    }

    async revokeAllTokensByUser(userId: string, exceptHashedToken?: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        const now = new Date();

        const conditions = [eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)];

        if (exceptHashedToken) {
            conditions.push(not(eq(refreshTokens.hashedToken, exceptHashedToken)));
        }

        // Revogação definitiva expira o registro imediatamente (expiresAt < now),
        // diferenciando-se da rotação normal e impedindo entrada no grace period.
        await executor
            .update(refreshTokens)
            .set({
                revokedAt: now,
                updatedAt: now,
                expiresAt: new Date(now.getTime() - 1),
            })
            .where(and(...conditions));
    }

    async revokeOldestActiveSessionsBeyondLimit(userId: string, maxActiveSessions: number, db?: TransactionClient): Promise<string[]> {
        const executor = db || this.db;
        const now = new Date();
        const limit = Math.max(1, maxActiveSessions);

        const excessSessions = await executor
            .select({ id: refreshTokens.id })
            .from(refreshTokens)
            .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt), gt(refreshTokens.expiresAt, now)))
            .orderBy(desc(refreshTokens.createdAt), desc(refreshTokens.id))
            .offset(limit);

        if (excessSessions.length === 0) {
            return [];
        }

        const excessIds = excessSessions.map((row) => row.id);
        const revoked = await executor
            .update(refreshTokens)
            .set({
                revokedAt: now,
                updatedAt: now,
                expiresAt: new Date(now.getTime() - 1),
            })
            .where(and(inArray(refreshTokens.id, excessIds), isNull(refreshTokens.revokedAt)))
            .returning({ id: refreshTokens.id });

        return revoked.map((row) => row.id);
    }

    async deleteExpiredOrOldRevoked(revokedBeforeDate: Date): Promise<number> {
        const now = new Date();
        return deleteInBatches(this.db, refreshTokens, refreshTokens.id, or(lt(refreshTokens.expiresAt, now), lt(refreshTokens.revokedAt, revokedBeforeDate)));
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        return await this.db.transaction(fn);
    }

    async findByTokenHashForUpdate(hashedToken: string, db: TransactionClient): Promise<RefreshToken | null> {
        const [tokenRecord] = await db.select().from(refreshTokens).where(eq(refreshTokens.hashedToken, hashedToken)).for('update');

        return tokenRecord || null;
    }
}
