import type {
    AnthropometryCircumferences,
    AnthropometryMeasurements,
    AnthropometrySkinfoldProtocol,
    AnthropometrySkinfolds,
    ApiPatient,
    BiologicalSex,
} from '../types';
import { calculateAge } from './clinical';

export const SKINFOLD_PROTOCOL_LABELS: Record<AnthropometrySkinfoldProtocol, string> = {
    none: 'Sem protocolo de dobras',
    pollock_3: 'Jackson & Pollock — 3 dobras',
    pollock_7: 'Jackson & Pollock — 7 dobras',
};

export type SkinfoldNumericKey = Exclude<keyof AnthropometrySkinfolds, 'protocol'>;

export const SKINFOLD_FIELD_META: readonly {
    key: SkinfoldNumericKey;
    label: string;
}[] = [
    { key: 'tricepsMm', label: 'Tricipital (mm)' },
    { key: 'subscapularMm', label: 'Subescapular (mm)' },
    { key: 'chestMm', label: 'Peitoral (mm)' },
    { key: 'midaxillaryMm', label: 'Axilar média (mm)' },
    { key: 'suprailiacMm', label: 'Suprailíaca (mm)' },
    { key: 'abdominalMm', label: 'Abdominal (mm)' },
    { key: 'thighMm', label: 'Coxa medial (mm)' },
] as const;

export const CIRCUMFERENCE_FIELD_GROUPS: readonly {
    groupLabel: string;
    fields: readonly { key: keyof AnthropometryCircumferences; label: string }[];
}[] = [
    {
        groupLabel: 'Tronco e pescoço',
        fields: [
            { key: 'neckCm', label: 'Pescoço (cm)' },
            { key: 'chestCm', label: 'Tórax / Peitoral (cm)' },
            { key: 'waistCm', label: 'Cintura (cm)' },
            { key: 'abdomenCm', label: 'Abdômen (cm)' },
            { key: 'hipCm', label: 'Quadril (cm)' },
        ],
    },
    {
        groupLabel: 'Membros superiores (D / E)',
        fields: [
            { key: 'rightArmRelaxedCm', label: 'Braço D relaxado (cm)' },
            { key: 'leftArmRelaxedCm', label: 'Braço E relaxado (cm)' },
            { key: 'rightArmContractedCm', label: 'Braço D contraído (cm)' },
            { key: 'leftArmContractedCm', label: 'Braço E contraído (cm)' },
            { key: 'rightForearmCm', label: 'Antebraço D (cm)' },
            { key: 'leftForearmCm', label: 'Antebraço E (cm)' },
        ],
    },
    {
        groupLabel: 'Membros inferiores (D / E)',
        fields: [
            { key: 'rightThighCm', label: 'Coxa D (cm)' },
            { key: 'leftThighCm', label: 'Coxa E (cm)' },
            { key: 'rightCalfCm', label: 'Panturrilha D (cm)' },
            { key: 'leftCalfCm', label: 'Panturrilha E (cm)' },
        ],
    },
] as const;

export function getRequiredSkinfoldKeys(
    protocol: AnthropometrySkinfoldProtocol,
    biologicalSex: BiologicalSex,
): readonly SkinfoldNumericKey[] {
    if (protocol === 'none') return [];
    if (protocol === 'pollock_7') {
        return [
            'tricepsMm',
            'subscapularMm',
            'chestMm',
            'midaxillaryMm',
            'suprailiacMm',
            'abdominalMm',
            'thighMm',
        ];
    }
    if (biologicalSex === 'male') {
        return ['chestMm', 'abdominalMm', 'thighMm'];
    }
    return ['tricepsMm', 'suprailiacMm', 'thighMm'];
}

export function createEmptyMeasurements(): AnthropometryMeasurements {
    return {
        weightKg: null,
        heightCm: null,
        circumferences: {
            waistCm: null,
            abdomenCm: null,
            hipCm: null,
            neckCm: null,
            chestCm: null,
            rightArmRelaxedCm: null,
            leftArmRelaxedCm: null,
            rightArmContractedCm: null,
            leftArmContractedCm: null,
            rightForearmCm: null,
            leftForearmCm: null,
            rightThighCm: null,
            leftThighCm: null,
            rightCalfCm: null,
            leftCalfCm: null,
        },
        skinfolds: {
            protocol: 'none',
            tricepsMm: null,
            subscapularMm: null,
            chestMm: null,
            midaxillaryMm: null,
            suprailiacMm: null,
            abdominalMm: null,
            thighMm: null,
        },
        bioimpedance: {
            bodyFatPercent: null,
            muscleMassKg: null,
            bodyWaterPercent: null,
            visceralFatLevel: null,
        },
    };
}

export interface BmiResult {
    value: number;
    classification: string;
    tone: 'good' | 'warn' | 'alert';
    idealWeightMinKg: number;
    idealWeightMaxKg: number;
}

export function calculateBmi(weightKg: number | null, heightCm: number | null): BmiResult | null {
    if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
    const heightM = heightCm / 100;
    const value = Number((weightKg / (heightM * heightM)).toFixed(1));
    const idealWeightMinKg = Number((18.5 * heightM * heightM).toFixed(1));
    const idealWeightMaxKg = Number((24.9 * heightM * heightM).toFixed(1));

    let classification: string;
    let tone: BmiResult['tone'];
    if (value < 18.5) {
        classification = 'Abaixo do peso';
        tone = 'warn';
    } else if (value < 25) {
        classification = 'Peso adequado (Eutrofia)';
        tone = 'good';
    } else if (value < 30) {
        classification = 'Sobrepeso';
        tone = 'warn';
    } else if (value < 35) {
        classification = 'Obesidade Grau I';
        tone = 'alert';
    } else if (value < 40) {
        classification = 'Obesidade Grau II';
        tone = 'alert';
    } else {
        classification = 'Obesidade Grau III';
        tone = 'alert';
    }

    return { value, classification, tone, idealWeightMinKg, idealWeightMaxKg };
}

export interface RatioRiskResult {
    value: number;
    classification: string;
    tone: 'good' | 'warn' | 'alert';
}

export function calculateWaistHipRatio(
    waistCm: number | null,
    hipCm: number | null,
    biologicalSex: BiologicalSex,
): RatioRiskResult | null {
    if (!waistCm || !hipCm || waistCm <= 0 || hipCm <= 0) return null;
    const value = Number((waistCm / hipCm).toFixed(2));
    const highThreshold = biologicalSex === 'male' ? 1.0 : 0.85;
    const moderateThreshold = biologicalSex === 'male' ? 0.9 : 0.8;

    if (value >= highThreshold) {
        return { value, classification: 'Risco metabólico alto', tone: 'alert' };
    }
    if (value >= moderateThreshold) {
        return { value, classification: 'Risco metabólico moderado', tone: 'warn' };
    }
    return { value, classification: 'Risco metabólico baixo', tone: 'good' };
}

export function calculateWaistHeightRatio(
    waistCm: number | null,
    heightCm: number | null,
): RatioRiskResult | null {
    if (!waistCm || !heightCm || waistCm <= 0 || heightCm <= 0) return null;
    const value = Number((waistCm / heightCm).toFixed(2));
    if (value >= 0.6) {
        return { value, classification: 'Risco cardiometabólico elevado', tone: 'alert' };
    }
    if (value >= 0.5) {
        return { value, classification: 'Atenção (acima de 0,50)', tone: 'warn' };
    }
    return { value, classification: 'Dentro da faixa ideal (< 0,50)', tone: 'good' };
}

export function calculateBmrMifflin(
    weightKg: number | null,
    heightCm: number | null,
    ageYears: number | null,
    biologicalSex: BiologicalSex,
): number | null {
    if (!weightKg || !heightCm || ageYears === null) return null;
    const sexConstant = biologicalSex === 'male' ? 5 : -161;
    return Math.round(10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexConstant);
}

export interface BodyCompositionResult {
    sourceLabel: string;
    bodyDensity: number | null;
    skinfoldSumMm: number | null;
    bodyFatPercent: number;
    fatMassKg: number | null;
    leanMassKg: number | null;
}

export function calculateBodyComposition(
    measurements: AnthropometryMeasurements,
    ageYears: number | null,
    biologicalSex: BiologicalSex,
): BodyCompositionResult | null {
    const { skinfolds, weightKg, bioimpedance } = measurements;

    if (skinfolds.protocol !== 'none' && ageYears !== null) {
        const requiredKeys = getRequiredSkinfoldKeys(skinfolds.protocol, biologicalSex);
        const values = requiredKeys.map((k) => skinfolds[k]);
        if (values.every((v): v is number => v !== null && v > 0)) {
            const sum = values.reduce((acc, cur) => acc + cur, 0);
            let density: number;
            if (skinfolds.protocol === 'pollock_3') {
                density =
                    biologicalSex === 'male'
                        ? 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * ageYears
                        : 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * ageYears;
            } else {
                density =
                    biologicalSex === 'male'
                        ? 1.112 - 0.00043499 * sum + 0.00000055 * sum * sum - 0.00028826 * ageYears
                        : 1.097 - 0.00046971 * sum + 0.00000056 * sum * sum - 0.00012828 * ageYears;
            }

            if (density > 0.8) {
                const rawFatPct = 495 / density - 450;
                const bodyFatPercent = Number(Math.max(1, Math.min(75, rawFatPct)).toFixed(1));
                const fatMassKg =
                    weightKg !== null
                        ? Number(((weightKg * bodyFatPercent) / 100).toFixed(1))
                        : null;
                const leanMassKg =
                    weightKg !== null && fatMassKg !== null
                        ? Number((weightKg - fatMassKg).toFixed(1))
                        : null;
                return {
                    sourceLabel: SKINFOLD_PROTOCOL_LABELS[skinfolds.protocol],
                    bodyDensity: Number(density.toFixed(4)),
                    skinfoldSumMm: Number(sum.toFixed(1)),
                    bodyFatPercent,
                    fatMassKg,
                    leanMassKg,
                };
            }
        }
    }

    if (bioimpedance.bodyFatPercent !== null) {
        const bodyFatPercent = Number(bioimpedance.bodyFatPercent.toFixed(1));
        const fatMassKg =
            weightKg !== null ? Number(((weightKg * bodyFatPercent) / 100).toFixed(1)) : null;
        const leanMassKg =
            weightKg !== null && fatMassKg !== null
                ? Number((weightKg - fatMassKg).toFixed(1))
                : null;
        return {
            sourceLabel: 'Bioimpedância',
            bodyDensity: null,
            skinfoldSumMm: null,
            bodyFatPercent,
            fatMassKg,
            leanMassKg,
        };
    }

    return null;
}

export interface ComputedAnthropometryMetrics {
    ageYears: number | null;
    bmi: BmiResult | null;
    whr: RatioRiskResult | null;
    whtr: RatioRiskResult | null;
    bmrKcal: number | null;
    bodyComposition: BodyCompositionResult | null;
}

export function computeAssessmentMetrics(
    measurements: AnthropometryMeasurements,
    patient: Pick<ApiPatient, 'birthDate' | 'biologicalSex'>,
    referenceDate?: Date,
): ComputedAnthropometryMetrics {
    const ageYears = calculateAge(patient.birthDate, referenceDate);
    return {
        ageYears,
        bmi: calculateBmi(measurements.weightKg, measurements.heightCm),
        whr: calculateWaistHipRatio(
            measurements.circumferences.waistCm,
            measurements.circumferences.hipCm,
            patient.biologicalSex,
        ),
        whtr: calculateWaistHeightRatio(
            measurements.circumferences.waistCm,
            measurements.heightCm,
        ),
        bmrKcal: calculateBmrMifflin(
            measurements.weightKg,
            measurements.heightCm,
            ageYears,
            patient.biologicalSex,
        ),
        bodyComposition: calculateBodyComposition(
            measurements,
            ageYears,
            patient.biologicalSex,
        ),
    };
}
