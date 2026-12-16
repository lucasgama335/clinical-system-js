import { z } from 'zod';
import { getCurrentClinicYear } from '../utils/clinical';
import type {
    ApiPatientAlcoholUse,
    ApiPatientBloodType,
    ApiPatientClinicalProfile,
    ApiPatientPhysicalActivity,
    ApiPatientSmokingStatus,
    UpsertPatientClinicalProfilePayload,
} from '../types';

const BLOOD_TYPE_FORM_VALUES = [
    '',
    'A+',
    'A-',
    'B+',
    'B-',
    'AB+',
    'AB-',
    'O+',
    'O-',
    'unknown',
] as const;

const SMOKING_STATUS_FORM_VALUES = ['', 'never', 'former', 'current', 'not_informed'] as const;

const ALCOHOL_USE_FORM_VALUES = [
    '',
    'none',
    'occasional',
    'regular',
    'heavy',
    'not_informed',
] as const;

const PHYSICAL_ACTIVITY_FORM_VALUES = [
    '',
    'sedentary',
    'light',
    'moderate',
    'active',
    'not_informed',
] as const;

const ALLERGY_CATEGORY_VALUES = [
    'medication',
    'food',
    'environmental',
    'latex',
    'contrast',
    'other',
] as const;

const ALLERGY_SEVERITY_VALUES = ['mild', 'moderate', 'severe'] as const;
const CONDITION_STATUS_VALUES = ['active', 'controlled', 'remission'] as const;
const ALLERGY_STATUS_MODES = ['not_evaluated', 'no_known', 'has_allergies'] as const;

export type AllergyStatusMode = (typeof ALLERGY_STATUS_MODES)[number];

const MIN_CLINICAL_YEAR = 1900;

// Calcula o ano corrente no momento da validação (evita defasagem na virada de ano em abas abertas)
const optionalYearStringField = z
    .string()
    .trim()
    .superRefine((raw, ctx) => {
        if (raw === '') return;
        const currentYear = getCurrentClinicYear();
        const isValid =
            /^\d{4}$/.test(raw) && Number(raw) >= MIN_CLINICAL_YEAR && Number(raw) <= currentYear;

        if (!isValid) {
            ctx.addIssue({
                code: 'custom',
                message: `Informe um ano válido entre ${MIN_CLINICAL_YEAR} e ${currentYear} ou deixe em branco.`,
            });
        }
    });

export const clinicalAllergyFormSchema = z.object({
    // Validação de mínimo 2 caracteres é aplicada condicionalmente em superRefine apenas quando allergyStatus === 'has_allergies'
    substance: z.string().trim().max(120, 'Máximo de 120 caracteres.'),
    category: z.enum(ALLERGY_CATEGORY_VALUES),
    reaction: z.string().trim().max(200, 'Máximo de 200 caracteres.'),
    severity: z.enum(ALLERGY_SEVERITY_VALUES),
});

export const clinicalConditionFormSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, 'Informe a condição crônica (mínimo 2 caracteres).')
        .max(150, 'Máximo de 150 caracteres.'),
    diagnosedYear: optionalYearStringField,
    status: z.enum(CONDITION_STATUS_VALUES),
    notes: z.string().trim().max(300, 'Máximo de 300 caracteres.'),
});

export const clinicalMedicationFormSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, 'Informe o nome do medicamento (mínimo 2 caracteres).')
        .max(150, 'Máximo de 150 caracteres.'),
    dosage: z.string().trim().max(80, 'Máximo de 80 caracteres.'),
    frequency: z.string().trim().max(100, 'Máximo de 100 caracteres.'),
    notes: z.string().trim().max(300, 'Máximo de 300 caracteres.'),
});

export const clinicalSurgeryFormSchema = z.object({
    procedure: z
        .string()
        .trim()
        .min(2, 'Informe o procedimento (mínimo 2 caracteres).')
        .max(160, 'Máximo de 160 caracteres.'),
    year: optionalYearStringField,
    notes: z.string().trim().max(300, 'Máximo de 300 caracteres.'),
});

export const clinicalProfileFormSchema = z
    .object({
        bloodType: z.enum(BLOOD_TYPE_FORM_VALUES),
        allergyStatus: z.enum(ALLERGY_STATUS_MODES),
        allergies: z.array(clinicalAllergyFormSchema).max(50, 'Limite máximo de 50 alergias.'),
        clinicalAlerts: z
            .string()
            .trim()
            .max(500, 'Os alertas clínicos devem ter no máximo 500 caracteres.'),

        chronicConditions: z
            .array(clinicalConditionFormSchema)
            .max(50, 'Limite máximo de 50 condições crônicas.'),
        continuousMedications: z
            .array(clinicalMedicationFormSchema)
            .max(60, 'Limite máximo de 60 medicamentos contínuos.'),
        pastSurgeries: z
            .array(clinicalSurgeryFormSchema)
            .max(50, 'Limite máximo de 50 cirurgias ou internações.'),
        familyHistory: z
            .string()
            .trim()
            .max(1000, 'O histórico familiar deve ter no máximo 1000 caracteres.'),

        smokingStatus: z.enum(SMOKING_STATUS_FORM_VALUES),
        alcoholUse: z.enum(ALCOHOL_USE_FORM_VALUES),
        physicalActivity: z.enum(PHYSICAL_ACTIVITY_FORM_VALUES),

        generalClinicalNotes: z
            .string()
            .trim()
            .max(2000, 'As observações clínicas gerais devem ter no máximo 2000 caracteres.'),
    })
    .superRefine((data, ctx) => {
        if (data.allergyStatus !== 'has_allergies') {
            return;
        }

        if (data.allergies.length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['allergies'],
                message: 'Adicione ao menos uma alergia conhecida ou altere o status acima.',
            });
            return;
        }

        data.allergies.forEach((item, index) => {
            if (item.substance.trim().length < 2) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['allergies', index, 'substance'],
                    message: 'Informe a substância (mínimo 2 caracteres).',
                });
            }
        });
    });

export type ClinicalProfileFormValues = z.infer<typeof clinicalProfileFormSchema>;

export function buildClinicalProfileFormValues(
    profile?: ApiPatientClinicalProfile | null,
): ClinicalProfileFormValues {
    if (!profile) {
        return {
            bloodType: '',
            allergyStatus: 'not_evaluated',
            allergies: [],
            clinicalAlerts: '',
            chronicConditions: [],
            continuousMedications: [],
            pastSurgeries: [],
            familyHistory: '',
            smokingStatus: '',
            alcoholUse: '',
            physicalActivity: '',
            generalClinicalNotes: '',
        };
    }

    const allergyStatus: AllergyStatusMode =
        profile.hasKnownAllergies === true
            ? 'has_allergies'
            : profile.hasKnownAllergies === false
              ? 'no_known'
              : 'not_evaluated';

    return {
        bloodType: profile.bloodType ?? '',
        allergyStatus,
        allergies: profile.allergies.map((item) => ({
            substance: item.substance,
            category: item.category,
            reaction: item.reaction ?? '',
            severity: item.severity,
        })),
        clinicalAlerts: profile.clinicalAlerts ?? '',
        chronicConditions: profile.chronicConditions.map((item) => ({
            name: item.name,
            diagnosedYear: item.diagnosedYear !== null ? String(item.diagnosedYear) : '',
            status: item.status,
            notes: item.notes ?? '',
        })),
        continuousMedications: profile.continuousMedications.map((item) => ({
            name: item.name,
            dosage: item.dosage ?? '',
            frequency: item.frequency ?? '',
            notes: item.notes ?? '',
        })),
        pastSurgeries: profile.pastSurgeries.map((item) => ({
            procedure: item.procedure,
            year: item.year !== null ? String(item.year) : '',
            notes: item.notes ?? '',
        })),
        familyHistory: profile.familyHistory ?? '',
        smokingStatus: profile.smokingStatus ?? '',
        alcoholUse: profile.alcoholUse ?? '',
        physicalActivity: profile.physicalActivity ?? '',
        generalClinicalNotes: profile.generalClinicalNotes ?? '',
    };
}

function toNullableString(value: string): string | null {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function toNullableYear(value: string): number | null {
    const trimmed = value.trim();
    return trimmed.length === 4 ? Number(trimmed) : null;
}

export function toClinicalProfileApiPayload(
    values: ClinicalProfileFormValues,
    existingProfile?: ApiPatientClinicalProfile | null,
): UpsertPatientClinicalProfilePayload {
    const hasKnownAllergies =
        values.allergyStatus === 'has_allergies'
            ? true
            : values.allergyStatus === 'no_known'
              ? false
              : null;

    return {
        expectedUpdatedAt: existingProfile?.exists ? existingProfile.updatedAt : null,
        bloodType: values.bloodType === '' ? null : (values.bloodType as ApiPatientBloodType),
        hasKnownAllergies,
        allergies:
            hasKnownAllergies === true
                ? values.allergies.map((item) => ({
                      substance: item.substance.trim(),
                      category: item.category,
                      reaction: toNullableString(item.reaction),
                      severity: item.severity,
                  }))
                : [],
        clinicalAlerts: toNullableString(values.clinicalAlerts),
        chronicConditions: values.chronicConditions.map((item) => ({
            name: item.name.trim(),
            diagnosedYear: toNullableYear(item.diagnosedYear),
            status: item.status,
            notes: toNullableString(item.notes),
        })),
        continuousMedications: values.continuousMedications.map((item) => ({
            name: item.name.trim(),
            dosage: toNullableString(item.dosage),
            frequency: toNullableString(item.frequency),
            notes: toNullableString(item.notes),
        })),
        pastSurgeries: values.pastSurgeries.map((item) => ({
            procedure: item.procedure.trim(),
            year: toNullableYear(item.year),
            notes: toNullableString(item.notes),
        })),
        familyHistory: toNullableString(values.familyHistory),
        smokingStatus:
            values.smokingStatus === '' ? null : (values.smokingStatus as ApiPatientSmokingStatus),
        alcoholUse: values.alcoholUse === '' ? null : (values.alcoholUse as ApiPatientAlcoholUse),
        physicalActivity:
            values.physicalActivity === ''
                ? null
                : (values.physicalActivity as ApiPatientPhysicalActivity),
        generalClinicalNotes: toNullableString(values.generalClinicalNotes),
    };
}
