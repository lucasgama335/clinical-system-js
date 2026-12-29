import { extractTemplateVariables, WHATSAPP_TEMPLATE_VARIABLES } from './template-renderer';

export interface TemplateValidationInput {
    variants: readonly string[];
    guardianVariants?: readonly string[];
    emailSubject?: string | null;
    emailHtmlBody?: string | null;
}

export interface TemplateValidationResult {
    errors: string[];
    warnings: string[];
}

const MAX_VARIANT_LENGTH = 700;
const MIN_VARIANTS_TO_SAVE = 2;
const RECOMMENDED_VARIANTS = 3;
const RECOMMENDED_EMOJIS_MAX = 3;
const UPPERCASE_RATIO_WARNING = 0.3;

const SHORTENER_REGEX = /(bit\.ly|tinyurl\.com|cutt\.ly|t\.co|goo\.gl|is\.gd|encurtador\.com|shorturl\.at|rb\.gy)/i;
const URL_REGEX = /https?:\/\/[^\s]+/gi;
const EMOJI_REGEX = /\p{Extended_Pictographic}/gu;

const SENSITIVE_CLINICAL_TERMS = [
    'cid',
    'diagnóstico',
    'diagnostico',
    'resultado de exame',
    'resultado do exame',
    'exame de sangue',
    'medicação',
    'medicacao',
    'receita',
    'laudo',
    'positivo',
    'negativo',
    'hiv',
    'câncer',
    'cancer',
    'psiquiátrico',
    'psiquiatrico',
];

const KNOWN_VARIABLES = new Set<string>(WHATSAPP_TEMPLATE_VARIABLES);

function stripPlaceholders(text: string): string {
    return text.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, '');
}

function validateSingleText(text: string, label: string, errors: string[], warnings: string[], allowEmailHtml = false): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
        errors.push(`${label}: não pode estar vazia.`);
        return;
    }
    if (!allowEmailHtml && trimmed.length > MAX_VARIANT_LENGTH) {
        errors.push(`${label}: excede ${MAX_VARIANT_LENGTH} caracteres.`);
    }

    const variables = extractTemplateVariables(text);
    for (const variable of variables) {
        if (!KNOWN_VARIABLES.has(variable)) {
            errors.push(`${label}: variável desconhecida "{{${variable}}}".`);
        }
    }
    if (!allowEmailHtml && variables.length === 0) {
        errors.push(`${label}: é obrigatório usar ao menos uma variável (ex.: {{primeiro_nome}}).`);
    }

    const plain = stripPlaceholders(text);
    if (SHORTENER_REGEX.test(plain)) {
        errors.push(`${label}: links encurtados não são permitidos.`);
    }

    if (!allowEmailHtml) {
        const urls = plain.match(URL_REGEX) ?? [];
        if (urls.length > 0) {
            warnings.push(`${label}: contém link — use somente domínio oficial da clínica, nunca encurtadores.`);
        }

        const letters = plain.replace(/[^A-Za-zÀ-ÿ]/g, '');
        if (letters.length >= 20) {
            const uppercase = letters.replace(/[^A-ZÀ-Ý]/g, '').length;
            if (uppercase / letters.length > UPPERCASE_RATIO_WARNING) {
                warnings.push(`${label}: mais de 30% das letras estão em maiúsculas (evite linguagem de spam).`);
            }
        }

        const emojiCount = (plain.match(EMOJI_REGEX) ?? []).length;
        if (emojiCount > RECOMMENDED_EMOJIS_MAX) {
            warnings.push(`${label}: contém mais de ${RECOMMENDED_EMOJIS_MAX} emojis (recomendado no máximo ${RECOMMENDED_EMOJIS_MAX}).`);
        }

        const lower = plain.toLowerCase();
        const foundSensitive = SENSITIVE_CLINICAL_TERMS.filter((term) => lower.includes(term));
        if (foundSensitive.length > 0) {
            warnings.push(`${label}: contém termo potencialmente clínico/sensível (${foundSensitive.join(', ')}). Evite dados de saúde em mensagens externas.`);
        }
    }
}

export function validateTemplate(input: TemplateValidationInput): TemplateValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    const variants = input.variants ?? [];
    const guardianVariants = input.guardianVariants ?? [];

    if (variants.length < MIN_VARIANTS_TO_SAVE) {
        errors.push(`Informe ao menos ${MIN_VARIANTS_TO_SAVE} variantes de mensagem.`);
    } else if (variants.length < RECOMMENDED_VARIANTS) {
        warnings.push(`Recomendado usar de ${RECOMMENDED_VARIANTS} a 5 variantes para variar a redação.`);
    }
    if (variants.length > 5) {
        warnings.push('Mais de 5 variantes dificultam a revisão; recomenda-se de 3 a 5.');
    }

    variants.forEach((variant, index) => validateSingleText(variant, `Variante ${index + 1}`, errors, warnings));
    guardianVariants.forEach((variant, index) => validateSingleText(variant, `Variante de responsável ${index + 1}`, errors, warnings));

    const emailSubject = input.emailSubject?.trim() ?? '';
    const emailHtmlBody = input.emailHtmlBody?.trim() ?? '';
    if (emailSubject.length > 0 !== emailHtmlBody.length > 0) {
        errors.push('Fallback por e-mail: informe assunto e corpo HTML juntos, ou deixe ambos vazios.');
    }
    if (emailSubject.length > 0 && emailHtmlBody.length > 0) {
        if (emailSubject.length > 200) {
            errors.push('Fallback por e-mail: o assunto deve ter no máximo 200 caracteres.');
        }
        validateSingleText(emailSubject, 'Assunto do e-mail', errors, warnings, true);
        validateSingleText(emailHtmlBody, 'Corpo do e-mail', errors, warnings, true);
        if (!/<[a-z][\s\S]*>/i.test(emailHtmlBody)) {
            warnings.push('Corpo do e-mail sem tags HTML — será enviado como texto simples.');
        }
        if (/<(script|iframe|object|embed)\b|\son[a-z]+\s*=|javascript:/i.test(emailHtmlBody)) {
            warnings.push('Corpo do e-mail: tags/atributos potencialmente perigosos serão removidos automaticamente ao salvar.');
        }
    }

    return { errors, warnings };
}
