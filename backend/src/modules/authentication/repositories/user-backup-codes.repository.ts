import { DatabaseType, TransactionClient } from '@/database';
import { userBackupCodes } from '@/database/schema';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';
export interface IUserBackupCodesRepository {
    replaceForUser(userId: string, codeHashes: string[], db?: TransactionClient): Promise<void>;
    consumeByHash(userId: string, codeHash: string, db?: TransactionClient): Promise<boolean>;
    consumeByAnyHash(userId: string, codeHashes: string[], db?: TransactionClient): Promise<boolean>;
    countRemaining(userId: string): Promise<number>;
    deleteAllByUser(userId: string, db?: TransactionClient): Promise<void>;
}
export class DrizzleUserBackupCodesRepository implements IUserBackupCodesRepository {
    constructor(private readonly db: DatabaseType) {}
    async replaceForUser(userId: string, codeHashes: string[], db?: TransactionClient): Promise<void> {
        const execute = async (executor: DatabaseType | TransactionClient) => {
            await executor.delete(userBackupCodes).where(eq(userBackupCodes.userId, userId));
            if (codeHashes.length > 0) {
                await executor.insert(userBackupCodes).values(
                    codeHashes.map((codeHash) => ({
                        userId,
                        codeHash,
                        usedAt: null,
                    })),
                );
            }
        };
        if (db) {
            await execute(db);
            return;
        }
        await this.db.transaction(async (tx) => execute(tx));
    }
    async consumeByHash(userId: string, codeHash: string, db?: TransactionClient): Promise<boolean> {
        return this.consumeByAnyHash(userId, [codeHash], db);
    }
    async consumeByAnyHash(userId: string, codeHashes: string[], db?: TransactionClient): Promise<boolean> {
        const uniqueHashes = [...new Set(codeHashes.filter((hash) => hash.length > 0))];
        if (uniqueHashes.length === 0) {
            return false;
        }
        const executor = db || this.db;
        const hashCondition = uniqueHashes.length === 1 ? eq(userBackupCodes.codeHash, uniqueHashes[0]) : inArray(userBackupCodes.codeHash, uniqueHashes);
        const updated = await executor
            .update(userBackupCodes)
            .set({ usedAt: new Date() })
            .where(and(eq(userBackupCodes.userId, userId), hashCondition, isNull(userBackupCodes.usedAt)))
            .returning({ id: userBackupCodes.id });
        return updated.length > 0;
    }
    async countRemaining(userId: string): Promise<number> {
        const [result] = await this.db
            .select({ total: count() })
            .from(userBackupCodes)
            .where(and(eq(userBackupCodes.userId, userId), isNull(userBackupCodes.usedAt)));
        return Number(result?.total ?? 0);
    }
    async deleteAllByUser(userId: string, db?: TransactionClient): Promise<void> {
        const executor = db || this.db;
        await executor.delete(userBackupCodes).where(eq(userBackupCodes.userId, userId));
    }
}
