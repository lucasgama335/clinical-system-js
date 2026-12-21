import { DatabaseType, TransactionClient } from '@/database';
import { whatsappAutomationRules, whatsappAutomationTrigger } from '@/database/schema';
import { and, asc, eq, sql } from 'drizzle-orm';

export type WhatsappAutomationRule = typeof whatsappAutomationRules.$inferSelect;
export type WhatsappAutomationTriggerName = (typeof whatsappAutomationTrigger.enumValues)[number];
export type CreateWhatsappAutomationRuleInput = Omit<typeof whatsappAutomationRules.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateWhatsappAutomationRuleInput = Partial<Omit<typeof whatsappAutomationRules.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>>;

export interface IWhatsappAutomationRulesRepository {
    findAll(): Promise<WhatsappAutomationRule[]>;
    findById(id: string): Promise<WhatsappAutomationRule | null>;
    findActiveByTrigger(trigger: WhatsappAutomationTriggerName): Promise<WhatsappAutomationRule[]>;
    create(data: CreateWhatsappAutomationRuleInput, db?: TransactionClient): Promise<WhatsappAutomationRule>;
    update(id: string, data: UpdateWhatsappAutomationRuleInput, db?: TransactionClient): Promise<WhatsappAutomationRule | null>;
    delete(id: string): Promise<boolean>;
}

export class DrizzleWhatsappAutomationRulesRepository implements IWhatsappAutomationRulesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findAll(): Promise<WhatsappAutomationRule[]> {
        return this.db.select().from(whatsappAutomationRules).orderBy(asc(whatsappAutomationRules.trigger), asc(whatsappAutomationRules.offsetMinutes));
    }

    async findById(id: string): Promise<WhatsappAutomationRule | null> {
        const [rule] = await this.db.select().from(whatsappAutomationRules).where(eq(whatsappAutomationRules.id, id)).limit(1);
        return rule ?? null;
    }

    async findActiveByTrigger(trigger: WhatsappAutomationTriggerName): Promise<WhatsappAutomationRule[]> {
        return this.db
            .select()
            .from(whatsappAutomationRules)
            .where(and(eq(whatsappAutomationRules.isActive, true), eq(whatsappAutomationRules.trigger, trigger)))
            .orderBy(asc(whatsappAutomationRules.offsetMinutes));
    }

    async create(data: CreateWhatsappAutomationRuleInput, db?: TransactionClient): Promise<WhatsappAutomationRule> {
        const executor = db ?? this.db;
        const [created] = await executor.insert(whatsappAutomationRules).values(data).returning();
        return created;
    }

    async update(id: string, data: UpdateWhatsappAutomationRuleInput, db?: TransactionClient): Promise<WhatsappAutomationRule | null> {
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(whatsappAutomationRules)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${whatsappAutomationRules.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(whatsappAutomationRules.id, id))
            .returning();
        return updated ?? null;
    }

    async delete(id: string): Promise<boolean> {
        const deleted = await this.db.delete(whatsappAutomationRules).where(eq(whatsappAutomationRules.id, id)).returning({ id: whatsappAutomationRules.id });
        return deleted.length > 0;
    }
}
