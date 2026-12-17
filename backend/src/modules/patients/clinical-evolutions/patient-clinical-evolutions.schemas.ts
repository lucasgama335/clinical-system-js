import z from 'zod';
import { createQueryDateSchema, parseStrictIsoTimestamp } from '../registration/patients.schemas';
import { decodePatientClinicalEvolutionCursor } from './patient-clinical-evolution-cursor';
export const PATIENT_CONSULTATION_TYPE_VALUES = ['consultation', 'follow_up', 'evaluation', 'procedure', 'exam', 'overbooking', 'authorized_follow_up'] as const;
const MIN_OCCURRED_AT_MS = Date.UTC(1900, 0, 1);
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;
const CID10_REGEX = /^[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?$/;
const STRICT_INT_STRING_REGEX = /^-?\d+$/;
const STRICT_FLOAT_STRING_REGEX = /^-?\d+(?:[.,]\d+)?$/;
const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};
const optionalNullableTrimmed = (maxLength: number, maxMessage: string) =>
    z.preprocess(emptyStringToNull, z.union([z.string().trim().max(maxLength, maxMessage), z.null()]).optional());
// Evita coerção silenciosa de booleanos/arrays (ex.: true -> 1 em z.coerce.number)
const baseOptionalNullableIntInRange = (min: number, max: number, label: string) =>
    z.preprocess(
        (val) => {
            if (val === undefined) {
                return undefined;
            }
            if (val === null) {
                return null;
            }
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (trimmed === '') {
                    return null;
                }
                return STRICT_INT_STRING_REGEX.test(trimmed) ? Number(trimmed) : val;
            }
            return val;
        },
        z.union([
            z.null(),
            z
                .number({ error: `${label} deve ser um número inteiro válido.` })
                .int(`${label} deve ser um número inteiro.`)
                .min(min, `${label} deve ser no mínimo ${min}.`)
                .max(max, `${label} deve ser no máximo ${max}.`),
        ]),
    );
const optionalNullableIntInRange = (min: number, max: number, label: string) => baseOptionalNullableIntInRange(min, max, label).default(null);
const baseOptionalNullableFloatInRange = (min: number, max: number, label: string) =>
    z.preprocess(
        (val) => {
            if (val === undefined) {
                return undefined;
            }
            if (val === null) {
                return null;
            }
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (trimmed === '') {
                    return null;
                }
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
    );
const optionalNullableFloatInRange = (min: number, max: number, label: string) => baseOptionalNullableFloatInRange(min, max, label).default(null);
const requiredExpectedUpdatedAtSchema = z.union(
    [
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'expectedUpdatedAt deve ser uma data ISO 8601 válida.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ],
    {
        error: 'Informe expectedUpdatedAt com a data ISO 8601 da versão atual da evolução.',
    },
);
const occurredAtSchema = z
    .union([
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'Informe uma data e hora válidas para o atendimento.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ])
    .refine((date) => !Number.isNaN(date.getTime()) && date.getTime() >= MIN_OCCURRED_AT_MS, 'A data do atendimento deve ser posterior a 01/01/1900.')
    .refine((date) => date.getTime() <= Date.now() + MAX_FUTURE_CLOCK_SKEW_MS, 'A data e hora do atendimento não podem ser futuras.');
export const patientEvolutionDiagnosisSchema = z.object({
    code: z.string({ error: 'Informe o código CID-10.' }).trim().toUpperCase().regex(CID10_REGEX, 'Informe um código CID-10 válido (ex.: J06.9, I10, E11.9).'),
    description: z
        .string({ error: 'Informe a descrição do diagnóstico.' })
        .trim()
        .min(2, 'A descrição do diagnóstico deve ter no mínimo 2 caracteres.')
        .max(200, 'A descrição do diagnóstico deve ter no máximo 200 caracteres.'),
    isPrimary: z.boolean().default(false),
});
export const patientEvolutionDiagnosesArraySchema = z
    .array(patientEvolutionDiagnosisSchema)
    .max(10, 'Limite máximo de 10 diagnósticos (CID-10) por evolução.')
    .superRefine((items, ctx) => {
        const seenCodes = new Set<string>();
        let primaryCount = 0;
        items.forEach((item, index) => {
            if (seenCodes.has(item.code)) {
                ctx.addIssue({
                    code: 'custom',
                    path: [index, 'code'],
                    message: `O código CID-10 ${item.code} foi informado em duplicidade.`,
                });
            }
            seenCodes.add(item.code);
            if (item.isPrimary) {
                primaryCount += 1;
            }
        });
        if (primaryCount > 1) {
            ctx.addIssue({
                code: 'custom',
                message: 'Selecione no máximo um diagnóstico como principal.',
            });
        }
    });
export const patientVitalSignsSchema = z
    .object({
        systolicBp: optionalNullableIntInRange(40, 300, 'Pressão arterial sistólica'),
        diastolicBp: optionalNullableIntInRange(20, 200, 'Pressão arterial diastólica'),
        heartRate: optionalNullableIntInRange(20, 300, 'Frequência cardíaca'),
        respiratoryRate: optionalNullableIntInRange(4, 80, 'Frequência respiratória'),
        temperatureCelsius: optionalNullableFloatInRange(30, 45, 'Temperatura axilar'),
        oxygenSaturation: optionalNullableIntInRange(40, 100, 'Saturação de oxigênio (SpO2)'),
        weightKg: optionalNullableFloatInRange(0.3, 500, 'Peso'),
        heightCm: optionalNullableFloatInRange(20, 260, 'Altura'),
        capillaryGlucoseMgDl: optionalNullableIntInRange(10, 1500, 'Glicemia capilar'),
    })
    .superRefine((data, ctx) => {
        if (data.systolicBp !== null && data.diastolicBp !== null && data.diastolicBp >= data.systolicBp) {
            ctx.addIssue({
                code: 'custom',
                path: ['diastolicBp'],
                message: 'A pressão diastólica deve ser menor que a pressão sistólica.',
            });
        }
    });
export const patchPatientVitalSignsSchema = z
    .object({
        systolicBp: baseOptionalNullableIntInRange(40, 300, 'Pressão arterial sistólica').optional(),
        diastolicBp: baseOptionalNullableIntInRange(20, 200, 'Pressão arterial diastólica').optional(),
        heartRate: baseOptionalNullableIntInRange(20, 300, 'Frequência cardíaca').optional(),
        respiratoryRate: baseOptionalNullableIntInRange(4, 80, 'Frequência respiratória').optional(),
        temperatureCelsius: baseOptionalNullableFloatInRange(30, 45, 'Temperatura axilar').optional(),
        oxygenSaturation: baseOptionalNullableIntInRange(40, 100, 'Saturação de oxigênio (SpO2)').optional(),
        weightKg: baseOptionalNullableFloatInRange(0.3, 500, 'Peso').optional(),
        heightCm: baseOptionalNullableFloatInRange(20, 260, 'Altura').optional(),
        capillaryGlucoseMgDl: baseOptionalNullableIntInRange(10, 1500, 'Glicemia capilar').optional(),
    })
    .superRefine((data, ctx) => {
        if (typeof data.systolicBp === 'number' && typeof data.diastolicBp === 'number' && data.diastolicBp >= data.systolicBp) {
            ctx.addIssue({
                code: 'custom',
                path: ['diastolicBp'],
                message: 'A pressão diastólica deve ser menor que a pressão sistólica.',
            });
        }
    });
const optionalNullableDepartmentIdSchema = z.preprocess(emptyStringToNull, z.union([z.uuid('O ID do departamento informado não é um UUID válido.'), z.null()]).optional());
const requiredSoapSectionSchema = (label: string) =>
    z
        .string({ error: `O campo "${label}" é obrigatório.` })
        .trim()
        .min(3, `O campo "${label}" deve ter no mínimo 3 caracteres.`)
        .max(5000, `O campo "${label}" deve ter no máximo 5000 caracteres.`);
const optionalNullableSoapSectionSchema = (label: string) =>
    z.preprocess(
        emptyStringToNull,
        z
            .union([
                z
                    .string()
                    .trim()
                    .min(2, `O campo "${label}" deve ter no mínimo 2 caracteres quando preenchido.`)
                    .max(5000, `O campo "${label}" deve ter no máximo 5000 caracteres.`),
                z.null(),
            ])
            .optional(),
    );
export const patientClinicalEvolutionParamsSchema = z.object({
    id: z.uuid('O ID do paciente não é um UUID válido.'),
    evolutionId: z.uuid('O ID da evolução clínica não é um UUID válido.'),
});
export const createPatientClinicalEvolutionSchema = z.object({
    consultationType: z
        .enum(PATIENT_CONSULTATION_TYPE_VALUES, {
            message: 'Tipo de atendimento inválido. Use consultation, follow_up, evaluation, procedure, exam, overbooking ou authorized_follow_up.',
        })
        .default('consultation'),
    departmentId: optionalNullableDepartmentIdSchema.default(null),
    occurredAt: occurredAtSchema.optional(),
    chiefComplaint: optionalNullableTrimmed(200, 'A queixa principal deve ter no máximo 200 caracteres.').default(null),
    subjective: requiredSoapSectionSchema('Subjetivo (S)'),
    objective: optionalNullableSoapSectionSchema('Objetivo (O)').default(null),
    assessment: requiredSoapSectionSchema('Avaliação (A)'),
    plan: requiredSoapSectionSchema('Plano (P)'),
    diagnoses: patientEvolutionDiagnosesArraySchema.default([]),
    vitalSigns: z.union([patientVitalSignsSchema, z.null()]).optional().default(null),
});
export const updatePatientClinicalEvolutionSchema = z
    .object({
        expectedUpdatedAt: requiredExpectedUpdatedAtSchema,
        consultationType: z
            .enum(PATIENT_CONSULTATION_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido. Use consultation, follow_up, evaluation, procedure, exam, overbooking ou authorized_follow_up.',
            })
            .optional(),
        departmentId: optionalNullableDepartmentIdSchema,
        occurredAt: occurredAtSchema.optional(),
        chiefComplaint: optionalNullableTrimmed(200, 'A queixa principal deve ter no máximo 200 caracteres.'),
        subjective: requiredSoapSectionSchema('Subjetivo (S)').optional(),
        objective: optionalNullableSoapSectionSchema('Objetivo (O)'),
        assessment: requiredSoapSectionSchema('Avaliação (A)').optional(),
        plan: requiredSoapSectionSchema('Plano (P)').optional(),
        diagnoses: patientEvolutionDiagnosesArraySchema.optional(),
        vitalSigns: z.union([patchPatientVitalSignsSchema, z.null()]).optional(),
    })
    .refine((data) => Object.entries(data).some(([key, value]) => key !== 'expectedUpdatedAt' && value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });
export const patientClinicalEvolutionsListQuerySchema = z
    .object({
        limit: z.coerce
            .number()
            .int('O limite por página deve ser um número inteiro.')
            .min(1, 'O limite mínimo por página é 1.')
            .max(50, 'O limite máximo por página é 50.')
            .default(20),
        cursor: z
            .string()
            .trim()
            .min(1, 'Cursor de paginação inválido.')
            .max(512, 'Cursor de paginação inválido.')
            .refine((value) => decodePatientClinicalEvolutionCursor(value) !== null, {
                message: 'Cursor de paginação inválido.',
            })
            .optional(),
        consultationType: z
            .enum(PATIENT_CONSULTATION_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido. Use consultation, follow_up, evaluation, procedure, exam, overbooking ou authorized_follow_up.',
            })
            .optional(),
        departmentId: z.uuid('O ID do departamento informado não é um UUID válido.').optional(),
        authorId: z.uuid('O ID do profissional informado não é um UUID válido.').optional(),
        onlyMine: z
            .enum(['true', 'false'])
            .transform((val) => val === 'true')
            .optional(),
        search: z.string().trim().max(100, 'A busca deve ter no máximo 100 caracteres.').optional(),
        startDate: createQueryDateSchema('start', 'startDate'),
        endDate: createQueryDateSchema('end', 'endDate'),
    })
    .superRefine((data, ctx) => {
        if (data.startDate && data.endDate && data.startDate.getTime() > data.endDate.getTime()) {
            ctx.addIssue({
                code: 'custom',
                path: ['startDate'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
        }
    });
export const patientClinicalEvolutionsPrintQuerySchema = z.object({
    authorId: z.uuid('O ID do profissional informado não é um UUID válido.'),
});
export type CreatePatientClinicalEvolutionDTO = z.infer<typeof createPatientClinicalEvolutionSchema>;
export type UpdatePatientClinicalEvolutionDTO = z.infer<typeof updatePatientClinicalEvolutionSchema>;
export type PatientClinicalEvolutionsListQuery = z.infer<typeof patientClinicalEvolutionsListQuerySchema>;
export type PatientClinicalEvolutionsPrintQuery = z.infer<typeof patientClinicalEvolutionsPrintQuerySchema>;
