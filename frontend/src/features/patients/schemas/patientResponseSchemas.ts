import { cursorPaginationMetaSchema, paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';
import { apiDocumentSignatureSchema } from './documentSignatureSchemas';
const biologicalSexSchema = z.enum(['male', 'female', 'intersex']);
const genderIdentitySchema = z.enum([
    'cisgender_man',
    'cisgender_woman',
    'transgender_man',
    'transgender_woman',
    'non_binary',
    'other',
    'not_disclosed',
]);
const maritalStatusSchema = z.enum([
    'single',
    'married',
    'common_law_marriage',
    'divorced',
    'widowed',
    'separated',
    'not_informed',
]);
const coverageTypeSchema = z.enum(['particular', 'convenio']);
export const apiPatientListItemSchema = z.object({
    id: z.string(),
    avatarUploadId: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    avatarUrl: z
        .string()
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    fullName: z.string(),
    socialName: z.string().nullable(),
    cpf: z.string(),
    birthDate: z.string(),
    biologicalSex: biologicalSexSchema,
    isIncapable: z.boolean(),
    phone: z.string(),
    email: z.string().nullable(),
    coverageType: coverageTypeSchema,
    insuranceName: z.string().nullable(),
    insuranceCardNumber: z.string().nullable(),
    insurancePlan: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});
export const apiPatientSchema = apiPatientListItemSchema.extend({
    rg: z
        .string()
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    genderIdentity: genderIdentitySchema.nullable(),
    genderIdentityOther: z.string().nullable(),
    maritalStatus: maritalStatusSchema.nullable(),
    emergencyContactName: z.string().nullable(),
    emergencyContactPhone: z.string().nullable(),
    zipCode: z.string().nullable(),
    street: z.string().nullable(),
    streetNumber: z.string().nullable(),
    neighborhood: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    occupation: z.string().nullable(),
    workplace: z.string().nullable(),
    administrativeNotes: z.string().nullable(),
    spouseName: z.string().nullable(),
    spouseCpf: z.string().nullable(),
    spouseBirthDate: z.string().nullable(),
    spousePhone: z.string().nullable(),
    legalGuardianName: z.string().nullable(),
    legalGuardianRelationship: z.string().nullable(),
    legalGuardianCpf: z.string().nullable(),
    legalGuardianBirthDate: z.string().nullable(),
    legalGuardianPhone: z.string().nullable(),
    whatsappOptIn: z.boolean().optional(),
    whatsappOptInAt: z.string().nullable().optional(),
    whatsappOptInSource: z.string().nullable().optional(),
    whatsappConsentVersion: z.string().nullable().optional(),
    whatsappOptOutAt: z.string().nullable().optional(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
});
export const paginatedPatientsResponseSchema = z.object({
    patients: z.array(apiPatientListItemSchema),
    meta: paginationMetaSchema.extend({
        visibilityScope: z.enum(['all', 'scoped']).optional(),
    }),
});
export const patientAccessResponseSchema = z.object({
    canAccess: z.boolean(),
    visibilityScope: z.enum(['all', 'scoped', 'none']),
    hasActiveGrants: z.boolean(),
    hasLinkedPatients: z.boolean(),
});
export const apiPatientAccessGrantSchema = z.object({
    id: z.string(),
    grantee: z.object({ id: z.string(), name: z.string() }),
    patient: z.object({ id: z.string(), name: z.string() }),
    expiresAt: z.string().nullable(),
    reason: z.string().nullable(),
    grantedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    createdAt: z.string(),
});
export const patientAccessGrantsListResponseSchema = z.object({
    grants: z.array(apiPatientAccessGrantSchema),
});
export const patientAccessGrantResponseSchema = z.object({
    grant: apiPatientAccessGrantSchema,
});
export const patientDetailResponseSchema = z.object({
    patient: apiPatientSchema,
});
export const apiPatientTimelineEventSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    category: z.enum([
        'registration',
        'appointment',
        'clinical',
        'document',
        'financial',
        'communication',
    ]),
    visibility: z.enum(['administrative', 'clinical']),
    action: z.string(),
    title: z.string(),
    summary: z.string().nullable(),
    entityType: z.string(),
    entityId: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()).nullable(),
    occurredAt: z.string(),
    createdAt: z.string(),
    actor: z.object({ id: z.string().nullable(), name: z.string() }).nullable(),
});
export const cursorPaginatedPatientTimelineResponseSchema = z.object({
    events: z.array(apiPatientTimelineEventSchema),
    meta: cursorPaginationMetaSchema.extend({
        canViewClinical: z.boolean(),
    }),
});
export const apiPatientClinicalProfileSchema = z.object({
    id: z.string().nullable(),
    patientId: z.string(),
    exists: z.boolean(),
    bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']).nullable(),
    hasKnownAllergies: z.boolean().nullable(),
    allergies: z.array(
        z.object({
            substance: z.string(),
            category: z.enum(['medication', 'food', 'environmental', 'latex', 'contrast', 'other']),
            reaction: z.string().nullable(),
            severity: z.enum(['mild', 'moderate', 'severe']),
        }),
    ),
    clinicalAlerts: z.string().nullable(),
    chronicConditions: z.array(
        z.object({
            name: z.string(),
            diagnosedYear: z.number().nullable(),
            status: z.enum(['active', 'controlled', 'remission']),
            notes: z.string().nullable(),
        }),
    ),
    continuousMedications: z.array(
        z.object({
            name: z.string(),
            dosage: z.string().nullable(),
            frequency: z.string().nullable(),
            notes: z.string().nullable(),
        }),
    ),
    pastSurgeries: z.array(
        z.object({
            procedure: z.string(),
            year: z.number().nullable(),
            notes: z.string().nullable(),
        }),
    ),
    familyHistory: z.string().nullable(),
    smokingStatus: z.enum(['never', 'former', 'current', 'not_informed']).nullable(),
    alcoholUse: z.enum(['none', 'occasional', 'regular', 'heavy', 'not_informed']).nullable(),
    physicalActivity: z
        .enum(['sedentary', 'light', 'moderate', 'active', 'not_informed'])
        .nullable(),
    generalClinicalNotes: z.string().nullable(),
    updatedById: z.string().nullable(),
    updatedByName: z.string().nullable(),
    createdAt: z.string().nullable(),
    updatedAt: z.string().nullable(),
});
export const patientClinicalProfileResponseSchema = z.object({
    clinicalProfile: apiPatientClinicalProfileSchema,
});
export const clinicalEvolutionDepartmentsResponseSchema = z.object({
    departments: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
        }),
    ),
});
export const apiPatientClinicalEvolutionAuthorSchema = z.object({
    id: z.string(),
    name: z.string(),
    evolutionsCount: z.number().int().nonnegative(),
});
export const patientClinicalEvolutionAuthorsResponseSchema = z.object({
    authors: z.array(apiPatientClinicalEvolutionAuthorSchema),
});
export const apiClinicalEvolutionGrantSchema = z.object({
    id: z.string(),
    scopeType: z.enum(['global', 'patient']),
    targetType: z.enum(['author', 'department']),
    grantee: z.object({ id: z.string(), name: z.string() }),
    patient: z.object({ id: z.string(), displayName: z.string() }).nullable(),
    targetAuthor: z.object({ id: z.string(), name: z.string() }).nullable(),
    targetDepartment: z.object({ id: z.string(), name: z.string() }).nullable(),
    expiresAt: z.string().nullable(),
    reason: z.string().nullable(),
    grantedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    createdAt: z.string(),
});
export const clinicalEvolutionGrantsListResponseSchema = z.object({
    grants: z.array(apiClinicalEvolutionGrantSchema),
});
export const clinicalEvolutionGrantResponseSchema = z.object({
    grant: apiClinicalEvolutionGrantSchema,
});
export const apiPatientClinicalEvolutionSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    consultationType: z.enum([
        'consultation',
        'follow_up',
        'evaluation',
        'procedure',
        'exam',
        'overbooking',
        'authorized_follow_up',
    ]),
    occurredAt: z.string(),
    chiefComplaint: z.string().nullable(),
    subjective: z.string(),
    objective: z.string().nullable(),
    assessment: z.string(),
    plan: z.string(),
    diagnoses: z.array(
        z.object({
            code: z.string(),
            description: z.string(),
            isPrimary: z.boolean(),
        }),
    ),
    vitalSigns: z
        .object({
            systolicBp: z.number().nullable(),
            diastolicBp: z.number().nullable(),
            heartRate: z.number().nullable(),
            respiratoryRate: z.number().nullable(),
            temperatureCelsius: z.number().nullable(),
            oxygenSaturation: z.number().nullable(),
            weightKg: z.number().nullable(),
            heightCm: z.number().nullable(),
            capillaryGlucoseMgDl: z.number().nullable(),
        })
        .nullable(),
    author: z.object({ id: z.string().nullable(), name: z.string() }).nullable(),
    department: z.object({ id: z.string().nullable(), name: z.string() }).nullable(),
    updatedBy: z.object({ id: z.string().nullable(), name: z.string() }).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    signature: apiDocumentSignatureSchema
        .nullable()
        .optional()
        .transform((value) => value ?? null),
});
export const cursorPaginatedPatientClinicalEvolutionsResponseSchema = z.object({
    evolutions: z.array(apiPatientClinicalEvolutionSchema),
    meta: cursorPaginationMetaSchema.extend({
        visibilityScope: z.enum(['none', 'own', 'department', 'all']),
        hasActiveGrants: z.boolean().optional(),
    }),
});
export const patientClinicalEvolutionResponseSchema = z.object({
    evolution: apiPatientClinicalEvolutionSchema,
});
export const patientClinicalEvolutionsPrintResponseSchema = z.object({
    evolutions: z.array(apiPatientClinicalEvolutionSchema),
    author: z.object({
        id: z.string(),
        name: z.string(),
    }),
    meta: z.object({
        total: z.number().int().nonnegative(),
        truncated: z.boolean(),
        visibilityScope: z.enum(['none', 'own', 'department', 'all']),
        hasActiveGrants: z.boolean(),
    }),
});
export const patientEvolutionAttendanceStatusSchema = z.object({
    isInProgress: z.boolean(),
    canCreateOutsideAttendance: z.boolean(),
    canCreateNow: z.boolean(),
});
export const improveClinicalEvolutionTextResponseSchema = z.object({
    improvedText: z.string().trim().min(1).max(5000),
});
export const clinicalEvolutionAiLimitSchema = z.object({
    limit: z.number().int().nonnegative(),
    windowSeconds: z.number().int().nonnegative(),
    used: z.number().int().nonnegative(),
    remaining: z.number().int().nonnegative(),
    resetAt: z.string().nullable(),
});
