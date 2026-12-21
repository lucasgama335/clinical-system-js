import { DatabaseType } from '@/database';
import { whatsappAutomationRules, whatsappCampaigns, whatsappSessions, whatsappTemplates } from '@/database/schema';
import { OBSOLETE_WHATSAPP_TEMPLATE_SLUGS, SYSTEM_WHATSAPP_AUTOMATION_RULES, SYSTEM_WHATSAPP_TEMPLATES } from '@/modules/whatsapp/whatsapp.system-templates';
import { and, count, eq, inArray, notInArray, or } from 'drizzle-orm';

export interface SeedWhatsappResult {
    sessionCreated: boolean;
    templatesTotal: number;
    templatesInserted: number;
    templatesRemoved: number;
    templatesDeactivated: number;
    rulesTotal: number;
    rulesInserted: number;
    obsoleteRulesRemoved: number;
}

/**
 * Seed idempotente da infraestrutura do WhatsApp: sessão padrão (pausada), templates de sistema,
 * automações padrão e limpeza dos templates/regras padrão antigos que foram substituídos.
 * Não sobrescreve templates/regras já existentes (edições do usuário são preservadas).
 */
export async function seedWhatsappDefaults(db: DatabaseType, createdById: string | null = null): Promise<SeedWhatsappResult> {
    const insertedSessions = await db
        .insert(whatsappSessions)
        .values({ sessionKey: 'default', updatedById: createdById })
        .onConflictDoNothing({ target: whatsappSessions.sessionKey })
        .returning({ id: whatsappSessions.id });

    const insertedTemplates = await db
        .insert(whatsappTemplates)
        .values(
            SYSTEM_WHATSAPP_TEMPLATES.map((template) => ({
                slug: template.slug,
                name: template.name,
                category: template.category,
                variants: template.variants,
                guardianVariants: template.guardianVariants,
                emailSubject: template.emailSubject,
                emailHtmlBody: template.emailHtmlBody,
                isActive: true,
                isSystem: true,
                createdById,
                updatedById: null,
            })),
        )
        .onConflictDoNothing({ target: whatsappTemplates.slug })
        .returning({ id: whatsappTemplates.id });

    // Limpeza dos padrões antigos substituídos pelas novas automações: lista explícita de slugs
    // obsoletos e qualquer outro template de sistema que não conste da lista atual.
    const currentSystemSlugs = SYSTEM_WHATSAPP_TEMPLATES.map((template) => template.slug);
    let templatesRemoved = 0;
    let templatesDeactivated = 0;
    let obsoleteRulesRemoved = 0;
    const obsoleteTemplates = await db
        .select({ id: whatsappTemplates.id, slug: whatsappTemplates.slug })
        .from(whatsappTemplates)
        .where(
            or(
                inArray(whatsappTemplates.slug, [...OBSOLETE_WHATSAPP_TEMPLATE_SLUGS]),
                and(eq(whatsappTemplates.isSystem, true), notInArray(whatsappTemplates.slug, currentSystemSlugs)),
            ),
        );
    for (const obsolete of obsoleteTemplates) {
        const removedRules = await db.delete(whatsappAutomationRules).where(eq(whatsappAutomationRules.templateId, obsolete.id)).returning({ id: whatsappAutomationRules.id });
        obsoleteRulesRemoved += removedRules.length;

        const [campaignUsage] = await db.select({ total: count() }).from(whatsappCampaigns).where(eq(whatsappCampaigns.templateId, obsolete.id));
        const [ruleUsage] = await db.select({ total: count() }).from(whatsappAutomationRules).where(eq(whatsappAutomationRules.templateId, obsolete.id));
        if (Number(campaignUsage?.total ?? 0) > 0 || Number(ruleUsage?.total ?? 0) > 0) {
            // Em uso por campanha/regra criada pelo usuário: não é possível excluir (FK restrict), apenas desativar
            await db.update(whatsappTemplates).set({ isActive: false, updatedById: null }).where(eq(whatsappTemplates.id, obsolete.id));
            templatesDeactivated += 1;
            continue;
        }
        await db.delete(whatsappTemplates).where(eq(whatsappTemplates.id, obsolete.id));
        templatesRemoved += 1;
    }

    const systemSlugs = SYSTEM_WHATSAPP_AUTOMATION_RULES.map((rule) => rule.templateSlug);
    const templateRows = await db.select({ id: whatsappTemplates.id, slug: whatsappTemplates.slug }).from(whatsappTemplates).where(inArray(whatsappTemplates.slug, systemSlugs));
    const templateIdBySlug = new Map(templateRows.map((row) => [row.slug, row.id]));

    let rulesInserted = 0;
    for (const rule of SYSTEM_WHATSAPP_AUTOMATION_RULES) {
        const templateId = templateIdBySlug.get(rule.templateSlug);
        if (!templateId) {
            continue;
        }
        const [existing] = await db
            .select({ id: whatsappAutomationRules.id })
            .from(whatsappAutomationRules)
            .where(and(eq(whatsappAutomationRules.trigger, rule.trigger), eq(whatsappAutomationRules.isSystem, true)))
            .limit(1);
        if (existing) {
            continue;
        }
        await db.insert(whatsappAutomationRules).values({
            name: rule.name,
            category: rule.category,
            trigger: rule.trigger,
            offsetMinutes: rule.offsetMinutes,
            templateId,
            departmentIds: null,
            professionalIds: null,
            appointmentTypes: null,
            isActive: true,
            isSystem: true,
            createdById,
            updatedById: null,
        });
        rulesInserted += 1;
    }

    return {
        sessionCreated: insertedSessions.length > 0,
        templatesTotal: SYSTEM_WHATSAPP_TEMPLATES.length,
        templatesInserted: insertedTemplates.length,
        templatesRemoved,
        templatesDeactivated,
        rulesTotal: SYSTEM_WHATSAPP_AUTOMATION_RULES.length,
        rulesInserted,
        obsoleteRulesRemoved,
    };
}
