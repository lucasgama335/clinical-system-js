import { TransactionClient } from '@/database';
import { IRefreshTokensRepository } from '../../repositories/refresh-tokens.repository';
import { RefreshToken } from '../../types/authentication.types';

export class InMemoryRefreshTokensRepository implements IRefreshTokensRepository {
    public items: RefreshToken[] = [];
    private txQueue: Promise<unknown> = Promise.resolve();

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
        _db?: TransactionClient,
        isPersistent = true,
        browser: string | null = null,
    ): Promise<string> {
        const newToken: RefreshToken = {
            id: `rt-${Math.random().toString(36).substring(2, 9)}`,
            userId,
            hashedToken,
            expiresAt,
            isPersistent,
            revokedAt: null,
            ipAddress,
            city,
            region,
            country,
            os,
            deviceType,
            browser,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        this.items.push(newToken);
        return newToken.id;
    }

    async findById(id: string): Promise<RefreshToken | null> {
        return this.items.find((token) => token.id === id) || null;
    }

    async findByTokenHash(hashedToken: string): Promise<RefreshToken | null> {
        return this.items.find((token) => token.hashedToken === hashedToken) || null;
    }

    async findActiveByUserId(userId: string): Promise<RefreshToken[]> {
        const now = new Date();
        return this.items
            .filter((token) => token.userId === userId && token.revokedAt === null && token.expiresAt > now)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    async revokeToken(id: string, _db?: TransactionClient, expireImmediately = false): Promise<boolean> {
        const tokenIndex = this.items.findIndex((token) => token.id === id && token.revokedAt === null);

        if (tokenIndex === -1) {
            return false;
        }

        const now = new Date();
        this.items[tokenIndex].revokedAt = now;
        this.items[tokenIndex].updatedAt = now;
        if (expireImmediately) {
            this.items[tokenIndex].expiresAt = new Date(now.getTime() - 1);
        }
        return true;
    }

    async revokeAllTokensByUser(userId: string, exceptHashedToken?: string, _db?: TransactionClient): Promise<void> {
        const now = new Date();
        const expiredAt = new Date(now.getTime() - 1);

        for (let i = 0; i < this.items.length; i++) {
            const token = this.items[i];

            if (token.userId === userId && token.revokedAt === null) {
                if (exceptHashedToken && token.hashedToken === exceptHashedToken) {
                    continue;
                }

                this.items[i].revokedAt = now;
                this.items[i].updatedAt = now;
                this.items[i].expiresAt = expiredAt;
            }
        }
    }

    async revokeOldestActiveSessionsBeyondLimit(userId: string, maxActiveSessions: number, _db?: TransactionClient): Promise<string[]> {
        const now = new Date();
        const expiredAt = new Date(now.getTime() - 1);
        const limit = Math.max(1, maxActiveSessions);

        const active = this.items
            .filter((token) => token.userId === userId && token.revokedAt === null && token.expiresAt > now)
            .sort((a, b) => {
                const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
                return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
            });

        const excess = active.slice(limit);
        const revokedIds: string[] = [];

        for (const token of excess) {
            token.revokedAt = now;
            token.updatedAt = now;
            token.expiresAt = expiredAt;
            revokedIds.push(token.id);
        }

        return revokedIds;
    }

    async deleteExpiredOrOldRevoked(revokedBeforeDate: Date): Promise<number> {
        const now = new Date();
        const beforeCount = this.items.length;
        this.items = this.items.filter((token) => {
            const isExpired = token.expiresAt < now;
            const isOldRevoked = token.revokedAt !== null && token.revokedAt < revokedBeforeDate;
            return !isExpired && !isOldRevoked;
        });
        return beforeCount - this.items.length;
    }

    async findByTokenHashForUpdate(hashedToken: string, _db: TransactionClient): Promise<RefreshToken | null> {
        return this.findByTokenHash(hashedToken);
    }

    async transaction<T>(fn: (db: TransactionClient) => Promise<T>): Promise<T> {
        const run = this.txQueue.then(() => fn({} as TransactionClient));
        this.txQueue = run.catch(() => undefined);
        return run;
    }
}
