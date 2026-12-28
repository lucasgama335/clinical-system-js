import { DatabaseType, TransactionClient } from '@/database';
import { whatsappSessions } from '@/database/schema';
import { eq, sql } from 'drizzle-orm';

export const DEFAULT_WHATSAPP_SESSION_KEY = 'default';

export type WhatsappSession = typeof whatsappSessions.$inferSelect;
export type WhatsappSessionInsert = typeof whatsappSessions.$inferInsert;
export type WhatsappSessionUpdate = Partial<Omit<WhatsappSessionInsert, 'id' | 'sessionKey' | 'createdAt'>>;

export interface IWhatsappSessionsRepository {
    getOrCreateDefault(db?: TransactionClient): Promise<WhatsappSession>;
    findBySessionKey(sessionKey: string): Promise<WhatsappSession | null>;
    updateBySessionKey(sessionKey: string, data: WhatsappSessionUpdate, db?: TransactionClient): Promise<WhatsappSession | null>;
    touchHeartbeat?(sessionKey: string, heartbeatAt: Date): Promise<void>;
}

export class DrizzleWhatsappSessionsRepository implements IWhatsappSessionsRepository {
    constructor(private readonly db: DatabaseType) {}

    async getOrCreateDefault(db?: TransactionClient): Promise<WhatsappSession> {
        const executor = db ?? this.db;
        await executor.insert(whatsappSessions).values({ sessionKey: DEFAULT_WHATSAPP_SESSION_KEY }).onConflictDoNothing({ target: whatsappSessions.sessionKey });
        const [session] = await executor.select().from(whatsappSessions).where(eq(whatsappSessions.sessionKey, DEFAULT_WHATSAPP_SESSION_KEY)).limit(1);
        if (!session) {
            throw new Error('Não foi possível inicializar a sessão padrão do WhatsApp.');
        }
        return session;
    }

    async findBySessionKey(sessionKey: string): Promise<WhatsappSession | null> {
        const [session] = await this.db.select().from(whatsappSessions).where(eq(whatsappSessions.sessionKey, sessionKey)).limit(1);
        return session ?? null;
    }

    async updateBySessionKey(sessionKey: string, data: WhatsappSessionUpdate, db?: TransactionClient): Promise<WhatsappSession | null> {
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(whatsappSessions)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${whatsappSessions.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(whatsappSessions.sessionKey, sessionKey))
            .returning();
        return updated ?? null;
    }

    async touchHeartbeat(sessionKey: string, heartbeatAt: Date): Promise<void> {
        await this.db.update(whatsappSessions).set({ lastHeartbeatAt: heartbeatAt }).where(eq(whatsappSessions.sessionKey, sessionKey));
    }
}
