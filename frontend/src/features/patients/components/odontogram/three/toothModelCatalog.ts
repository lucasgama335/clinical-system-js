import type { OdontogramDentitionMode } from '@/features/patients/types';

export type ToothArch = 'upper' | 'lower';
export type ToothSide = 'left' | 'right';
export type ToothQuadrant = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';

export const PERMANENT_TOOTH_MODEL_KEYS = [
    'maxillary_left_central_incisor',
    'maxillary_lateral_incisor',
    'maxillary_canine',
    'maxillary_first_premolar',
    'maxillary_second_premolar',
    'maxillary_first_molar',
    'maxillary_second_molar',
    'maxillary_third_molar',
    'mandibular_left_central_incisor',
    'mandibular_left_lateral_incisor',
    'mandibular_left_canine',
    'mandibular_first_premolar',
    'mandibular_left_second_premolar',
    'mandibular_first_molar',
    'mandibular_second_molar',
    'mandibular_third_molar',
] as const;

export const DECIDUOUS_TOOTH_MODEL_KEYS = [
    'primary_upper_left_central_incisor_fdi_61',
    'primary_upper_left_lateral_incisor_fdi_62',
    'primary_upper_left_canine_fdi_63',
    'primary_upper_left_first_molar_fdi_64',
    'primary_upper_left_second_molar_fdi_65',
    'primary_lower_left_central_incisor_fdi_71',
    'primary_lower_left_lateral_incisor_fdi_72',
    'primary_lower_left_canine_fdi_73',
    'primary_lower_left_first_molar_fdi_74',
    'primary_lower_left_second_molar_fdi_75',
] as const;

export type ToothModelKey =
    (typeof PERMANENT_TOOTH_MODEL_KEYS)[number] | (typeof DECIDUOUS_TOOTH_MODEL_KEYS)[number];

export const PERMANENT_TOOTH_MODELS: Record<ToothArch, Partial<Record<number, ToothModelKey>>> = {
    upper: {
        1: 'maxillary_left_central_incisor',
        2: 'maxillary_lateral_incisor',
        3: 'maxillary_canine',
        4: 'maxillary_first_premolar',
        5: 'maxillary_second_premolar',
        6: 'maxillary_first_molar',
        7: 'maxillary_second_molar',
        8: 'maxillary_third_molar',
    },
    lower: {
        1: 'mandibular_left_central_incisor',
        2: 'mandibular_left_lateral_incisor',
        3: 'mandibular_left_canine',
        4: 'mandibular_first_premolar',
        5: 'mandibular_left_second_premolar',
        6: 'mandibular_first_molar',
        7: 'mandibular_second_molar',
        8: 'mandibular_third_molar',
    },
};

export const DECIDUOUS_TOOTH_MODELS: Record<ToothArch, Partial<Record<number, ToothModelKey>>> = {
    upper: {
        1: 'primary_upper_left_central_incisor_fdi_61',
        2: 'primary_upper_left_lateral_incisor_fdi_62',
        3: 'primary_upper_left_canine_fdi_63',
        4: 'primary_upper_left_first_molar_fdi_64',
        5: 'primary_upper_left_second_molar_fdi_65',
    },
    lower: {
        1: 'primary_lower_left_central_incisor_fdi_71',
        2: 'primary_lower_left_lateral_incisor_fdi_72',
        3: 'primary_lower_left_canine_fdi_73',
        4: 'primary_lower_left_first_molar_fdi_74',
        5: 'primary_lower_left_second_molar_fdi_75',
    },
};

export const ODONTOGRAM_3D_ATTRIBUTION = {
    author: 'University of Dundee, School of Dentistry',
    licenseLabel: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl:
        'https://sketchfab.com/DundeeDental/collections/dundee-tooth-morphology-574c456663334fe89c78503a975dc946',
    primarySourceUrl:
        'https://sketchfab.com/DundeeDental/collections/primary-dentition-bc922887f72d4f1e85cb540dfb8cf040',
    modificationsNote:
        'Modelos adaptados: geometria normalizada e escalada, texturas removidas, cores procedurais e malha sem compressão Draco.',
} as const;

export function getOdontogram3DMaxPosition(mode: OdontogramDentitionMode): number {
    return mode === 'deciduous' ? 5 : 8;
}

export function getOdontogram3DQuadrant(
    arch: ToothArch,
    side: ToothSide,
    mode: OdontogramDentitionMode,
): ToothQuadrant {
    if (mode === 'deciduous') {
        if (arch === 'upper') return side === 'left' ? '6' : '5';
        return side === 'left' ? '7' : '8';
    }
    if (arch === 'upper') return side === 'left' ? '2' : '1';
    return side === 'left' ? '3' : '4';
}

export function getOdontogram3DModelKey(
    mode: OdontogramDentitionMode,
    arch: ToothArch,
    position: number,
): ToothModelKey | null {
    const table = mode === 'deciduous' ? DECIDUOUS_TOOTH_MODELS : PERMANENT_TOOTH_MODELS;
    return table[arch][position] ?? null;
}

export function listToothModelKeysForDentition(mode: OdontogramDentitionMode): ToothModelKey[] {
    const table = mode === 'deciduous' ? DECIDUOUS_TOOTH_MODELS : PERMANENT_TOOTH_MODELS;
    const keys = new Set<ToothModelKey>();
    for (const arch of ['upper', 'lower'] as const) {
        for (const key of Object.values(table[arch])) {
            if (key) keys.add(key);
        }
    }
    return [...keys];
}
