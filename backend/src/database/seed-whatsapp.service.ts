import { sanitizeEmailHtmlFragment } from '@/common/mail/mail-html';
import { DatabaseType } from '@/database';
import { whatsappAutomationRules, whatsappCampaigns, whatsappSessions, whatsappTemplates } from '@/database/schema';
import {
    OBSOLETE_WHATSAPP_TEMPLATE_SLUGS,
    SYSTEM_WHATSAPP_AUTOMATION_RULES,
    SYSTEM_WHATSAPP_TEMPLATES,
    type SystemWhatsappTemplateDefinition,
} from '@/modules/whatsapp/whatsapp.system-templates';
import { and, count, eq, inArray, notInArray, or } from 'drizzle-orm';

export interface SeedWhatsappResult {
    sessionCreated: boolean;
    templatesTotal: number;
    templatesInserted: number;
    templatesUpdated: number;
    templatesRemoved: number;
    templatesDeactivated: number;
    rulesTotal: number;
    rulesInserted: number;
    obsoleteRulesRemoved: number;
}

export interface SystemTemplateSyncContent {
    name: string;
    category: 'alert' | 'recommendation' | 'recall';
    variants: string[];
    guardianVariants: string[];
    emailSubject: string | null;
    emailHtmlBody: string | null;
}

function buildSystemTemplateContent(definition: SystemWhatsappTemplateDefinition): SystemTemplateSyncContent {
    const sanitizedEmailHtmlBody = definition.emailHtmlBody ? sanitizeEmailHtmlFragment(definition.emailHtmlBody) || null : null;
    // Se o corpo sanitizado ficar vazio, remove também o assunto para manter o par assunto+corpo.
    const emailSubject = sanitizedEmailHtmlBody ? definition.emailSubject : null;
    return {
        name: definition.name,
        category: definition.category,
        variants: [...definition.variants],
        guardianVariants: [...definition.guardianVariants],
        emailSubject,
        emailHtmlBody: sanitizedEmailHtmlBody,
    };
}

function sameStringArray(left: readonly string[], right: readonly string[]): boolean {
    return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Calcula os campos que precisam ser sincronizados em um template de sistema existente.
 * Retorna `null` quando o registro já está igual à definição padrão atual.
 */
export function getSystemTemplateSyncUpdate(
    existing: SystemTemplateSyncContent,
    definition: SystemWhatsappTemplateDefinition,
): SystemTemplateSyncContent | null {
    const next = buildSystemTemplateContent(definition);
    const unchanged =
        existing.name === next.name &&
        existing.category === next.category &&
        sameStringArray(existing.variants, next.variants) &&
        sameStringArray(existing.guardianVariants, next.guardianVariants) &&
        existing.emailSubject === next.emailSubject &&
        existing.emailHtmlBody === next.emailHtmlBody;
    return unchanged ? null : next;
}

/**
 * Seed idempotente da infraestrutura do WhatsApp: sessão padrão (pausada), templates de sistema,
 * automações padrão e limpeza dos templates/regras padrão antigos que foram substituídos.
 * Templates de sistema existentes são sincronizados com a definição atual do código já sanitizada
 * (preservando `isActive` e autoria); templates personalizados e regras existentes não são sobrescritos.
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
                ...buildSystemTemplateContent(template),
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
    let templatesUpdated = 0;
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

    // Sincroniza o conteúdo dos templates de sistema já existentes com a definição atual do código
    // (preserva isActive, autoria e não toca em templates personalizados).
    const existingSystemTemplates = await db
        .select({
            id: whatsappTemplates.id,
            slug: whatsappTemplates.slug,
            isSystem: whatsappTemplates.isSystem,
            name: whatsappTemplates.name,
            category: whatsappTemplates.category,
            variants: whatsappTemplates.variants,
            guardianVariants: whatsappTemplates.guardianVariants,
            emailSubject: whatsappTemplates.emailSubject,
            emailHtmlBody: whatsappTemplates.emailHtmlBody,
        })
        .from(whatsappTemplates)
        .where(inArray(whatsappTemplates.slug, currentSystemSlugs));

    for (const definition of SYSTEM_WHATSAPP_TEMPLATES) {
        const existing = existingSystemTemplates.find((row) => row.slug === definition.slug);
        if (!existing || !existing.isSystem) {
            continue;
        }
        const update = getSystemTemplateSyncUpdate(existing, definition);
        if (!update) {
            continue;
        }
        await db
            .update(whatsappTemplates)
            .set({ ...update, updatedAt: new Date() })
            .where(and(eq(whatsappTemplates.id, existing.id), eq(whatsappTemplates.isSystem, true)));
        templatesUpdated += 1;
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
        templatesUpdated,
        templatesRemoved,
        templatesDeactivated,
        rulesTotal: SYSTEM_WHATSAPP_AUTOMATION_RULES.length,
        rulesInserted,
        obsoleteRulesRemoved,
    };
}
