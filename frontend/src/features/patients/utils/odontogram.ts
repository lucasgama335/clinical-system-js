import type {
    OdontogramDentitionMode,
    OdontogramSurfaceCondition,
    OdontogramSurfaceKey,
    OdontogramSurfaces,
    OdontogramTeethMap,
    OdontogramToothData,
    OdontogramToothStatus,
} from '../types';

export interface PatientToolNavItem {
    id: 'odontogram' | 'anthropometry';
    slug: 'odontograma' | 'antropometria';
    label: string;
    area: string;
    description: string;
}

export const PATIENT_TOOLS_LIST: readonly PatientToolNavItem[] = [
    {
        id: 'odontogram',
        slug: 'odontograma',
        label: 'Odontograma',
        area: 'Odontologia',
        description:
            'Mapa dental interativo no padrão FDI com marcação por faces e condições clínicas.',
    },
    {
        id: 'anthropometry',
        slug: 'antropometria',
        label: 'Avaliação Antropométrica',
        area: 'Nutrição · Educação Física',
        description:
            'IMC, perímetros, dobras cutâneas (Pollock 3/7), bioimpedância e evolução corporal.',
    },
] as const;

export const PERMANENT_QUADRANTS = {
    upperRight: ['18', '17', '16', '15', '14', '13', '12', '11'],
    upperLeft: ['21', '22', '23', '24', '25', '26', '27', '28'],
    lowerRight: ['48', '47', '46', '45', '44', '43', '42', '41'],
    lowerLeft: ['31', '32', '33', '34', '35', '36', '37', '38'],
} as const;

export const DECIDUOUS_QUADRANTS = {
    upperRight: ['55', '54', '53', '52', '51'],
    upperLeft: ['61', '62', '63', '64', '65'],
    lowerRight: ['85', '84', '83', '82', '81'],
    lowerLeft: ['71', '72', '73', '74', '75'],
} as const;

export function getQuadrantsForDentition(mode: OdontogramDentitionMode) {
    return mode === 'deciduous' ? DECIDUOUS_QUADRANTS : PERMANENT_QUADRANTS;
}

const PERMANENT_TOOTH_BASE_NAMES: Record<string, string> = {
    '1': 'Incisivo central',
    '2': 'Incisivo lateral',
    '3': 'Canino',
    '4': 'Primeiro pré-molar',
    '5': 'Segundo pré-molar',
    '6': 'Primeiro molar',
    '7': 'Segundo molar',
    '8': 'Terceiro molar',
};

const DECIDUOUS_TOOTH_BASE_NAMES: Record<string, string> = {
    '1': 'Incisivo central decíduo',
    '2': 'Incisivo lateral decíduo',
    '3': 'Canino decíduo',
    '4': 'Primeiro molar decíduo',
    '5': 'Segundo molar decíduo',
};

const QUADRANT_NAMES: Record<string, string> = {
    '1': 'superior direito',
    '2': 'superior esquerdo',
    '3': 'inferior esquerdo',
    '4': 'inferior direito',
    '5': 'superior direito',
    '6': 'superior esquerdo',
    '7': 'inferior esquerdo',
    '8': 'inferior direito',
};

export function getToothAnatomicalName(code: string): string {
    if (code.length !== 2) return `Dente ${code}`;
    const q = code[0];
    const pos = code[1];
    const isDeciduous = q === '5' || q === '6' || q === '7' || q === '8';
    const baseName = isDeciduous
        ? DECIDUOUS_TOOTH_BASE_NAMES[pos]
        : PERMANENT_TOOTH_BASE_NAMES[pos];
    const quadrantName = QUADRANT_NAMES[q];
    if (!baseName || !quadrantName) return `Dente ${code}`;
    return `${baseName} ${quadrantName}`;
}

export function isAnteriorTooth(code: string): boolean {
    const pos = code[1];
    return pos === '1' || pos === '2' || pos === '3';
}

export const SURFACE_LABELS: Record<OdontogramSurfaceKey, string> = {
    occlusal: 'Oclusal / Incisal',
    vestibular: 'Vestibular',
    lingual: 'Lingual / Palatina',
    mesial: 'Mesial',
    distal: 'Distal',
};

export const SURFACE_SHORT_LABELS: Record<OdontogramSurfaceKey, string> = {
    occlusal: 'O/I',
    vestibular: 'V',
    lingual: 'L/P',
    mesial: 'M',
    distal: 'D',
};

export const SURFACE_CONDITION_META: Record<
    OdontogramSurfaceCondition,
    { label: string; fillHex: string; chipClass: string; dotClass: string }
> = {
    healthy: {
        label: 'Hígido',
        fillHex: '#ffffff',
        chipClass:
            'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
        dotClass: 'bg-white border border-slate-400',
    },
    caries: {
        label: 'Cárie',
        fillHex: '#ef4444',
        chipClass:
            'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
        dotClass: 'bg-red-500',
    },
    restoration: {
        label: 'Restaurado',
        fillHex: '#3b82f6',
        chipClass:
            'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200',
        dotClass: 'bg-blue-500',
    },
    restoration_needed: {
        label: 'Restauração indicada',
        fillHex: '#f59e0b',
        chipClass:
            'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
        dotClass: 'bg-amber-500',
    },
    sealant: {
        label: 'Selante',
        fillHex: '#10b981',
        chipClass:
            'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
        dotClass: 'bg-emerald-500',
    },
    fracture: {
        label: 'Fratura',
        fillHex: '#f97316',
        chipClass:
            'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200',
        dotClass: 'bg-orange-500',
    },
};

export const TOOTH_STATUS_META: Record<
    OdontogramToothStatus,
    { label: string; shortLabel: string; badgeClass: string; colorHex: string }
> = {
    present: {
        label: 'Presente',
        shortLabel: 'Presente',
        badgeClass:
            'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
        colorHex: '#64748b',
    },
    missing: {
        label: 'Ausente',
        shortLabel: 'Ausente',
        badgeClass:
            'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
        colorHex: '#64748b',
    },
    extraction_indicated: {
        label: 'Extração indicada',
        shortLabel: 'Exodontia',
        badgeClass:
            'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
        colorHex: '#dc2626',
    },
    endodontics: {
        label: 'Tratamento endodôntico',
        shortLabel: 'Endodontia',
        badgeClass:
            'border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200',
        colorHex: '#9333ea',
    },
    crown: {
        label: 'Coroa protética',
        shortLabel: 'Coroa',
        badgeClass:
            'border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200',
        colorHex: '#4f46e5',
    },
    implant: {
        label: 'Implante dentário',
        shortLabel: 'Implante',
        badgeClass:
            'border-cyan-300 bg-cyan-50 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200',
        colorHex: '#0891b2',
    },
    unerupted: {
        label: 'Não erupcionado / Incluso',
        shortLabel: 'Incluso',
        badgeClass:
            'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200',
        colorHex: '#0d9488',
    },
};

export function createDefaultSurfaces(): OdontogramSurfaces {
    return {
        occlusal: 'healthy',
        vestibular: 'healthy',
        lingual: 'healthy',
        mesial: 'healthy',
        distal: 'healthy',
    };
}

export function createDefaultToothData(): OdontogramToothData {
    return {
        status: 'present',
        surfaces: createDefaultSurfaces(),
        notes: null,
    };
}

export function getToothData(teeth: OdontogramTeethMap, code: string): OdontogramToothData {
    return teeth[code] ?? createDefaultToothData();
}

export function isToothClean(tooth: OdontogramToothData): boolean {
    if (tooth.status !== 'present') return false;
    if (tooth.notes !== null && tooth.notes.trim() !== '') return false;
    const s = tooth.surfaces;
    return (
        s.occlusal === 'healthy' &&
        s.vestibular === 'healthy' &&
        s.lingual === 'healthy' &&
        s.mesial === 'healthy' &&
        s.distal === 'healthy'
    );
}

export function normalizeTeethMap(teeth: OdontogramTeethMap): OdontogramTeethMap {
    const result: OdontogramTeethMap = {};
    for (const code of Object.keys(teeth).sort()) {
        const item = teeth[code];
        if (!item || isToothClean(item)) continue;
        result[code] = {
            status: item.status,
            surfaces: { ...item.surfaces },
            notes: item.notes?.trim() || null,
        };
    }
    return result;
}

export interface OdontogramSummaryItem {
    code: string;
    name: string;
    status: OdontogramToothStatus;
    changedSurfaces: { surface: OdontogramSurfaceKey; condition: OdontogramSurfaceCondition }[];
    notes: string | null;
}

export function summarizeOdontogram(teeth: OdontogramTeethMap): OdontogramSummaryItem[] {
    const normalized = normalizeTeethMap(teeth);
    const items: OdontogramSummaryItem[] = [];
    for (const code of Object.keys(normalized).sort()) {
        const entry = normalized[code];
        const changedSurfaces = (Object.keys(entry.surfaces) as OdontogramSurfaceKey[])
            .filter((key) => entry.surfaces[key] !== 'healthy')
            .map((key) => ({ surface: key, condition: entry.surfaces[key] }));

        items.push({
            code,
            name: getToothAnatomicalName(code),
            status: entry.status,
            changedSurfaces,
            notes: entry.notes,
        });
    }
    return items;
}
