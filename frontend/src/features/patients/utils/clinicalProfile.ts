import type {
    ApiClinicalAllergyItem,
    ApiPatientAlcoholUse,
    ApiPatientBloodType,
    ApiPatientPhysicalActivity,
    ApiPatientSmokingStatus,
    ClinicalAllergyCategory,
    ClinicalAllergySeverity,
    ClinicalConditionStatus,
} from '../types';

export const BLOOD_TYPE_LABELS: Record<ApiPatientBloodType, string> = {
    'A+': 'A+',
    'A-': 'A-',
    'B+': 'B+',
    'B-': 'B-',
    'AB+': 'AB+',
    'AB-': 'AB-',
    'O+': 'O+',
    'O-': 'O-',
    unknown: 'Não sabe informar',
};

export const BLOOD_TYPE_OPTIONS = Object.entries(BLOOD_TYPE_LABELS) as [
    ApiPatientBloodType,
    string,
][];

export const ALLERGY_CATEGORY_LABELS: Record<ClinicalAllergyCategory, string> = {
    medication: 'Medicamento',
    food: 'Alimento',
    environmental: 'Ambiental',
    latex: 'Látex',
    contrast: 'Contraste',
    other: 'Outro',
};

export const ALLERGY_CATEGORY_OPTIONS = Object.entries(ALLERGY_CATEGORY_LABELS) as [
    ClinicalAllergyCategory,
    string,
][];

export const ALLERGY_SEVERITY_LABELS: Record<ClinicalAllergySeverity, string> = {
    mild: 'Leve',
    moderate: 'Moderada',
    severe: 'Grave',
};

export const ALLERGY_SEVERITY_OPTIONS = Object.entries(ALLERGY_SEVERITY_LABELS) as [
    ClinicalAllergySeverity,
    string,
][];

export const ALLERGY_SEVERITY_BADGE_CLASSES: Record<ClinicalAllergySeverity, string> = {
    mild: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70',
    moderate:
        'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-800/70',
    severe: 'bg-red-50 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800/80',
};

export const CONDITION_STATUS_LABELS: Record<ClinicalConditionStatus, string> = {
    active: 'Em acompanhamento',
    controlled: 'Controlada',
    remission: 'Em remissão',
};

export const CONDITION_STATUS_OPTIONS = Object.entries(CONDITION_STATUS_LABELS) as [
    ClinicalConditionStatus,
    string,
][];

export const CONDITION_STATUS_BADGE_CLASSES: Record<ClinicalConditionStatus, string> = {
    active: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    controlled: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
    remission: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const SMOKING_STATUS_LABELS: Record<ApiPatientSmokingStatus, string> = {
    never: 'Nunca fumou',
    former: 'Ex-tabagista',
    current: 'Tabagista ativo',
    not_informed: 'Não informado',
};

export const SMOKING_STATUS_OPTIONS = Object.entries(SMOKING_STATUS_LABELS) as [
    ApiPatientSmokingStatus,
    string,
][];

export const ALCOHOL_USE_LABELS: Record<ApiPatientAlcoholUse, string> = {
    none: 'Não consome',
    occasional: 'Uso ocasional / social',
    regular: 'Uso regular',
    heavy: 'Uso frequente / excessivo',
    not_informed: 'Não informado',
};

export const ALCOHOL_USE_OPTIONS = Object.entries(ALCOHOL_USE_LABELS) as [
    ApiPatientAlcoholUse,
    string,
][];

export const PHYSICAL_ACTIVITY_LABELS: Record<ApiPatientPhysicalActivity, string> = {
    sedentary: 'Sedentário',
    light: 'Atividade leve',
    moderate: 'Atividade moderada',
    active: 'Ativo / regular',
    not_informed: 'Não informado',
};

export const PHYSICAL_ACTIVITY_OPTIONS = Object.entries(PHYSICAL_ACTIVITY_LABELS) as [
    ApiPatientPhysicalActivity,
    string,
][];

const SEVERITY_PRIORITY: Record<ClinicalAllergySeverity, number> = {
    severe: 0,
    moderate: 1,
    mild: 2,
};

/**
 * Ordena alergias priorizando reações graves no topo para leitura rápida no cabeçalho clínico.
 */
export function sortAllergiesBySeverity(
    allergies: readonly ApiClinicalAllergyItem[],
): ApiClinicalAllergyItem[] {
    return [...allergies].sort(
        (a, b) => SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity],
    );
}
