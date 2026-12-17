export type AnthropometrySkinfoldProtocol = 'none' | 'pollock_3' | 'pollock_7';

export interface AnthropometryCircumferences {
    waistCm: number | null;
    abdomenCm: number | null;
    hipCm: number | null;
    neckCm: number | null;
    chestCm: number | null;
    rightArmRelaxedCm: number | null;
    leftArmRelaxedCm: number | null;
    rightArmContractedCm: number | null;
    leftArmContractedCm: number | null;
    rightForearmCm: number | null;
    leftForearmCm: number | null;
    rightThighCm: number | null;
    leftThighCm: number | null;
    rightCalfCm: number | null;
    leftCalfCm: number | null;
}

export interface AnthropometrySkinfolds {
    protocol: AnthropometrySkinfoldProtocol;
    tricepsMm: number | null;
    subscapularMm: number | null;
    chestMm: number | null;
    midaxillaryMm: number | null;
    suprailiacMm: number | null;
    abdominalMm: number | null;
    thighMm: number | null;
}

export interface AnthropometryBioimpedance {
    bodyFatPercent: number | null;
    muscleMassKg: number | null;
    bodyWaterPercent: number | null;
    visceralFatLevel: number | null;
}

export interface AnthropometryMeasurements {
    weightKg: number | null;
    heightCm: number | null;
    circumferences: AnthropometryCircumferences;
    skinfolds: AnthropometrySkinfolds;
    bioimpedance: AnthropometryBioimpedance;
}

export interface ApiPatientAnthropometryAssessment {
    id: string;
    patientId: string;
    title: string;
    recordedAt: string;
    measurements: AnthropometryMeasurements;
    notes: string | null;
    createdBy: {
        id: string | null;
        name: string;
    } | null;
    updatedBy: {
        id: string | null;
        name: string;
    } | null;
    createdAt: string;
    updatedAt: string;
}

export interface SavePatientAnthropometryPayload {
    title?: string | null;
    recordedAt?: string;
    measurements: AnthropometryMeasurements;
    notes: string | null;
}
