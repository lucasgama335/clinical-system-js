import { DatabaseType, TransactionClient } from '@/database';
import { whatsappMessageCategory, whatsappTemplates } from '@/database/schema';
import { and, desc, eq, sql } from 'drizzle-orm';

export type WhatsappTemplate = typeof whatsappTemplates.$inferSelect;
export type WhatsappTemplateCategory = (typeof whatsappMessageCategory.enumValues)[number];
export type CreateWhatsappTemplateInput = Omit<typeof whatsappTemplates.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateWhatsappTemplateInput = Partial<Omit<typeof whatsappTemplates.$inferInsert, 'id' | 'slug' | 'createdAt' | 'updatedAt'>>;

export interface IWhatsappTemplatesRepository {
    findAll(category?: WhatsappTemplateCategory): Promise<WhatsappTemplate[]>;
    findById(id: string): Promise<WhatsappTemplate | null>;
    findBySlug(slug: string): Promise<WhatsappTemplate | null>;
    create(data: CreateWhatsappTemplateInput, db?: TransactionClient): Promise<WhatsappTemplate>;
    update(id: string, data: UpdateWhatsappTemplateInput, db?: TransactionClient): Promise<WhatsappTemplate | null>;
    delete(id: string): Promise<boolean>;
}

export class DrizzleWhatsappTemplatesRepository implements IWhatsappTemplatesRepository {
    constructor(private readonly db: DatabaseType) {}

    async findAll(category?: WhatsappTemplateCategory): Promise<WhatsappTemplate[]> {
        const query = this.db.select().from(whatsappTemplates);
        const rows = category
            ? await query.where(eq(whatsappTemplates.category, category)).orderBy(desc(whatsappTemplates.isSystem), whatsappTemplates.name)
            : await query.orderBy(desc(whatsappTemplates.isSystem), whatsappTemplates.category, whatsappTemplates.name);
        return rows;
    }

    async findById(id: string): Promise<WhatsappTemplate | null> {
        const [template] = await this.db.select().from(whatsappTemplates).where(eq(whatsappTemplates.id, id)).limit(1);
        return template ?? null;
    }

    async findBySlug(slug: string): Promise<WhatsappTemplate | null> {
        const [template] = await this.db.select().from(whatsappTemplates).where(eq(whatsappTemplates.slug, slug)).limit(1);
        return template ?? null;
    }

    async create(data: CreateWhatsappTemplateInput, db?: TransactionClient): Promise<WhatsappTemplate> {
        const executor = db ?? this.db;
        const [created] = await executor.insert(whatsappTemplates).values(data).returning();
        return created;
    }

    async update(id: string, data: UpdateWhatsappTemplateInput, db?: TransactionClient): Promise<WhatsappTemplate | null> {
        const executor = db ?? this.db;
        const [updated] = await executor
            .update(whatsappTemplates)
            .set({
                ...data,
                updatedAt: sql`GREATEST(now(), ${whatsappTemplates.updatedAt} + interval '1 millisecond')`,
            })
            .where(eq(whatsappTemplates.id, id))
            .returning();
        return updated ?? null;
    }

    async delete(id: string): Promise<boolean> {
        const deleted = await this.db
            .delete(whatsappTemplates)
            .where(and(eq(whatsappTemplates.id, id), eq(whatsappTemplates.isSystem, false)))
            .returning({ id: whatsappTemplates.id });
        return deleted.length > 0;
    }
}
