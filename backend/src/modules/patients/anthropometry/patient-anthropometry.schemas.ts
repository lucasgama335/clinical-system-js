import z from 'zod';
import { parseStrictIsoTimestamp } from '../registration/patients.schemas';
import { AnthropometrySkinfoldProtocol, PatientAnthropometryMeasurementsJson } from './patient-anthropometry.types';

export const SKINFOLD_PROTOCOLS = ['none', 'pollock_3', 'pollock_7'] as const satisfies readonly AnthropometrySkinfoldProtocol[];

const STRICT_FLOAT_STRING_REGEX = /^-?\d+(?:[.,]\d+)?$/;
const MIN_RECORDED_AT_MS = Date.UTC(1900, 0, 1);
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableFloatInRange = (min: number, max: number, label: string) =>
    z
        .preprocess(
            (val) => {
                if (val === undefined || val === null) return null;
                if (typeof val === 'string') {
                    const trimmed = val.trim();
                    if (trimmed === '') return null;
                    return STRICT_FLOAT_STRING_REGEX.test(trimmed) ? Number(trimmed.replace(',', '.')) : val;
                }
                return val;
            },
            z.union([
                z.null(),
                z
                    .number({ error: `${label} deve ser um número válido.` })
                    .finite(`${label} deve ser um número válido.`)
                    .min(min, `${label} deve ser no mínimo ${min}.`)
                    .max(max, `${label} deve ser no máximo ${max}.`),
            ]),
        )
        .default(null);

const optionalRecordedAtSchema = z
    .union([
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'Informe uma data e hora válidas para a avaliação.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ])
    .refine((date) => !Number.isNaN(date.getTime()) && date.getTime() >= MIN_RECORDED_AT_MS, 'A data da avaliação deve ser posterior a 01/01/1900.')
    .refine((date) => date.getTime() <= Date.now() + MAX_FUTURE_CLOCK_SKEW_MS, 'A data da avaliação não pode ser futura.')
    .optional();

const circumferencesSchema = z
    .object({
        waistCm: optionalNullableFloatInRange(5, 300, 'Cintura (cm)'),
        abdomenCm: optionalNullableFloatInRange(5, 300, 'Abdômen (cm)'),
        hipCm: optionalNullableFloatInRange(5, 300, 'Quadril (cm)'),
        neckCm: optionalNullableFloatInRange(5, 150, 'Pescoço (cm)'),
        chestCm: optionalNullableFloatInRange(5, 300, 'Tórax / Peitoral (cm)'),
        rightArmRelaxedCm: optionalNullableFloatInRange(5, 150, 'Braço direito relaxado (cm)'),
        leftArmRelaxedCm: optionalNullableFloatInRange(5, 150, 'Braço esquerdo relaxado (cm)'),
        rightArmContractedCm: optionalNullableFloatInRange(5, 150, 'Braço direito contraído (cm)'),
        leftArmContractedCm: optionalNullableFloatInRange(5, 150, 'Braço esquerdo contraído (cm)'),
        rightForearmCm: optionalNullableFloatInRange(5, 120, 'Antebraço direito (cm)'),
        leftForearmCm: optionalNullableFloatInRange(5, 120, 'Antebraço esquerdo (cm)'),
        rightThighCm: optionalNullableFloatInRange(5, 200, 'Coxa direita (cm)'),
        leftThighCm: optionalNullableFloatInRange(5, 200, 'Coxa esquerda (cm)'),
        rightCalfCm: optionalNullableFloatInRange(5, 150, 'Panturrilha direita (cm)'),
        leftCalfCm: optionalNullableFloatInRange(5, 150, 'Panturrilha esquerda (cm)'),
    })
    .default({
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
    });

const skinfoldsSchema = z
    .object({
        protocol: z.enum(SKINFOLD_PROTOCOLS, { error: 'Protocolo de dobras inválido.' }).default('none'),
        tricepsMm: optionalNullableFloatInRange(1, 120, 'Dobra tricipital (mm)'),
        subscapularMm: optionalNullableFloatInRange(1, 120, 'Dobra subescapular (mm)'),
        chestMm: optionalNullableFloatInRange(1, 120, 'Dobra peitoral (mm)'),
        midaxillaryMm: optionalNullableFloatInRange(1, 120, 'Dobra axilar média (mm)'),
        suprailiacMm: optionalNullableFloatInRange(1, 120, 'Dobra suprailíaca (mm)'),
        abdominalMm: optionalNullableFloatInRange(1, 120, 'Dobra abdominal (mm)'),
        thighMm: optionalNullableFloatInRange(1, 120, 'Dobra coxa medial (mm)'),
    })
    .default({
        protocol: 'none',
        tricepsMm: null,
        subscapularMm: null,
        chestMm: null,
        midaxillaryMm: null,
        suprailiacMm: null,
        abdominalMm: null,
        thighMm: null,
    });

const bioimpedanceSchema = z
    .object({
        bodyFatPercent: optionalNullableFloatInRange(1, 80, '% de gordura corporal'),
        muscleMassKg: optionalNullableFloatInRange(1, 250, 'Massa muscular (kg)'),
        bodyWaterPercent: optionalNullableFloatInRange(10, 95, '% de água corporal'),
        visceralFatLevel: optionalNullableFloatInRange(1, 60, 'Gordura visceral'),
    })
    .default({
        bodyFatPercent: null,
        muscleMassKg: null,
        bodyWaterPercent: null,
        visceralFatLevel: null,
    });

function hasAnyMeasurement(m: PatientAnthropometryMeasurementsJson): boolean {
    if (m.weightKg !== null || m.heightCm !== null) return true;
    if (Object.values(m.circumferences).some((v) => v !== null)) return true;
    const { protocol: _protocol, ...folds } = m.skinfolds;
    void _protocol;
    if (Object.values(folds).some((v) => v !== null)) return true;
    if (Object.values(m.bioimpedance).some((v) => v !== null)) return true;
    return false;
}

export const savePatientAnthropometrySchema = z
    .object({
        title: z
            .preprocess(emptyStringToNull, z.union([z.string().trim().max(200, 'O título deve ter no máximo 200 caracteres.'), z.null()]).optional())
            .transform((val) => val ?? null),
        recordedAt: optionalRecordedAtSchema,
        measurements: z.object({
            weightKg: optionalNullableFloatInRange(0.5, 500, 'Peso (kg)'),
            heightCm: optionalNullableFloatInRange(30, 260, 'Estatura (cm)'),
            circumferences: circumferencesSchema,
            skinfolds: skinfoldsSchema,
            bioimpedance: bioimpedanceSchema,
        }),
        notes: z
            .preprocess(emptyStringToNull, z.union([z.string().trim().max(2000, 'As observações devem ter no máximo 2000 caracteres.'), z.null()]).optional())
            .transform((val) => val ?? null),
    })
    .superRefine((data, ctx) => {
        if (!hasAnyMeasurement(data.measurements)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['measurements'],
                message: 'Informe ao menos uma medida (peso, estatura, perímetro, dobra ou bioimpedância).',
            });
        }
    });

export const createPatientAnthropometrySchema = savePatientAnthropometrySchema;
export const updatePatientAnthropometrySchema = savePatientAnthropometrySchema.extend({
    expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
});

export const patientAnthropometryParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    assessmentId: z.string().uuid('ID de avaliação inválido.'),
});

export type CreatePatientAnthropometryDTO = z.infer<typeof createPatientAnthropometrySchema>;
export type UpdatePatientAnthropometryDTO = z.infer<typeof updatePatientAnthropometrySchema>;
