import type {
    ApiPatientVitalSigns,
    ClinicalEvolutionVisibilityScope,
    PatientConsultationType,
} from '../types';

export const CONSULTATION_TYPE_LABELS: Record<PatientConsultationType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno Autorizado',
};

export const CONSULTATION_TYPE_OPTIONS = Object.entries(CONSULTATION_TYPE_LABELS) as [
    PatientConsultationType,
    string,
][];

export const CONSULTATION_TYPE_BADGE_CLASSES: Record<PatientConsultationType, string> = {
    consultation:
        'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-500/20 dark:text-brand-200 dark:border-brand-700/60',
    follow_up:
        'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800/70',
    evaluation:
        'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800/70',
    procedure:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70',
    exam:
        'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800/70',
    overbooking:
        'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/70',
    authorized_follow_up:
        'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70',
};

export const VISIBILITY_SCOPE_LABELS: Record<
    ClinicalEvolutionVisibilityScope,
    { label: string; description: string }
> = {
    none: {
        label: 'Acesso via autorizações de leitura',
        description:
            'Você visualiza exclusivamente evoluções clínicas liberadas por autorizações pontuais de leitura (somente leitura).',
    },
    own: {
        label: 'Apenas suas evoluções',
        description:
            'Você visualiza exclusivamente as evoluções clínicas registradas por você neste prontuário.',
    },
    department: {
        label: 'Suas evoluções e dos seus departamentos',
        description:
            'Você visualiza evoluções de sua autoria e evoluções vinculadas aos departamentos dos quais faz parte.',
    },
    all: {
        label: 'Todas as evoluções da clínica',
        description:
            'Você possui acesso de visualização às evoluções clínicas de todos os profissionais neste prontuário.',
    },
};

export interface BmiResult {
    value: number;
    formatted: string;
    classification: string;
}

function classifyBmi(bmi: number): string {
    if (bmi < 18.5) return 'Abaixo do peso';
    if (bmi < 25) return 'Peso adequado';
    if (bmi < 30) return 'Sobrepeso';
    if (bmi < 35) return 'Obesidade grau I';
    if (bmi < 40) return 'Obesidade grau II';
    return 'Obesidade grau III';
}

export function calculateBmi(
    weightKg: number | null | undefined,
    heightCm: number | null | undefined,
): BmiResult | null {
    if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) {
        return null;
    }
    const heightM = heightCm / 100;
    const raw = weightKg / (heightM * heightM);
    if (!Number.isFinite(raw) || raw <= 0) {
        return null;
    }
    const rounded = Math.round(raw * 10) / 10;
    return {
        value: rounded,
        formatted: rounded.toFixed(1).replace('.', ','),
        classification: classifyBmi(rounded),
    };
}

export interface VitalSignDisplayItem {
    key: string;
    label: string;
    value: string;
    abnormal: boolean;
}

export function formatVitalSignsSummary(
    vitalSigns: ApiPatientVitalSigns | null | undefined,
): VitalSignDisplayItem[] {
    if (!vitalSigns) return [];
    const items: VitalSignDisplayItem[] = [];
    if (vitalSigns.systolicBp !== null || vitalSigns.diastolicBp !== null) {
        const bpText = `${vitalSigns.systolicBp ?? '—'}/${vitalSigns.diastolicBp ?? '—'} mmHg`;
        const isAbnormal =
            (vitalSigns.systolicBp !== null &&
                (vitalSigns.systolicBp >= 140 || vitalSigns.systolicBp < 90)) ||
            (vitalSigns.diastolicBp !== null &&
                (vitalSigns.diastolicBp >= 90 || vitalSigns.diastolicBp < 60));
        items.push({ key: 'bp', label: 'PA', value: bpText, abnormal: isAbnormal });
    }
    if (vitalSigns.heartRate !== null) {
        items.push({
            key: 'hr',
            label: 'FC',
            value: `${vitalSigns.heartRate} bpm`,
            abnormal: vitalSigns.heartRate > 100 || vitalSigns.heartRate < 50,
        });
    }
    if (vitalSigns.respiratoryRate !== null) {
        items.push({
            key: 'rr',
            label: 'FR',
            value: `${vitalSigns.respiratoryRate} irpm`,
            abnormal: vitalSigns.respiratoryRate > 20 || vitalSigns.respiratoryRate < 12,
        });
    }
    if (vitalSigns.temperatureCelsius !== null) {
        items.push({
            key: 'temp',
            label: 'Tax',
            value: `${vitalSigns.temperatureCelsius.toFixed(1).replace('.', ',')} °C`,
            abnormal: vitalSigns.temperatureCelsius >= 37.8 || vitalSigns.temperatureCelsius < 35.5,
        });
    }
    if (vitalSigns.oxygenSaturation !== null) {
        items.push({
            key: 'spo2',
            label: 'SpO₂',
            value: `${vitalSigns.oxygenSaturation}%`,
            abnormal: vitalSigns.oxygenSaturation < 95,
        });
    }
    if (vitalSigns.capillaryGlucoseMgDl !== null) {
        items.push({
            key: 'hgt',
            label: 'HGT',
            value: `${vitalSigns.capillaryGlucoseMgDl} mg/dL`,
            abnormal:
                vitalSigns.capillaryGlucoseMgDl < 70 || vitalSigns.capillaryGlucoseMgDl >= 200,
        });
    }
    if (vitalSigns.weightKg !== null) {
        items.push({
            key: 'weight',
            label: 'Peso',
            value: `${vitalSigns.weightKg.toString().replace('.', ',')} kg`,
            abnormal: false,
        });
    }
    if (vitalSigns.heightCm !== null) {
        items.push({
            key: 'height',
            label: 'Altura',
            value: `${vitalSigns.heightCm.toString().replace('.', ',')} cm`,
            abnormal: false,
        });
    }
    const bmi = calculateBmi(vitalSigns.weightKg, vitalSigns.heightCm);
    if (bmi) {
        items.push({
            key: 'bmi',
            label: 'IMC',
            value: `${bmi.formatted} (${bmi.classification})`,
            abnormal: bmi.value < 18.5 || bmi.value >= 30,
        });
    }
    return items;
}

export function toDateTimeLocalInputValue(dateOrIso: string | Date): string {
    const parsed = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
    if (Number.isNaN(parsed.getTime())) return '';
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    const hours = String(parsed.getHours()).padStart(2, '0');
    const minutes = String(parsed.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function fromDateTimeLocalInputValue(localValue: string): string | undefined {
    const trimmed = localValue.trim();
    if (!trimmed) return undefined;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}
