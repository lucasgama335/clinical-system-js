import type { SeasonalOverrideMode, SeasonalThemeId } from '../types';

export interface SeasonalThemeMeta {
    id: SeasonalThemeId;
    label: string;
    periodLabel: string;
    greeting: string;
    description: string;
    swatchHex: string;
    accentHex: string;
}

export interface SeasonalParticleConfig {
    id: number;
    leftPercent: number;
    sizePx: number;
    durationSec: number;
    delaySec: number;
    driftPx: number;
    opacity: number;
    color: string;
    shapeIndex: number;
}

export interface GarlandBulbConfig {
    id: number;
    x: number;
    y: number;
    color: string;
    glow: string;
    delaySec: number;
    durationSec: number;
}

export interface BuntingFlagConfig {
    id: number;
    x: number;
    y: number;
    color: string;
    rotationDeg: number;
    delaySec: number;
}

export const SEASONAL_THEME_ORDER: SeasonalThemeId[] = [
    'new-year',
    'carnival',
    'easter',
    'sao-joao',
    'halloween',
    'christmas',
];

export const SEASONAL_THEMES: Record<SeasonalThemeId, SeasonalThemeMeta> = {
    'new-year': {
        id: 'new-year',
        label: 'Ano Novo',
        periodLabel: '31 dez – 7 jan',
        greeting: 'Feliz Ano Novo',
        description:
            'Fogos de artifício dourados nos cantos e borbulhas de champanhe subindo nas laterais.',
        swatchHex: '#d97706',
        accentHex: '#f59e0b',
    },
    carnival: {
        id: 'carnival',
        label: 'Carnaval',
        periodLabel: 'Fev / mar (móvel)',
        greeting: 'Bom Carnaval',
        description:
            'Serpentinas espiraladas nos cantos superiores e chuva diagonal de confetes coloridos.',
        swatchHex: '#9333ea',
        accentHex: '#ec4899',
    },
    easter: {
        id: 'easter',
        label: 'Páscoa',
        periodLabel: 'Semana Santa (móvel)',
        greeting: 'Feliz Páscoa',
        description:
            'Jardim de primavera com coelhinho e ovos na base direita e pétalas flutuando ao vento.',
        swatchHex: '#ec4899',
        accentHex: '#a78bfa',
    },
    'sao-joao': {
        id: 'sao-joao',
        label: 'São João',
        periodLabel: '1 – 30 jun',
        greeting: 'Viva São João',
        description:
            'Bandeirinhas em duplo arco, fogueira com brasas subindo no canto e balões juninos.',
        swatchHex: '#ea580c',
        accentHex: '#eab308',
    },
    halloween: {
        id: 'halloween',
        label: 'Halloween',
        periodLabel: '24 out – 1 nov',
        greeting: 'Feliz Halloween',
        description:
            'Lua cheia com teia e aranha no canto, morcegos em voo horizontal e névoa noturna.',
        swatchHex: '#7c3aed',
        accentHex: '#ea580c',
    },
    christmas: {
        id: 'christmas',
        label: 'Natal',
        periodLabel: '1 – 30 dez',
        greeting: 'Boas festas',
        description:
            'Ramos de pinheiro com azevinho, pisca-pisca quente no topo e neve cristalina.',
        swatchHex: '#dc2626',
        accentHex: '#15803d',
    },
};

/**
 * Exact Gregorian Easter Sunday date using the Anonymous Meeus/Jones/Butcher algorithm.
 */
export function getEasterSunday(year: number): Date {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
}

function toDayStamp(date: Date): number {
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function isDateWithinRange(target: Date, start: Date, end: Date): boolean {
    const stamp = toDayStamp(target);
    return stamp >= toDayStamp(start) && stamp <= toDayStamp(end);
}

/**
 * Detects which seasonal celebration is naturally active for a given calendar date.
 */
export function getActiveSeasonalThemeForDate(date: Date = new Date()): SeasonalThemeId | null {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-indexed: 0 = Jan, 11 = Dec
    const day = date.getDate();

    // Ano Novo: Dec 31 – Jan 7
    if ((month === 11 && day === 31) || (month === 0 && day >= 1 && day <= 7)) {
        return 'new-year';
    }

    // Natal: Dec 1 – Dec 30
    if (month === 11 && day >= 1 && day <= 30) {
        return 'christmas';
    }

    // São João (Festas Juninas): entire month of June
    if (month === 5) {
        return 'sao-joao';
    }

    // Halloween: Oct 24 – Nov 1
    if ((month === 9 && day >= 24) || (month === 10 && day === 1)) {
        return 'halloween';
    }

    // Moveable feasts anchored to Gregorian Easter Sunday
    const easter = getEasterSunday(year);

    // Carnaval: Friday before Carnival (Easter - 51) through Ash Wednesday (Easter - 46)
    const carnivalStart = addDays(easter, -51);
    const carnivalEnd = addDays(easter, -46);
    if (isDateWithinRange(date, carnivalStart, carnivalEnd)) {
        return 'carnival';
    }

    // Páscoa: Palm Sunday (Easter - 7) through Easter Monday (Easter + 1)
    const easterStart = addDays(easter, -7);
    const easterEnd = addDays(easter, 1);
    if (isDateWithinRange(date, easterStart, easterEnd)) {
        return 'easter';
    }

    return null;
}

export function isDecember(date: Date = new Date()): boolean {
    return date.getMonth() === 11;
}

/**
 * Resolves the active seasonal theme considering user toggle + manual test override.
 */
export function resolveActiveSeasonalTheme(
    enabled: boolean,
    override: SeasonalOverrideMode = 'auto',
    date: Date = new Date(),
): SeasonalThemeId | null {
    if (!enabled) return null;
    if (override !== 'auto') return override;
    return getActiveSeasonalThemeForDate(date);
}

export function getSeasonalStatusMessage(
    enabled: boolean,
    override: SeasonalOverrideMode = 'auto',
    date: Date = new Date(),
): string {
    if (!enabled) {
        return 'Efeitos sazonais desativados nas suas preferências.';
    }

    if (override !== 'auto') {
        const theme = SEASONAL_THEMES[override];
        return `Modo de teste ativo: visualizando ${theme.label} (${theme.periodLabel}).`;
    }

    const natural = getActiveSeasonalThemeForDate(date);
    if (natural) {
        const theme = SEASONAL_THEMES[natural];
        return `Ativo automaticamente pelo calendário: ${theme.label} (${theme.periodLabel}).`;
    }

    return 'Modo automático ativo: nenhum período festivo hoje. Escolha um tema abaixo para testar.';
}

const THEME_PARTICLE_PALETTES: Record<SeasonalThemeId, string[]> = {
    christmas: ['#38bdf8', '#93c5fd', '#bae6fd'],
    'new-year': ['#f59e0b', '#fbbf24', '#fde047', '#38bdf8'],
    carnival: ['#16a34a', '#eab308', '#0284c7', '#e11d48', '#9333ea'],
    easter: ['#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#60a5fa'],
    'sao-joao': ['#f97316', '#f59e0b', '#ef4444', '#facc15'],
    halloween: ['#ea580c', '#9333ea', '#f59e0b', '#64748b'],
};

/**
 * Deterministic ambient particles per seasonal theme using golden-ratio spacing.
 */
export function getSeasonalParticles(theme: SeasonalThemeId, count = 24): SeasonalParticleConfig[] {
    const safeCount = Math.max(0, Math.min(50, Math.floor(count)));
    const palette = THEME_PARTICLE_PALETTES[theme];
    const items: SeasonalParticleConfig[] = [];

    for (let i = 0; i < safeCount; i++) {
        const t = (i * 0.61803398875) % 1;
        const leftPercent = Number((2 + ((i + 0.5) / safeCount) * 96).toFixed(2));
        const shapeIndex = i % 3;
        const sizePx =
            shapeIndex === 0
                ? 11 + (i % 4) * 3
                : shapeIndex === 1
                  ? 7 + (i % 3) * 2
                  : 4.5 + (i % 4) * 1.5;
        const durationSec = Number((10 + (i % 7) * 2 + t * 2.2).toFixed(2));
        const delaySec = Number((-((i * 1.73) % durationSec)).toFixed(2));
        const driftPx = (i % 2 === 0 ? 1 : -1) * (14 + (i % 5) * 7);
        const opacity = Number((0.46 + (i % 4) * 0.1).toFixed(2));
        const color = palette[i % palette.length];

        items.push({
            id: i,
            leftPercent,
            sizePx,
            durationSec,
            delaySec,
            driftPx,
            opacity,
            color,
            shapeIndex,
        });
    }

    return items;
}

const GARLAND_PALETTES: Record<
    'christmas' | 'new-year' | 'halloween',
    { color: string; glow: string }[]
> = {
    christmas: [
        { color: '#dc2626', glow: 'rgba(220, 38, 38, 0.45)' },
        { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)' },
        { color: '#15803d', glow: 'rgba(21, 128, 61, 0.45)' },
        { color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)' },
    ],
    'new-year': [
        { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
        { color: '#fde047', glow: 'rgba(253, 224, 71, 0.45)' },
        { color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)' },
        { color: '#fbbf24', glow: 'rgba(251, 191, 36, 0.5)' },
    ],
    halloween: [
        { color: '#ea580c', glow: 'rgba(234, 88, 12, 0.5)' },
        { color: '#9333ea', glow: 'rgba(147, 51, 234, 0.48)' },
        { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)' },
        { color: '#a855f7', glow: 'rgba(168, 85, 247, 0.45)' },
    ],
};

export function getGarlandBulbs(
    variant: 'christmas' | 'new-year' | 'halloween' = 'christmas',
    count = 22,
): GarlandBulbConfig[] {
    const safeCount = Math.max(2, Math.min(40, Math.floor(count)));
    const palette = GARLAND_PALETTES[variant];
    const items: GarlandBulbConfig[] = [];

    for (let i = 0; i < safeCount; i++) {
        const x = Number((28 + i * (1384 / (safeCount - 1))).toFixed(1));
        const archPhase = (i % 5) / 4;
        const sag = Math.sin(archPhase * Math.PI) * 9;
        const y = Number((7 + sag).toFixed(1));
        const swatch = palette[i % palette.length];

        items.push({
            id: i,
            x,
            y,
            color: swatch.color,
            glow: swatch.glow,
            delaySec: Number(((i % 6) * 0.45).toFixed(2)),
            durationSec: Number((2.6 + (i % 4) * 0.55).toFixed(2)),
        });
    }

    return items;
}

const BUNTING_PALETTES: Record<'sao-joao' | 'carnival' | 'easter', string[]> = {
    'sao-joao': ['#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#ea580c', '#9333ea'],
    carnival: ['#16a34a', '#eab308', '#0284c7', '#e11d48', '#9333ea', '#f97316'],
    easter: ['#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#60a5fa', '#fb7185'],
};

export function getBuntingFlags(
    variant: 'sao-joao' | 'carnival' | 'easter',
    count = 26,
): BuntingFlagConfig[] {
    const safeCount = Math.max(4, Math.min(40, Math.floor(count)));
    const palette = BUNTING_PALETTES[variant];
    const items: BuntingFlagConfig[] = [];

    for (let i = 0; i < safeCount; i++) {
        const x = Number((24 + i * (1392 / (safeCount - 1))).toFixed(1));
        const archPhase = (i % 6) / 5;
        const sag = Math.sin(archPhase * Math.PI) * 10;
        const y = Number((4 + sag).toFixed(1));
        const rotationDeg = Number((Math.cos(archPhase * Math.PI) * 7).toFixed(1));

        items.push({
            id: i,
            x,
            y,
            color: palette[i % palette.length],
            rotationDeg,
            delaySec: Number(((i % 5) * 0.35).toFixed(2)),
        });
    }

    return items;
}
