import { z } from 'zod';
import type {
    ApiEvolutionDiagnosis,
    ApiPatientClinicalEvolution,
    ApiPatientVitalSigns,
    CreatePatientClinicalEvolutionPayload,
    UpdatePatientClinicalEvolutionPayload,
} from '../types';
import {
    fromDateTimeLocalInputValue,
    toDateTimeLocalInputValue,
} from '../utils/clinicalEvolutions';

const CONSULTATION_TYPE_VALUES = [
    'consultation',
    'follow_up',
    'evaluation',
    'procedure',
    'exam',
    'overbooking',
    'authorized_follow_up',
] as const;

const CID10_REGEX = /^[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?$/;
const MIN_OCCURRED_AT_MS = Date.UTC(1900, 0, 1);
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

function parseOptionalNumberString(raw: string): number | null {
    const normalized = raw.trim().replace(',', '.');
    if (normalized === '') return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

const optionalIntStringField = (min: number, max: number, label: string) =>
    z
        .string()
        .trim()
        .superRefine((raw, ctx) => {
            if (raw === '') return;
            const parsed = parseOptionalNumberString(raw);
            if (parsed === null || Number.isNaN(parsed) || !Number.isInteger(parsed)) {
                ctx.addIssue({
                    code: 'custom',
                    message: `${label} deve ser um número inteiro.`,
                });
                return;
            }
            if (parsed < min || parsed > max) {
                ctx.addIssue({
                    code: 'custom',
                    message: `${label} deve estar entre ${min} e ${max}.`,
                });
            }
        });

const optionalFloatStringField = (min: number, max: number, label: string) =>
    z
        .string()
        .trim()
        .superRefine((raw, ctx) => {
            if (raw === '') return;
            const parsed = parseOptionalNumberString(raw);
            if (parsed === null || Number.isNaN(parsed)) {
                ctx.addIssue({
                    code: 'custom',
                    message: `${label} deve ser um número válido.`,
                });
                return;
            }
            if (parsed < min || parsed > max) {
                ctx.addIssue({
                    code: 'custom',
                    message: `${label} deve estar entre ${min} e ${max}.`,
                });
            }
        });

export const evolutionDiagnosisFormSchema = z.object({
    code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(CID10_REGEX, 'Informe um CID-10 válido (ex.: J06.9, I10, E11.9).'),
    description: z
        .string()
        .trim()
        .min(2, 'Descreva o diagnóstico (mínimo 2 caracteres).')
        .max(200, 'Máximo de 200 caracteres.'),
    isPrimary: z.boolean(),
});

export const vitalSignsFormSchema = z
    .object({
        systolicBp: optionalIntStringField(40, 300, 'PA sistólica'),
        diastolicBp: optionalIntStringField(20, 200, 'PA diastólica'),
        heartRate: optionalIntStringField(20, 300, 'FC'),
        respiratoryRate: optionalIntStringField(4, 80, 'FR'),
        temperatureCelsius: optionalFloatStringField(30, 45, 'Temperatura'),
        oxygenSaturation: optionalIntStringField(40, 100, 'SpO₂'),
        weightKg: optionalFloatStringField(0.3, 500, 'Peso'),
        heightCm: optionalFloatStringField(20, 260, 'Altura'),
        capillaryGlucoseMgDl: optionalIntStringField(10, 1500, 'Glicemia capilar'),
    })
    .superRefine((data, ctx) => {
        const sys = parseOptionalNumberString(data.systolicBp);
        const dia = parseOptionalNumberString(data.diastolicBp);
        if (
            sys !== null &&
            dia !== null &&
            !Number.isNaN(sys) &&
            !Number.isNaN(dia) &&
            dia >= sys
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['diastolicBp'],
                message: 'A pressão diastólica deve ser menor que a sistólica.',
            });
        }
    });

export const clinicalEvolutionFormSchema = z
    .object({
        consultationType: z.enum(CONSULTATION_TYPE_VALUES),
        departmentId: z.string().trim(),
        occurredAt: z
            .string()
            .trim()
            .min(1, 'Informe a data e hora do atendimento.')
            .superRefine((raw, ctx) => {
                const parsed = new Date(raw);
                if (Number.isNaN(parsed.getTime())) {
                    ctx.addIssue({
                        code: 'custom',
                        message: 'Informe uma data e hora válidas.',
                    });
                    return;
                }
                if (parsed.getTime() < MIN_OCCURRED_AT_MS) {
                    ctx.addIssue({
                        code: 'custom',
                        message: 'A data do atendimento deve ser posterior a 01/01/1900.',
                    });
                    return;
                }
                if (parsed.getTime() > Date.now() + MAX_FUTURE_CLOCK_SKEW_MS) {
                    ctx.addIssue({
                        code: 'custom',
                        message: 'A data e hora do atendimento não podem ser futuras.',
                    });
                }
            }),
        chiefComplaint: z
            .string()
            .trim()
            .max(200, 'A queixa principal deve ter no máximo 200 caracteres.'),
        subjective: z
            .string()
            .trim()
            .min(3, 'Descreva o Subjetivo (S) com no mínimo 3 caracteres.')
            .max(5000, 'O campo Subjetivo (S) deve ter no máximo 5000 caracteres.'),
        objective: z
            .string()
            .trim()
            .refine(
                (val) => val === '' || val.length >= 2,
                'O campo Objetivo (O) deve ter no mínimo 2 caracteres ou ficar em branco.',
            )
            .refine(
                (val) => val.length <= 5000,
                'O campo Objetivo (O) deve ter no máximo 5000 caracteres.',
            ),
        assessment: z
            .string()
            .trim()
            .min(3, 'Descreva a Avaliação (A) com no mínimo 3 caracteres.')
            .max(5000, 'O campo Avaliação (A) deve ter no máximo 5000 caracteres.'),
        plan: z
            .string()
            .trim()
            .min(3, 'Descreva o Plano (P) com no mínimo 3 caracteres.')
            .max(5000, 'O campo Plano (P) deve ter no máximo 5000 caracteres.'),
        diagnoses: z
            .array(evolutionDiagnosisFormSchema)
            .max(10, 'Limite máximo de 10 diagnósticos (CID-10) por evolução.'),
        vitalSigns: vitalSignsFormSchema,
    })
    .superRefine((data, ctx) => {
        const seen = new Set<string>();
        let primaryCount = 0;
        data.diagnoses.forEach((item, index) => {
            const normalizedCode = item.code.trim().toUpperCase();
            if (seen.has(normalizedCode)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['diagnoses', index, 'code'],
                    message: `CID-10 ${normalizedCode} já adicionado.`,
                });
            }
            seen.add(normalizedCode);
            if (item.isPrimary) {
                primaryCount += 1;
            }
        });
        if (primaryCount > 1) {
            ctx.addIssue({
                code: 'custom',
                path: ['diagnoses'],
                message: 'Selecione no máximo um diagnóstico principal.',
            });
        }
    });

export type ClinicalEvolutionFormValues = z.infer<typeof clinicalEvolutionFormSchema>;

function numToStr(value: number | null | undefined): string {
    return value !== null && value !== undefined ? String(value) : '';
}

export function buildClinicalEvolutionFormValues(
    existing?: ApiPatientClinicalEvolution | null,
    defaultDepartmentId = '',
    fallbackOccurredAt = '',
): ClinicalEvolutionFormValues {
    if (!existing) {
        return {
            consultationType: 'consultation',
            departmentId: defaultDepartmentId,
            occurredAt: fallbackOccurredAt,
            chiefComplaint: '',
            subjective: '',
            objective: '',
            assessment: '',
            plan: '',
            diagnoses: [],
            vitalSigns: {
                systolicBp: '',
                diastolicBp: '',
                heartRate: '',
                respiratoryRate: '',
                temperatureCelsius: '',
                oxygenSaturation: '',
                weightKg: '',
                heightCm: '',
                capillaryGlucoseMgDl: '',
            },
        };
    }
    return {
        consultationType: existing.consultationType,
        departmentId: existing.department?.id ?? '',
        occurredAt: toDateTimeLocalInputValue(existing.occurredAt),
        chiefComplaint: existing.chiefComplaint ?? '',
        subjective: existing.subjective,
        objective: existing.objective ?? '',
        assessment: existing.assessment,
        plan: existing.plan,
        diagnoses: existing.diagnoses.map((d) => ({
            code: d.code,
            description: d.description,
            isPrimary: d.isPrimary,
        })),
        vitalSigns: {
            systolicBp: numToStr(existing.vitalSigns?.systolicBp),
            diastolicBp: numToStr(existing.vitalSigns?.diastolicBp),
            heartRate: numToStr(existing.vitalSigns?.heartRate),
            respiratoryRate: numToStr(existing.vitalSigns?.respiratoryRate),
            temperatureCelsius: numToStr(existing.vitalSigns?.temperatureCelsius),
            oxygenSaturation: numToStr(existing.vitalSigns?.oxygenSaturation),
            weightKg: numToStr(existing.vitalSigns?.weightKg),
            heightCm: numToStr(existing.vitalSigns?.heightCm),
            capillaryGlucoseMgDl: numToStr(existing.vitalSigns?.capillaryGlucoseMgDl),
        },
    };
}

function toNullableText(value: string): string | null {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function toNormalizedVitalSigns(
    formVitals: ClinicalEvolutionFormValues['vitalSigns'],
): ApiPatientVitalSigns | null {
    const vitals: ApiPatientVitalSigns = {
        systolicBp: parseOptionalNumberString(formVitals.systolicBp),
        diastolicBp: parseOptionalNumberString(formVitals.diastolicBp),
        heartRate: parseOptionalNumberString(formVitals.heartRate),
        respiratoryRate: parseOptionalNumberString(formVitals.respiratoryRate),
        temperatureCelsius: parseOptionalNumberString(formVitals.temperatureCelsius),
        oxygenSaturation: parseOptionalNumberString(formVitals.oxygenSaturation),
        weightKg: parseOptionalNumberString(formVitals.weightKg),
        heightCm: parseOptionalNumberString(formVitals.heightCm),
        capillaryGlucoseMgDl: parseOptionalNumberString(formVitals.capillaryGlucoseMgDl),
    };
    const hasAny = Object.values(vitals).some((val) => val !== null && !Number.isNaN(val));
    return hasAny ? vitals : null;
}

function toNormalizedDiagnoses(
    diagnoses: ClinicalEvolutionFormValues['diagnoses'],
): ApiEvolutionDiagnosis[] {
    return diagnoses.map((item) => ({
        code: item.code.trim().toUpperCase(),
        description: item.description.trim(),
        isPrimary: item.isPrimary,
    }));
}

export function toCreateClinicalEvolutionPayload(
    values: ClinicalEvolutionFormValues,
): CreatePatientClinicalEvolutionPayload {
    return {
        consultationType: values.consultationType,
        departmentId: toNullableText(values.departmentId),
        occurredAt: fromDateTimeLocalInputValue(values.occurredAt),
        chiefComplaint: toNullableText(values.chiefComplaint),
        subjective: values.subjective.trim(),
        objective: toNullableText(values.objective),
        assessment: values.assessment.trim(),
        plan: values.plan.trim(),
        diagnoses: toNormalizedDiagnoses(values.diagnoses),
        vitalSigns: toNormalizedVitalSigns(values.vitalSigns),
    };
}

function areVitalSignsEqual(
    a: ApiPatientVitalSigns | null,
    b: ApiPatientVitalSigns | null,
): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.systolicBp === b.systolicBp &&
        a.diastolicBp === b.diastolicBp &&
        a.heartRate === b.heartRate &&
        a.respiratoryRate === b.respiratoryRate &&
        a.temperatureCelsius === b.temperatureCelsius &&
        a.oxygenSaturation === b.oxygenSaturation &&
        a.weightKg === b.weightKg &&
        a.heightCm === b.heightCm &&
        a.capillaryGlucoseMgDl === b.capillaryGlucoseMgDl
    );
}

function areDiagnosesEqual(
    a: readonly ApiEvolutionDiagnosis[],
    b: readonly ApiEvolutionDiagnosis[],
): boolean {
    if (a.length !== b.length) return false;
    return a.every(
        (item, idx) =>
            item.code === b[idx].code &&
            item.description === b[idx].description &&
            item.isPrimary === b[idx].isPrimary,
    );
}

export function toUpdateClinicalEvolutionPayload(
    values: ClinicalEvolutionFormValues,
    existing: ApiPatientClinicalEvolution,
): UpdatePatientClinicalEvolutionPayload | null {
    const nextDepartmentId = toNullableText(values.departmentId);
    const nextChiefComplaint = toNullableText(values.chiefComplaint);
    const nextSubjective = values.subjective.trim();
    const nextObjective = toNullableText(values.objective);
    const nextAssessment = values.assessment.trim();
    const nextPlan = values.plan.trim();
    const nextDiagnoses = toNormalizedDiagnoses(values.diagnoses);
    const nextVitalSigns = toNormalizedVitalSigns(values.vitalSigns);

    const diff: Partial<CreatePatientClinicalEvolutionPayload> = {};
    let hasChanges = false;

    if (values.consultationType !== existing.consultationType) {
        diff.consultationType = values.consultationType;
        hasChanges = true;
    }
    if (nextDepartmentId !== (existing.department?.id ?? null)) {
        diff.departmentId = nextDepartmentId;
        hasChanges = true;
    }
    if (values.occurredAt.trim() !== toDateTimeLocalInputValue(existing.occurredAt)) {
        const nextIso = fromDateTimeLocalInputValue(values.occurredAt);
        if (nextIso) {
            diff.occurredAt = nextIso;
            hasChanges = true;
        }
    }
    if (nextChiefComplaint !== existing.chiefComplaint) {
        diff.chiefComplaint = nextChiefComplaint;
        hasChanges = true;
    }
    if (nextSubjective !== existing.subjective) {
        diff.subjective = nextSubjective;
        hasChanges = true;
    }
    if (nextObjective !== existing.objective) {
        diff.objective = nextObjective;
        hasChanges = true;
    }
    if (nextAssessment !== existing.assessment) {
        diff.assessment = nextAssessment;
        hasChanges = true;
    }
    if (nextPlan !== existing.plan) {
        diff.plan = nextPlan;
        hasChanges = true;
    }
    if (!areDiagnosesEqual(nextDiagnoses, existing.diagnoses)) {
        diff.diagnoses = nextDiagnoses;
        hasChanges = true;
    }
    if (!areVitalSignsEqual(nextVitalSigns, existing.vitalSigns)) {
        diff.vitalSigns = nextVitalSigns;
        hasChanges = true;
    }

    if (!hasChanges) {
        return null;
    }

    return {
        ...diff,
        expectedUpdatedAt: existing.updatedAt,
    };
}
