import z from 'zod';
import { CLINIC_TIMEZONE, parseStrictIsoTimestamp } from '../registration/patients.schemas';

export const PATIENT_BLOOD_TYPE_VALUES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'] as const;
export const PATIENT_SMOKING_STATUS_VALUES = ['never', 'former', 'current', 'not_informed'] as const;
export const PATIENT_ALCOHOL_USE_VALUES = ['none', 'occasional', 'regular', 'heavy', 'not_informed'] as const;
export const PATIENT_PHYSICAL_ACTIVITY_VALUES = ['sedentary', 'light', 'moderate', 'active', 'not_informed'] as const;

export const CLINICAL_ALLERGY_CATEGORY_VALUES = ['medication', 'food', 'environmental', 'latex', 'contrast', 'other'] as const;

export const CLINICAL_ALLERGY_SEVERITY_VALUES = ['mild', 'moderate', 'severe'] as const;
export const CLINICAL_CONDITION_STATUS_VALUES = ['active', 'controlled', 'remission'] as const;

const MIN_CLINICAL_YEAR = 1900;

function getCurrentClinicYear(): number {
    const yearStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: CLINIC_TIMEZONE,
        year: 'numeric',
    }).format(new Date());
    return Number(yearStr);
}

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableTrimmed = (maxLength: number, maxMessage: string) =>
    z.preprocess(emptyStringToNull, z.union([z.string().trim().max(maxLength, maxMessage), z.null()]).default(null));

const STRICT_YEAR_STRING_REGEX = /^\d{4}$/;

const optionalNullableYear = z.preprocess(
    (val) => {
        if (val === undefined || val === null) {
            return null;
        }
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed === '') {
                return null;
            }
            return STRICT_YEAR_STRING_REGEX.test(trimmed) ? Number(trimmed) : val;
        }
        return val;
    },
    z
        .union([
            z
                .number({ error: 'Informe um ano válido com 4 dígitos.' })
                .int('Informe um ano válido com 4 dígitos.')
                .min(MIN_CLINICAL_YEAR, `O ano deve ser igual ou posterior a ${MIN_CLINICAL_YEAR}.`)
                .refine((year) => year <= getCurrentClinicYear(), 'O ano informado não pode ser futuro.'),
            z.null(),
        ])
        .default(null),
);

/**
 * Concorrência otimista obrigatória no PUT (evita Lost Update em dados clínicos críticos):
 * - `null`: cliente editou um perfil ainda inexistente (primeiro preenchimento)
 * - `Date` / string ISO 8601 válida: timestamp `updatedAt` da última versão lida
 * `z.null()` vem antes para jamais coagir `null` em epoch 1970 e rejeita booleanos/números.
 */
const expectedUpdatedAtSchema = z.union(
    [
        z.null(),
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'expectedUpdatedAt deve ser uma data ISO 8601 válida ou null.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ],
    {
        error: 'Informe expectedUpdatedAt (data ISO 8601 da versão atual ou null para o primeiro preenchimento).',
    },
);

export const clinicalAllergyItemSchema = z.object({
    substance: z
        .string({ error: 'Informe a substância ou agente causador da alergia.' })
        .trim()
        .min(2, 'O nome da substância deve ter no mínimo 2 caracteres.')
        .max(120, 'O nome da substância deve ter no máximo 120 caracteres.'),
    category: z.enum(CLINICAL_ALLERGY_CATEGORY_VALUES, {
        message: 'Categoria de alergia inválida.',
    }),
    reaction: optionalNullableTrimmed(200, 'A descrição da reação deve ter no máximo 200 caracteres.'),
    severity: z.enum(CLINICAL_ALLERGY_SEVERITY_VALUES, {
        message: 'Gravidade da alergia inválida.',
    }),
});

export const clinicalConditionItemSchema = z.object({
    name: z
        .string({ error: 'Informe o nome da condição crônica ou comorbidade.' })
        .trim()
        .min(2, 'O nome da condição deve ter no mínimo 2 caracteres.')
        .max(150, 'O nome da condição deve ter no máximo 150 caracteres.'),
    diagnosedYear: optionalNullableYear,
    status: z
        .enum(CLINICAL_CONDITION_STATUS_VALUES, {
            message: 'Status clínico inválido.',
        })
        .default('active'),
    notes: optionalNullableTrimmed(300, 'As observações da condição devem ter no máximo 300 caracteres.'),
});

export const clinicalMedicationItemSchema = z.object({
    name: z
        .string({ error: 'Informe o nome do medicamento de uso contínuo.' })
        .trim()
        .min(2, 'O nome do medicamento deve ter no mínimo 2 caracteres.')
        .max(150, 'O nome do medicamento deve ter no máximo 150 caracteres.'),
    dosage: optionalNullableTrimmed(80, 'A dosagem deve ter no máximo 80 caracteres.'),
    frequency: optionalNullableTrimmed(100, 'A posologia/frequência deve ter no máximo 100 caracteres.'),
    notes: optionalNullableTrimmed(300, 'As observações do medicamento devem ter no máximo 300 caracteres.'),
});

export const clinicalSurgeryItemSchema = z.object({
    procedure: z
        .string({ error: 'Informe o procedimento cirúrgico ou internação.' })
        .trim()
        .min(2, 'O nome do procedimento deve ter no mínimo 2 caracteres.')
        .max(160, 'O nome do procedimento deve ter no máximo 160 caracteres.'),
    year: optionalNullableYear,
    notes: optionalNullableTrimmed(300, 'As observações da cirurgia devem ter no máximo 300 caracteres.'),
});

export const upsertPatientClinicalProfileSchema = z
    .object({
        expectedUpdatedAt: expectedUpdatedAtSchema,

        bloodType: z.preprocess(emptyStringToNull, z.union([z.enum(PATIENT_BLOOD_TYPE_VALUES, { message: 'Tipo sanguíneo inválido.' }), z.null()]).default(null)),
        hasKnownAllergies: z.boolean().nullable().default(null),
        allergies: z.array(clinicalAllergyItemSchema).max(50, 'Limite máximo de 50 alergias registradas.').default([]),
        clinicalAlerts: optionalNullableTrimmed(500, 'Os alertas clínicos devem ter no máximo 500 caracteres.'),

        chronicConditions: z.array(clinicalConditionItemSchema).max(50, 'Limite máximo de 50 condições crônicas registradas.').default([]),
        continuousMedications: z.array(clinicalMedicationItemSchema).max(60, 'Limite máximo de 60 medicamentos contínuos registrados.').default([]),
        pastSurgeries: z.array(clinicalSurgeryItemSchema).max(50, 'Limite máximo de 50 cirurgias ou internações registradas.').default([]),
        familyHistory: optionalNullableTrimmed(1000, 'O histórico familiar deve ter no máximo 1000 caracteres.'),

        smokingStatus: z.preprocess(emptyStringToNull, z.union([z.enum(PATIENT_SMOKING_STATUS_VALUES, { message: 'Status de tabagismo inválido.' }), z.null()]).default(null)),
        alcoholUse: z.preprocess(emptyStringToNull, z.union([z.enum(PATIENT_ALCOHOL_USE_VALUES, { message: 'Status de etilismo inválido.' }), z.null()]).default(null)),
        physicalActivity: z.preprocess(
            emptyStringToNull,
            z.union([z.enum(PATIENT_PHYSICAL_ACTIVITY_VALUES, { message: 'Nível de atividade física inválido.' }), z.null()]).default(null),
        ),

        generalClinicalNotes: optionalNullableTrimmed(2000, 'As observações clínicas gerais devem ter no máximo 2000 caracteres.'),
    })
    .superRefine((data, ctx) => {
        if (data.hasKnownAllergies === true && data.allergies.length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['allergies'],
                message: 'Informe ao menos uma alergia quando o paciente possuir alergias conhecidas.',
            });
        }

        if (data.hasKnownAllergies === false && data.allergies.length > 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['allergies'],
                message: 'Remova as alergias listadas ou altere o status para "Possui alergias conhecidas".',
            });
        }

        if (data.hasKnownAllergies === null && data.allergies.length > 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['hasKnownAllergies'],
                message: 'Confirme o status de alergias como "Possui alergias conhecidas" ao informar itens.',
            });
        }
    });

export type UpsertPatientClinicalProfileDTO = z.infer<typeof upsertPatientClinicalProfileSchema>;
