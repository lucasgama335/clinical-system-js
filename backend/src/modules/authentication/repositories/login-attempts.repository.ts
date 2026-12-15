import { DatabaseType, TransactionClient } from '@/database';
import { loginAttempts } from '@/database/schema';
import { deleteInBatches } from '@/database/utils/delete-in-batches';
import { count, desc, eq, lt, or } from 'drizzle-orm';
import { LoginAttempt } from '../types/authentication.types';

export interface ILoginAttemptsRepository {
    generateAttempt(
        status: 'success' | 'fail',
        ipAddress: string,
        city: string | null,
        region: string | null,
        country: string | null,
        os: string | null,
        deviceType: string | null,
        email?: string,
        userId?: string,
        browser?: string | null,
    ): Promise<LoginAttempt | null>;
    findByUserId(userId: string, page: number, limit: number): Promise<{ attempts: LoginAttempt[]; total: number }>;
    anonymizeByUser(userId: string, email?: string, db?: TransactionClient): Promise<void>;
    deleteOlderThan(beforeDate: Date): Promise<number>;
}

export class DrizzleLoginAttemptsRepository implements ILoginAttemptsRepository {
    constructor(private readonly db: DatabaseType) {}

    async generateAttempt(
        status: 'success' | 'fail',
        ipAddress: string,
        city: string | null,
        region: string | null,
        country: string | null,
        os: string | null,
        deviceType: string | null,
        email?: string,
        userId?: string,
        browser: string | null = null,
    ): Promise<LoginAttempt | null> {
        const [attempt] = await this.db
            .insert(loginAttempts)
            .values({
                status,
                ipAddress,
                city,
                region,
                country,
                browser,
                os,
                deviceType,
                email: email ?? null,
                userId: userId ?? null,
            })
            .returning();

        return attempt || null;
    }

    async findByUserId(userId: string, page: number, limit: number): Promise<{ attempts: LoginAttempt[]; total: number }> {
        const offset = (page - 1) * limit;
        const [countResult] = await this.db.select({ count: count() }).from(loginAttempts).where(eq(loginAttempts.userId, userId));
        const total = Number(countResult?.count ?? 0);

        if (total === 0 || offset >= total) {
            return { attempts: [], total };
        }

        const attempts = await this.db.select().from(loginAttempts).where(eq(loginAttempts.userId, userId)).orderBy(desc(loginAttempts.createdAt)).limit(limit).offset(offset);

        return { attempts, total };
    }

    async anonymizeByUser(userId: string, email?: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        const condition = email ? or(eq(loginAttempts.userId, userId), eq(loginAttempts.email, email)) : eq(loginAttempts.userId, userId);

        await executor
            .update(loginAttempts)
            .set({
                userId: null,
                email: null,
                ipAddress: '0.0.0.0',
                city: null,
                region: null,
                country: null,
                browser: null,
                os: null,
                deviceType: null,
            })
            .where(condition);
    }

    async deleteOlderThan(beforeDate: Date): Promise<number> {
        return deleteInBatches(this.db, loginAttempts, loginAttempts.id, lt(loginAttempts.createdAt, beforeDate));
    }
}
