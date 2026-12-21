import type { AnthropometryMeasurements, BiologicalSex } from '@/features/patients/types';
import type { BmiResult } from '@/features/patients/utils/anthropometry';

export type Anthropometry3DAnatomySex = 'male' | 'female' | 'neutral';
export type Anthropometry3DBiotype = 'neutral' | 'underweight' | 'normal' | 'overweight' | 'obese';
export type Anthropometry3DTone = 'neutral' | 'good' | 'warn' | 'alert';

export interface Anthropometry3DBodyProfile {
    anatomySex: Anthropometry3DAnatomySex;
    biotype: Anthropometry3DBiotype;
    tone: Anthropometry3DTone;
    bodyColor: string;
    shoulderHalf: number;
    chestHalf: number;
    waistHalf: number;
    hipHalf: number;
    neckRadius: number;
    headRadius: number;
    upperArmRadius: number;
    forearmRadius: number;
    thighRadius: number;
    calfRadius: number;
    bellyAmount: number;
}

const DEFAULT_HEIGHT_CM = 170;
const FIGURE_HEIGHT_UNITS = 4.1;

const TONE_COLORS: Record<Anthropometry3DTone, string> = {
    neutral: '#94a3b8',
    good: '#34d399',
    warn: '#fbbf24',
    alert: '#fb7185',
};

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function averageValid(values: readonly (number | null | undefined)[]): number | null {
    const valid = values.filter(
        (value): value is number =>
            typeof value === 'number' && Number.isFinite(value) && value > 0,
    );
    if (valid.length === 0) return null;
    return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function circumferenceToRadiusWorld(circumferenceCm: number, unitPerCm: number): number {
    return (circumferenceCm / (2 * Math.PI)) * unitPerCm;
}

function resolveAnatomySex(biologicalSex: BiologicalSex): Anthropometry3DAnatomySex {
    if (biologicalSex === 'female') return 'female';
    if (biologicalSex === 'male') return 'male';
    return 'neutral';
}

function resolveBmiMeta(bmi: BmiResult | null): {
    biotype: Anthropometry3DBiotype;
    tone: Anthropometry3DTone;
} {
    if (!bmi) return { biotype: 'neutral', tone: 'neutral' };
    if (bmi.value < 18.5) return { biotype: 'underweight', tone: 'warn' };
    if (bmi.value < 25) return { biotype: 'normal', tone: 'good' };
    if (bmi.value < 30) return { biotype: 'overweight', tone: 'warn' };
    return { biotype: 'obese', tone: 'alert' };
}

function estimateCircumferences(
    anatomySex: Anthropometry3DAnatomySex,
    bmiValue: number,
    frameScale: number,
): {
    neck: number;
    chest: number;
    waist: number;
    hip: number;
    arm: number;
    thigh: number;
    calf: number;
} {
    const base =
        anatomySex === 'female'
            ? { neck: 32, chest: 86, waist: 66, hip: 98, arm: 27, thigh: 58, calf: 35 }
            : anatomySex === 'male'
              ? { neck: 37, chest: 95, waist: 76, hip: 96, arm: 31, thigh: 56, calf: 37 }
              : { neck: 34.5, chest: 90.5, waist: 71, hip: 97, arm: 29, thigh: 57, calf: 36 };
    const waistSlope = anatomySex === 'female' ? 2.2 : anatomySex === 'male' ? 2.6 : 2.4;
    const hipSlope = anatomySex === 'female' ? 2.2 : anatomySex === 'male' ? 1.8 : 2.0;
    const thighSlope = anatomySex === 'female' ? 1.3 : anatomySex === 'male' ? 1.2 : 1.25;
    const delta = bmiValue - 22;
    return {
        neck: (base.neck + delta * 0.65) * frameScale,
        chest: (base.chest + delta * 2.35) * frameScale,
        waist: (base.waist + delta * waistSlope) * frameScale,
        hip: (base.hip + delta * hipSlope) * frameScale,
        arm: (base.arm + delta * 0.65) * frameScale,
        thigh: (base.thigh + delta * thighSlope) * frameScale,
        calf: (base.calf + delta * 0.65) * frameScale,
    };
}

export function buildAnthropometryBodyProfile({
    biologicalSex,
    bmi,
    measurements,
}: {
    biologicalSex: BiologicalSex;
    bmi: BmiResult | null;
    measurements: AnthropometryMeasurements;
}): Anthropometry3DBodyProfile {
    const anatomySex = resolveAnatomySex(biologicalSex);
    const bmiMeta = resolveBmiMeta(bmi);
    const bmiValue = bmi?.value ?? 22;

    const heightCm =
        measurements.heightCm && measurements.heightCm >= 80 && measurements.heightCm <= 250
            ? measurements.heightCm
            : DEFAULT_HEIGHT_CM;
    const unitPerCm = FIGURE_HEIGHT_UNITS / heightCm;
    const frameScale = clamp(heightCm / 170, 0.82, 1.18);
    const estimates = estimateCircumferences(anatomySex, bmiValue, frameScale);
    const c = measurements.circumferences;

    const armRelaxedCm = averageValid([c.rightArmRelaxedCm, c.leftArmRelaxedCm]);
    const armContractedCm = averageValid([c.rightArmContractedCm, c.leftArmContractedCm]);
    const armCm = armRelaxedCm ?? (armContractedCm ? armContractedCm * 0.92 : estimates.arm);
    const forearmCm = averageValid([c.rightForearmCm, c.leftForearmCm]) ?? armCm * 0.82;
    const thighCm = averageValid([c.rightThighCm, c.leftThighCm]) ?? estimates.thigh;
    const calfCm = averageValid([c.rightCalfCm, c.leftCalfCm]) ?? estimates.calf;

    const neckCm = c.neckCm ?? estimates.neck;
    const chestCm = c.chestCm ?? estimates.chest;
    const waistCm = c.waistCm ?? c.abdomenCm ?? estimates.waist;
    const abdomenCm = c.abdomenCm ?? waistCm;
    const hipCm = c.hipCm ?? estimates.hip;

    const bmiFactor = clamp((bmiValue - 17) / 23, 0, 1);
    const baseShoulder = anatomySex === 'female' ? 0.46 : anatomySex === 'male' ? 0.53 : 0.495;
    const shoulderHalf = baseShoulder * (0.94 + bmiFactor * 0.18);
    const chestHalf = clamp(circumferenceToRadiusWorld(chestCm, unitPerCm) * 1.12, 0.22, 0.75);
    const torsoWaistCm = Math.max(waistCm, abdomenCm * 0.96);
    const waistHalf = clamp(circumferenceToRadiusWorld(torsoWaistCm, unitPerCm) * 1.04, 0.18, 0.76);
    const hipHalf = clamp(circumferenceToRadiusWorld(hipCm, unitPerCm) * 1.08, 0.22, 0.78);
    const neckRadius = clamp(circumferenceToRadiusWorld(neckCm, unitPerCm), 0.075, 0.23);
    const headRadius = anatomySex === 'female' ? 0.222 : anatomySex === 'male' ? 0.235 : 0.228;
    const upperArmRadius = clamp(
        circumferenceToRadiusWorld(armCm, unitPerCm) * 0.92,
        0.052,
        0.25,
    );
    const forearmRadius = clamp(
        circumferenceToRadiusWorld(forearmCm, unitPerCm) * 0.88,
        0.045,
        0.21,
    );
    const thighRadius = Math.min(
        clamp(circumferenceToRadiusWorld(thighCm, unitPerCm) * 0.9, 0.1, 0.38),
        hipHalf * 0.58,
    );
    const calfRadius = Math.min(
        clamp(circumferenceToRadiusWorld(calfCm, unitPerCm) * 0.9, 0.072, 0.27),
        thighRadius * 0.88,
    );

    const waistHipRatio = waistCm / hipCm;
    const waistHipThreshold = anatomySex === 'female' ? 0.82 : anatomySex === 'male' ? 0.9 : 0.86;
    const proportionBelly = clamp((waistHipRatio - waistHipThreshold) / 0.3, 0, 1);
    const bmiBelly = clamp((bmiValue - 22) / 18, 0, 1);
    const abdomenExtra =
        abdomenCm > waistCm ? clamp((abdomenCm - waistCm) / 25, 0, 0.35) : 0;
    const bellyAmount = clamp(Math.max(proportionBelly, bmiBelly) + abdomenExtra, 0, 1);

    return {
        anatomySex,
        biotype: bmiMeta.biotype,
        tone: bmiMeta.tone,
        bodyColor: TONE_COLORS[bmiMeta.tone],
        shoulderHalf,
        chestHalf,
        waistHalf,
        hipHalf,
        neckRadius,
        headRadius,
        upperArmRadius,
        forearmRadius,
        thighRadius,
        calfRadius,
        bellyAmount,
    };
}
