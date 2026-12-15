import { DatabaseType, TransactionClient } from '@/database';
import { userConsents } from '@/database/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { ConsentType, GrantConsentInput, GrantConsentResult, UserConsent } from '../types/consents.types';

const DEFAULT_CONSENT_HISTORY_LIMIT = 200;

export interface IConsentsRepository {
    grantConsent(data: GrantConsentInput, tx?: TransactionClient): Promise<GrantConsentResult>;
    grantConsentsBatch(inputs: GrantConsentInput[], tx?: TransactionClient): Promise<GrantConsentResult[]>;
    findActiveByUserId(userId: string, tx?: TransactionClient): Promise<UserConsent[]>;
    findAllByUserId(userId: string, limit?: number, tx?: TransactionClient): Promise<UserConsent[]>;
    revokeActiveByType(userId: string, type: ConsentType, tx?: TransactionClient): Promise<UserConsent | null>;
}

export class DrizzleConsentsRepository implements IConsentsRepository {
    constructor(private readonly db: DatabaseType) {}

    private async grantSingleInTransaction(tx: TransactionClient, data: GrantConsentInput): Promise<GrantConsentResult> {
        const [existingActive] = await tx
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, data.userId), eq(userConsents.type, data.type), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt))
            .limit(1)
            .for('update');

        if (existingActive && existingActive.version === data.version) {
            return { consent: existingActive, created: false };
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
            return { consent: created, created: true };
        }

        // Concorrência (outra transação acabou de inserir o consentimento ativo para o mesmo userId + type):
        const [concurrentActive] = await tx
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, data.userId), eq(userConsents.type, data.type), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt))
            .limit(1);

        if (concurrentActive) {
            return { consent: concurrentActive, created: false };
        }

        throw new Error('Não foi possível registrar nem recuperar o consentimento ativo.');
    }

    async grantConsent(data: GrantConsentInput, tx?: TransactionClient): Promise<GrantConsentResult> {
        if (tx) {
            return this.grantSingleInTransaction(tx, data);
        }

        return this.db.transaction(async (innerTx) => this.grantSingleInTransaction(innerTx, data));
    }

    async grantConsentsBatch(inputs: GrantConsentInput[], tx?: TransactionClient): Promise<GrantConsentResult[]> {
        const execute = async (executorTx: TransactionClient): Promise<GrantConsentResult[]> => {
            const results: GrantConsentResult[] = [];
            for (const item of inputs) {
                results.push(await this.grantSingleInTransaction(executorTx, item));
            }
            return results;
        };

        if (tx) {
            return execute(tx);
        }

        return this.db.transaction(async (innerTx) => execute(innerTx));
    }

    async findActiveByUserId(userId: string, tx?: TransactionClient): Promise<UserConsent[]> {
        const executor = tx || this.db;
        return executor
            .select()
            .from(userConsents)
            .where(and(eq(userConsents.userId, userId), isNull(userConsents.revokedAt)))
            .orderBy(desc(userConsents.acceptedAt));
    }

    async findAllByUserId(userId: string, limit = DEFAULT_CONSENT_HISTORY_LIMIT, tx?: TransactionClient): Promise<UserConsent[]> {
        const executor = tx || this.db;
        return executor.select().from(userConsents).where(eq(userConsents.userId, userId)).orderBy(desc(userConsents.acceptedAt)).limit(Math.max(1, limit));
    }

    async revokeActiveByType(userId: string, type: ConsentType, tx?: TransactionClient): Promise<UserConsent | null> {
        const executor = tx || this.db;
        const [revoked] = await executor
            .update(userConsents)
            .set({ revokedAt: new Date() })
            .where(and(eq(userConsents.userId, userId), eq(userConsents.type, type), isNull(userConsents.revokedAt)))
            .returning();

        return revoked || null;
    }
}
