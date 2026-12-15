import { DatabaseType, TransactionClient } from '@/database';
import { userConsents } from '@/database/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { ConsentType, GrantConsentInput, UserConsent } from '../types/consents.types';

const DEFAULT_CONSENT_HISTORY_LIMIT = 200;

export interface IConsentsRepository {
    grantConsent(data: GrantConsentInput): Promise<UserConsent>;
    grantConsentsBatch(inputs: GrantConsentInput[]): Promise<UserConsent[]>;
    findActiveByUserId(userId: string): Promise<UserConsent[]>;
    findAllByUserId(userId: string, limit?: number): Promise<UserConsent[]>;
    revokeActiveByType(userId: string, type: ConsentType): Promise<UserConsent | null>;
}

export class DrizzleConsentsRepository implements IConsentsRepository {
    constructor(private readonly db: DatabaseType) {}

    private async grantSingleInTransaction(tx: TransactionClient, data: GrantConsentInput): Promise<UserConsent> {
        const [existingActive] = await tx
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, data.userId), eq(userConsents.type, data.type), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt))
            .limit(1);

        if (existingActive && existingActive.version === data.version) {
            return existingActive;
        }

        if (existingActive) {
            await tx
                .update(userConsents)
                .set({ revokedAt: new Date() })
                .where(and(eq(userConsents.userId, data.userId), eq(userConsents.type, data.type), isNull(userConsents.revokedAt)));
        }

        const [created] = await tx
            .insert(userConsents)
            .values({
                userId: data.userId,
                type: data.type,
                version: data.version,
                ipAddress: data.ipAddress,
                userAgent: data.userAgent,
                revokedAt: null,
            })
            .onConflictDoNothing()
            .returning();

        if (created) {
            return created;
        }

        // Concorrência (outra transação acabou de inserir o consentimento ativo para o mesmo userId + type):
        const [concurrentActive] = await tx
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, data.userId), eq(userConsents.type, data.type), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt))
            .limit(1);

        if (concurrentActive) {
            return concurrentActive;
        }

        throw new Error('Não foi possível registrar nem recuperar o consentimento ativo.');
    }

    async grantConsent(data: GrantConsentInput): Promise<UserConsent> {
        return this.db.transaction(async (tx) => this.grantSingleInTransaction(tx, data));
    }

    async grantConsentsBatch(inputs: GrantConsentInput[]): Promise<UserConsent[]> {
        return this.db.transaction(async (tx) => {
            const results: UserConsent[] = [];
            for (const item of inputs) {
                results.push(await this.grantSingleInTransaction(tx, item));
            }
            return results;
        });
    }

    async findActiveByUserId(userId: string): Promise<UserConsent[]> {
        return this.db
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, userId), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt));
    }

    async findAllByUserId(userId: string, limit = DEFAULT_CONSENT_HISTORY_LIMIT): Promise<UserConsent[]> {
        return this.db.select().from(userConsents).where(eq(userConsents.userId, userId)).orderBy(desc(userConsents.acceptedAt)).limit(Math.max(1, limit));
    }

    async revokeActiveByType(userId: string, type: ConsentType): Promise<UserConsent | null> {
        const [revoked] = await this.db
            .update(userConsents)
            .set({ revokedAt: new Date() })
            .where(and(eq(userConsents.userId, userId), eq(userConsents.type, type), isNull(userConsents.revokedAt)))
            .returning();

        return revoked || null;
    }
}
