import z from 'zod';
import { parseStrictIsoTimestamp } from '../registration/patients.schemas';
import {
    OdontogramDentitionMode,
    OdontogramSurfaceCondition,
    OdontogramToothStatus,
    PatientOdontogramSurfacesJson,
    PatientOdontogramTeethMapJson,
    PatientOdontogramToothJson,
} from './patient-odontogram.types';

export const ODONTOGRAM_DENTITION_MODES = ['permanent', 'deciduous'] as const satisfies readonly OdontogramDentitionMode[];

export const ODONTOGRAM_SURFACE_CONDITIONS = [
    'healthy',
    'caries',
    'restoration',
    'restoration_needed',
    'sealant',
    'fracture',
] as const satisfies readonly OdontogramSurfaceCondition[];

export const ODONTOGRAM_TOOTH_STATUSES = [
    'present',
    'missing',
    'extraction_indicated',
    'endodontics',
    'crown',
    'implant',
    'unerupted',
] as const satisfies readonly OdontogramToothStatus[];

export const PERMANENT_FDI_TOOTH_CODES = [
    '18',
    '17',
    '16',
    '15',
    '14',
    '13',
    '12',
    '11',
    '21',
    '22',
    '23',
    '24',
    '25',
    '26',
    '27',
    '28',
    '48',
    '47',
    '46',
    '45',
    '44',
    '43',
    '42',
    '41',
    '31',
    '32',
    '33',
    '34',
    '35',
    '36',
    '37',
    '38',
] as const;

export const DECIDUOUS_FDI_TOOTH_CODES = ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65', '85', '84', '83', '82', '81', '71', '72', '73', '74', '75'] as const;

export const VALID_FDI_TOOTH_CODES = new Set<string>([...PERMANENT_FDI_TOOTH_CODES, ...DECIDUOUS_FDI_TOOTH_CODES]);

const MIN_RECORDED_AT_MS = Date.UTC(1900, 0, 1);
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const surfaceConditionSchema = z.enum(ODONTOGRAM_SURFACE_CONDITIONS, {
    error: 'Condição de face dental inválida.',
});

const surfacesSchema = z.object({
    occlusal: surfaceConditionSchema.default('healthy'),
    vestibular: surfaceConditionSchema.default('healthy'),
    lingual: surfaceConditionSchema.default('healthy'),
    mesial: surfaceConditionSchema.default('healthy'),
    distal: surfaceConditionSchema.default('healthy'),
});

const toothSchema = z.object({
    status: z.enum(ODONTOGRAM_TOOTH_STATUSES, { error: 'Condição geral do dente inválida.' }).default('present'),
    surfaces: surfacesSchema.default({
        occlusal: 'healthy',
        vestibular: 'healthy',
        lingual: 'healthy',
        mesial: 'healthy',
        distal: 'healthy',
    }),
    notes: z
        .preprocess(emptyStringToNull, z.union([z.string().trim().max(500, 'A observação do dente deve ter no máximo 500 caracteres.'), z.null()]).optional())
        .transform((val) => val ?? null),
});

const optionalRecordedAtSchema = z
    .union([
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'Informe uma data e hora válidas para o odontograma.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ])
    .refine((date) => !Number.isNaN(date.getTime()) && date.getTime() >= MIN_RECORDED_AT_MS, 'A data do odontograma deve ser posterior a 01/01/1900.')
    .refine((date) => date.getTime() <= Date.now() + MAX_FUTURE_CLOCK_SKEW_MS, 'A data do odontograma não pode ser futura.')
    .optional();

export function isToothClean(tooth: PatientOdontogramToothJson): boolean {
    if (tooth.status !== 'present') return false;
    if (tooth.notes !== null && tooth.notes.trim() !== '') return false;
    const s: PatientOdontogramSurfacesJson = tooth.surfaces;
    return s.occlusal === 'healthy' && s.vestibular === 'healthy' && s.lingual === 'healthy' && s.mesial === 'healthy' && s.distal === 'healthy';
}

export function normalizeOdontogramTeethMap(teeth: Record<string, PatientOdontogramToothJson>): PatientOdontogramTeethMapJson {
    const normalized: PatientOdontogramTeethMapJson = {};
    for (const code of Object.keys(teeth).sort()) {
        const entry = teeth[code];
        if (!entry || isToothClean(entry)) {
            continue;
        }
        normalized[code] = {
            status: entry.status,
            surfaces: { ...entry.surfaces },
            notes: entry.notes?.trim() || null,
        };
    }
    return normalized;
}

export const savePatientOdontogramSchema = z
    .object({
        title: z
            .preprocess(emptyStringToNull, z.union([z.string().trim().max(200, 'O título deve ter no máximo 200 caracteres.'), z.null()]).optional())
            .transform((val) => val ?? null),
        recordedAt: optionalRecordedAtSchema,
        dentitionMode: z.enum(ODONTOGRAM_DENTITION_MODES, { error: 'Tipo de dentição inválido.' }).optional(),
        teeth: z.record(z.string(), toothSchema).default({}),
        generalNotes: z
            .preprocess(emptyStringToNull, z.union([z.string().trim().max(2000, 'As observações gerais devem ter no máximo 2000 caracteres.'), z.null()]).optional())
            .transform((val) => val ?? null),
        budgetId: z
            .preprocess(
                emptyStringToNull,
                z.union([z.string().trim().uuid('ID de orçamento inválido.'), z.null()]).optional(),
            )
            .transform((val) => val ?? null),
    })
    .superRefine((data, ctx) => {
        for (const code of Object.keys(data.teeth)) {
            if (!VALID_FDI_TOOTH_CODES.has(code)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['teeth', code],
                    message: `Código dental FDI inválido: ${code}.`,
                });
            }
        }
    });

export const createPatientOdontogramSchema = savePatientOdontogramSchema;
export const updatePatientOdontogramSchema = savePatientOdontogramSchema.extend({
    expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
});

export const patientOdontogramParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    odontogramId: z.string().uuid('ID de odontograma inválido.'),
});

export type CreatePatientOdontogramDTO = z.infer<typeof createPatientOdontogramSchema>;
export type UpdatePatientOdontogramDTO = z.infer<typeof updatePatientOdontogramSchema>;
