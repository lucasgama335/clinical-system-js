import { z } from 'zod';

const circumferencesSchema = z.object({
    waistCm: z.number().nullable(),
    abdomenCm: z.number().nullable(),
    hipCm: z.number().nullable(),
    neckCm: z.number().nullable(),
    chestCm: z.number().nullable(),
    rightArmRelaxedCm: z.number().nullable(),
    leftArmRelaxedCm: z.number().nullable(),
    rightArmContractedCm: z.number().nullable(),
    leftArmContractedCm: z.number().nullable(),
    rightForearmCm: z.number().nullable(),
    leftForearmCm: z.number().nullable(),
    rightThighCm: z.number().nullable(),
    leftThighCm: z.number().nullable(),
    rightCalfCm: z.number().nullable(),
    leftCalfCm: z.number().nullable(),
});

const skinfoldsSchema = z.object({
    protocol: z.enum(['none', 'pollock_3', 'pollock_7']),
    tricepsMm: z.number().nullable(),
    subscapularMm: z.number().nullable(),
    chestMm: z.number().nullable(),
    midaxillaryMm: z.number().nullable(),
    suprailiacMm: z.number().nullable(),
    abdominalMm: z.number().nullable(),
    thighMm: z.number().nullable(),
});

const bioimpedanceSchema = z.object({
    bodyFatPercent: z.number().nullable(),
    muscleMassKg: z.number().nullable(),
    bodyWaterPercent: z.number().nullable(),
    visceralFatLevel: z.number().nullable(),
});

const actorSchema = z
    .object({
        id: z.string().nullable(),
        name: z.string(),
    })
    .nullable();

export const apiPatientAnthropometrySchema = z.object({
    id: z.string(),
    patientId: z.string(),
    title: z.string(),
    recordedAt: z.string(),
    measurements: z.object({
        weightKg: z.number().nullable(),
        heightCm: z.number().nullable(),
        circumferences: circumferencesSchema,
        skinfolds: skinfoldsSchema,
        bioimpedance: bioimpedanceSchema,
    }),
    notes: z.string().nullable(),
    createdBy: actorSchema,
    updatedBy: actorSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const patientAnthropometryListResponseSchema = z.object({
    assessments: z.array(apiPatientAnthropometrySchema),
});

export const patientAnthropometryResponseSchema = z.object({
    assessment: apiPatientAnthropometrySchema,
});
