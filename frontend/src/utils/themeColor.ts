export const DEFAULT_PRIMARY_COLOR = '#18284c';

export interface PrimaryColorPreset {
    id: string;
    name: string;
    hex: string;
}

export const PRIMARY_COLOR_PRESETS: PrimaryColorPreset[] = [
    { id: 'vertice', name: 'Azul Vértice', hex: DEFAULT_PRIMARY_COLOR },
    { id: 'indigo', name: 'Índigo', hex: '#3730a3' },
    { id: 'sapphire', name: 'Safira', hex: '#1d4ed8' },
    { id: 'teal', name: 'Petróleo', hex: '#0f766e' },
    { id: 'emerald', name: 'Esmeralda', hex: '#047857' },
    { id: 'crimson', name: 'Bordô', hex: '#9f1239' },
    { id: 'amber', name: 'Âmbar', hex: '#b45309' },
    { id: 'slate', name: 'Grafite', hex: '#334155' },
];

export interface BrandPalette {
    50: string;
    100: string;
    200: string;
    300: string;
    400: string;
    500: string;
    600: string;
    700: string;
    800: string;
    900: string;
    950: string;
    fg: string;
}

const DEFAULT_BRAND_PALETTE: BrandPalette = {
    50: '#eef2f9',
    100: '#dce4f3',
    200: '#bac9e6',
    300: '#93add9',
    400: '#7798d4',
    500: '#355696',
    600: '#264075',
    700: '#18284c',
    800: '#121f3d',
    900: '#0c152b',
    950: '#080f1f',
    fg: '#ffffff',
};

export function normalizeHex(input: string): string | null {
    const trimmed = input.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
        const expanded = trimmed
            .split('')
            .map((c) => c + c)
            .join('')
            .toLowerCase();
        return `#${expanded}`;
    }
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
        return `#${trimmed.toLowerCase()}`;
    }
    return null;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
    const clean = hex.replace('#', '');
    return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16),
    };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;

    if (max === min) {
        return { h: 0, s: 0, l: l * 100 };
    }

    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h: number;

    switch (max) {
        case rn:
            h = (gn - bn) / d + (gn < bn ? 6 : 0);
            break;
        case gn:
            h = (bn - rn) / d + 2;
            break;
        default:
            h = (rn - gn) / d + 4;
            break;
    }

    return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
    const sn = Math.max(0, Math.min(100, s)) / 100;
    const ln = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = ln - c / 2;

    let r = 0;
    let g = 0;
    let b = 0;

    if (h >= 0 && h < 60) {
        r = c;
        g = x;
    } else if (h >= 60 && h < 120) {
        r = x;
        g = c;
    } else if (h >= 120 && h < 180) {
        g = c;
        b = x;
    } else if (h >= 180 && h < 240) {
        g = x;
        b = c;
    } else if (h >= 240 && h < 300) {
        r = x;
        b = c;
    } else {
        r = c;
        b = x;
    }

    const toHex = (v: number) =>
        Math.round((v + m) * 255)
            .toString(16)
            .padStart(2, '0');

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function relativeLuminance(hex: string): number {
    const { r, g, b } = hexToRgb(hex);
    const linear = [r, g, b].map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function getAccessibleForeground(hex: string): '#ffffff' | '#0f172a' {
    const lum = relativeLuminance(hex);
    const contrastWithWhite = 1.05 / (lum + 0.05);
    const darkLum = relativeLuminance('#0f172a');
    const contrastWithDark = (lum + 0.05) / (darkLum + 0.05);
    return contrastWithWhite >= contrastWithDark ? '#ffffff' : '#0f172a';
}

export function buildBrandPalette(inputHex: string): BrandPalette {
    const hex = normalizeHex(inputHex) || DEFAULT_PRIMARY_COLOR;
    if (hex === DEFAULT_PRIMARY_COLOR) {
        return { ...DEFAULT_BRAND_PALETTE };
    }

    const { r, g, b } = hexToRgb(hex);
    const { h, s, l } = rgbToHsl(r, g, b);

    const clampSat = (min: number, max: number) => Math.max(min, Math.min(max, s));
    const softSat = s < 12 ? s : clampSat(22, 65);
    const darkTextSat = s < 12 ? s : clampSat(42, 80);

    return {
        50: hslToHex(h, Math.min(softSat, 55), 96),
        100: hslToHex(h, Math.min(softSat, 60), 91),
        200: hslToHex(h, Math.min(softSat, 62), 82),
        300: hslToHex(h, darkTextSat, 74),
        400: hslToHex(h, darkTextSat, 65),
        500: hslToHex(h, s < 12 ? s : clampSat(42, 76), 46),
        600: hslToHex(h, s < 12 ? s : clampSat(45, 76), 36),
        700: hex,
        800: hslToHex(h, s, Math.max(8, l - 7)),
        900: hslToHex(h, s, Math.max(5, l - 13)),
        950: hslToHex(h, s, Math.max(3, l - 18)),
        fg: getAccessibleForeground(hex),
    };
}

export function applyPrimaryColorToDocument(hex: string): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const palette = buildBrandPalette(hex);

    (Object.keys(palette) as (keyof BrandPalette)[]).forEach((key) => {
        root.style.setProperty(`--color-brand-${key}`, palette[key]);
    });
}
