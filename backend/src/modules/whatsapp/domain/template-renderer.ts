export const WHATSAPP_TEMPLATE_VARIABLES = [
    'primeiro_nome',
    'data',
    'hora',
    'dia_semana',
    'profissional',
    'departamento',
    'clinica_nome',
    'clinica_telefone',
    'link_confirmacao',
    'link_avaliacao',
] as const;

export type WhatsappTemplateVariable = (typeof WHATSAPP_TEMPLATE_VARIABLES)[number];
export type WhatsappTemplateVariables = Partial<Record<WhatsappTemplateVariable, string>>;

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractTemplateVariables(template: string): string[] {
    const found = new Set<string>();
    for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
        found.add(match[1]);
    }
    return [...found];
}

/** Substitui somente variáveis conhecidas; placeholders desconhecidos são removidos para não vazar `{{...}}` ao paciente. */
export function renderTemplate(template: string, variables: WhatsappTemplateVariables): string {
    return template.replace(PLACEHOLDER_REGEX, (_match, name: string) => {
        if (!(WHATSAPP_TEMPLATE_VARIABLES as readonly string[]).includes(name)) {
            return '';
        }
        const value = variables[name as WhatsappTemplateVariable];
        return typeof value === 'string' ? value : '';
    });
}

export function pickVariantIndex(variantCount: number, rng: () => number = Math.random): number {
    if (variantCount <= 0) {
        return 0;
    }
    return Math.min(variantCount - 1, Math.floor(rng() * variantCount));
}

export interface ComposeMessageInput {
    body: string;
    footerText?: string | null;
}

/** Acrescenta o rodapé padrão (transparência + instrução de opt-out) quando configurado. */
export function composeMessage({ body, footerText }: ComposeMessageInput): string {
    const trimmedBody = body.trim();
    const trimmedFooter = footerText?.trim();
    if (!trimmedFooter) {
        return trimmedBody;
    }
    return `${trimmedBody}\n\n_${trimmedFooter}_`;
}
