import type { DentalFollowupStage } from '@/database/schema';

export const DENTAL_FOLLOWUP_STAGES: readonly DentalFollowupStage[] = ['pre_lab', 'sent', 'lab', 'scheduled', 'done'];

export const DENTAL_FOLLOWUP_STAGE_LABELS: Record<DentalFollowupStage, string> = {
    pre_lab: 'Pré-laboratório',
    sent: 'Envio',
    lab: 'Laboratório',
    scheduled: 'Agenda',
    done: 'Realizado',
};

export const DENTAL_FOLLOWUP_SUGGESTED_REGIONS = [
    'Arcada superior',
    'Arcada inferior',
    'Hemiarcada direita',
    'Hemiarcada esquerda',
    'Região anterior',
    'Região posterior',
    'Boca toda',
] as const;

export const DENTAL_FOLLOWUP_SERVICE_TYPE = 'odontologia';

export const MAX_TOOTH_CODES = 52;
export const MAX_REGIONS = 20;
export const MAX_REGION_LENGTH = 120;

const PERMANENT_QUADRANTS = ['1', '2', '3', '4'];
const DECIDUOUS_QUADRANTS = ['5', '6', '7', '8'];
const PERMANENT_POSITIONS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const DECIDUOUS_POSITIONS = ['1', '2', '3', '4', '5'];

const VALID_FDI_CODES = new Set<string>([
    ...PERMANENT_QUADRANTS.flatMap((quadrant) => PERMANENT_POSITIONS.map((position) => `${quadrant}${position}`)),
    ...DECIDUOUS_QUADRANTS.flatMap((quadrant) => DECIDUOUS_POSITIONS.map((position) => `${quadrant}${position}`)),
]);

export function isValidFdiToothCode(code: string): boolean {
    return VALID_FDI_CODES.has(code);
}

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Normaliza cores hexadecimais para `#RRGGBB` maiúsculo. Retorna null para vazio e undefined para inválido. */
export function normalizeHexColor(value: string | null | undefined): string | null | undefined {
    if (value === null || value === undefined) {
        return null;
    }
    const trimmed = value.trim();
    if (trimmed === '') {
        return null;
    }
    if (!HEX_COLOR_REGEX.test(trimmed)) {
        return undefined;
    }
    const raw = trimmed.slice(1).toUpperCase();
    const expanded =
        raw.length === 3
            ? raw
                  .split('')
                  .map((char) => `${char}${char}`)
                  .join('')
            : raw;
    return `#${expanded}`;
}

/** Retorna os dígitos brasileiros (DDD + número, 10 ou 11 dígitos) ou null quando inválido. */
export function normalizeBrazilianPhoneDigits(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    let digits = value.replace(/\D/g, '');
    if (digits.length >= 12 && digits.startsWith('55')) {
        digits = digits.slice(2);
    }
    if (digits.length < 10 || digits.length > 11) {
        return null;
    }
    return digits;
}

/** Normaliza lista de regiões: trim, remove vazias e duplicadas (case-insensitive), preservando a ordem. */
export function normalizeRegions(regions: readonly string[] | undefined): string[] {
    if (!regions) {
        return [];
    }
    const seen = new Set<string>();
    const result: string[] = [];
    for (const region of regions) {
        const trimmed = region.trim();
        if (!trimmed) {
            continue;
        }
        const key = trimmed.toLowerCase();
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        result.push(trimmed);
    }
    return result;
}

/** Normaliza códigos FDI: remove duplicados preservando a ordem. */
export function normalizeToothCodes(codes: readonly string[] | undefined): string[] {
    if (!codes) {
        return [];
    }
    return [...new Set(codes.map((code) => code.trim()).filter((code) => code.length > 0))];
}
