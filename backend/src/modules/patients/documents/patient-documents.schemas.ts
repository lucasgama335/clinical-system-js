import { isValidCpf, normalizeDigits } from '@/common/utils/cpf';
import z from 'zod';
import { parseIsoCalendarDate, parseStrictIsoTimestamp } from '../registration/patients.schemas';

export const PATIENT_DOCUMENT_TYPES = ['medical_certificate', 'prescription', 'attendance_declaration', 'companion_declaration'] as const;

export const MEDICAL_CERTIFICATE_PURPOSES = ['work_leave', 'school_leave', 'physical_activity', 'other'] as const;
export const PRESCRIPTION_KINDS = ['simple', 'special_control'] as const;

const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const CID10_REGEX = /^[A-Z]\d{2}(?:\.\d{1,2})?$/i;
const MIN_ISSUED_AT_MS = Date.UTC(1900, 0, 1);
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableTrimmed = (maxLength: number, maxMessage: string) =>
    z.preprocess(emptyStringToNull, z.union([z.string().trim().max(maxLength, maxMessage), z.null()]).optional()).transform((val) => val ?? null);

const isoDateField = (label: string) =>
    z
        .string({ error: `${label} é obrigatório.` })
        .trim()
        .refine((val) => parseIsoCalendarDate(val) !== null, `${label} deve estar no formato válido AAAA-MM-DD.`);

const timeHHmmField = (label: string) =>
    z
        .string({ error: `${label} é obrigatório.` })
        .trim()
        .regex(TIME_HHMM_REGEX, `${label} deve estar no formato HH:mm.`);

const optionalIssuedAtSchema = z
    .union([
        z.date(),
        z
            .string()
            .trim()
            .min(1)
            .refine((val) => parseStrictIsoTimestamp(val) !== null, 'Informe uma data e hora válidas para a emissão.')
            .transform((val) => parseStrictIsoTimestamp(val)!),
    ])
    .refine((date) => !Number.isNaN(date.getTime()) && date.getTime() >= MIN_ISSUED_AT_MS, 'A data de emissão deve ser posterior a 01/01/1900.')
    .refine((date) => date.getTime() <= Date.now() + MAX_FUTURE_CLOCK_SKEW_MS, 'A data de emissão não pode ser futura.')
    .optional();

const optionalNullableUuid = z.preprocess(emptyStringToNull, z.union([z.string().uuid('Departamento inválido.'), z.null()]).optional()).transform((val) => val ?? null);

const commonDocumentFields = {
    title: optionalNullableTrimmed(200, 'O título do documento deve ter no máximo 200 caracteres.'),
    issuedAt: optionalIssuedAtSchema,
    professionalCouncil: optionalNullableTrimmed(80, 'O registro profissional deve ter no máximo 80 caracteres.'),
    departmentId: optionalNullableUuid,
};

const optionalNullableCidSchema = z
    .preprocess(emptyStringToNull, z.union([z.string().trim().toUpperCase().regex(CID10_REGEX, 'Informe um código CID-10 válido (ex.: A09 ou J06.9).'), z.null()]).optional())
    .transform((val) => val ?? null);

const optionalNullableDaysOffSchema = z
    .preprocess(
        (val) => {
            if (val === undefined || val === null) return null;
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (trimmed === '') return null;
                return /^\d+$/.test(trimmed) ? Number(trimmed) : val;
            }
            return val;
        },
        z.union([
            z.null(),
            z
                .number({ error: 'Informe um número inteiro de dias.' })
                .int('Os dias de afastamento devem ser inteiros.')
                .min(1, 'O afastamento mínimo é de 1 dia.')
                .max(365, 'O afastamento máximo é de 365 dias.'),
        ]),
    )
    .default(null);

const optionalNullableCpfSchema = z
    .preprocess(emptyStringToNull, z.union([z.string().trim(), z.null()]).optional())
    .transform((val) => {
        if (val === null || val === undefined) return null;
        return normalizeDigits(val);
    })
    .refine((val) => val === null || (val.length === 11 && isValidCpf(val)), 'Informe um CPF válido para o acompanhante.')
    .default(null);

const medicalCertificatePayloadFields = {
    purpose: z.enum(MEDICAL_CERTIFICATE_PURPOSES, { error: 'Selecione a finalidade do atestado.' }),
    daysOff: optionalNullableDaysOffSchema,
    startDate: isoDateField('A data de início do atestado'),
    cidCode: optionalNullableCidSchema,
    includeCid: z.boolean().default(false),
    observations: optionalNullableTrimmed(1500, 'As observações do atestado devem ter no máximo 1500 caracteres.'),
};

export const prescriptionItemSchema = z.object({
    medication: z
        .string({ error: 'Informe o nome do medicamento.' })
        .trim()
        .min(2, 'O nome do medicamento deve ter pelo menos 2 caracteres.')
        .max(200, 'O nome do medicamento deve ter no máximo 200 caracteres.'),
    dosage: z.string({ error: 'Informe a dosagem/concentração.' }).trim().min(1, 'Informe a dosagem/concentração.').max(120, 'A dosagem deve ter no máximo 120 caracteres.'),
    route: optionalNullableTrimmed(80, 'A via de administração deve ter no máximo 80 caracteres.'),
    frequency: z.string({ error: 'Informe a posologia/frequência.' }).trim().min(1, 'Informe a posologia/frequência.').max(160, 'A posologia deve ter no máximo 160 caracteres.'),
    duration: z.string({ error: 'Informe a duração do uso.' }).trim().min(1, 'Informe a duração do uso.').max(120, 'A duração deve ter no máximo 120 caracteres.'),
    quantity: optionalNullableTrimmed(80, 'A quantidade deve ter no máximo 80 caracteres.'),
    instructions: optionalNullableTrimmed(500, 'As orientações do item devem ter no máximo 500 caracteres.'),
});

const prescriptionPayloadFields = {
    prescriptionKind: z.enum(PRESCRIPTION_KINDS, { error: 'Selecione o tipo de receituário.' }),
    items: z.array(prescriptionItemSchema).min(1, 'Adicione pelo menos um medicamento à receita.').max(30, 'Uma receita pode conter no máximo 30 medicamentos.'),
    generalInstructions: optionalNullableTrimmed(2000, 'As orientações gerais devem ter no máximo 2000 caracteres.'),
};

const attendanceDeclarationPayloadFields = {
    attendanceDate: isoDateField('A data do comparecimento'),
    arrivalTime: timeHHmmField('O horário de entrada'),
    departureTime: timeHHmmField('O horário de saída'),
    reason: optionalNullableTrimmed(200, 'O motivo do comparecimento deve ter no máximo 200 caracteres.'),
    observations: optionalNullableTrimmed(1500, 'As observações devem ter no máximo 1500 caracteres.'),
};

const companionDeclarationPayloadFields = {
    companionName: z
        .string({ error: 'Informe o nome completo do acompanhante.' })
        .trim()
        .min(2, 'O nome do acompanhante deve ter pelo menos 2 caracteres.')
        .max(180, 'O nome do acompanhante deve ter no máximo 180 caracteres.'),
    companionCpf: optionalNullableCpfSchema,
    companionRelationship: optionalNullableTrimmed(80, 'O vínculo/parentesco deve ter no máximo 80 caracteres.'),
    attendanceDate: isoDateField('A data do acompanhamento'),
    arrivalTime: timeHHmmField('O horário de entrada'),
    departureTime: timeHHmmField('O horário de saída'),
    observations: optionalNullableTrimmed(1500, 'As observações devem ter no máximo 1500 caracteres.'),
};

const documentUnionSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('medical_certificate'),
        ...commonDocumentFields,
        ...medicalCertificatePayloadFields,
    }),
    z.object({
        type: z.literal('prescription'),
        ...commonDocumentFields,
        ...prescriptionPayloadFields,
    }),
    z.object({
        type: z.literal('attendance_declaration'),
        ...commonDocumentFields,
        ...attendanceDeclarationPayloadFields,
    }),
    z.object({
        type: z.literal('companion_declaration'),
        ...commonDocumentFields,
        ...companionDeclarationPayloadFields,
    }),
]);

export const createPatientDocumentSchema = documentUnionSchema.superRefine((data, ctx) => {
    if (data.type === 'medical_certificate' && data.includeCid && !data.cidCode) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['cidCode'],
            message: 'Informe o código CID-10 quando optar por incluí-lo no atestado.',
        });
    }
    if ((data.type === 'attendance_declaration' || data.type === 'companion_declaration') && data.departureTime < data.arrivalTime) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['departureTime'],
            message: 'O horário de saída deve ser igual ou posterior ao horário de entrada.',
        });
    }
});

export const updatePatientDocumentSchema = z.intersection(
    createPatientDocumentSchema,
    z.object({
        expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
    }),
);

export const patientDocumentParamsSchema = z.object({
    id: z.string().uuid('ID de paciente inválido.'),
    documentId: z.string().uuid('ID de documento inválido.'),
});

export const patientDocumentsListQuerySchema = z.object({
    type: z.enum(PATIENT_DOCUMENT_TYPES).optional(),
    search: z
        .preprocess(emptyStringToNull, z.union([z.string().trim().max(120, 'A busca deve ter no máximo 120 caracteres.'), z.null()]).optional())
        .transform((val) => val ?? undefined),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type CreatePatientDocumentDTO = z.infer<typeof createPatientDocumentSchema>;
export type UpdatePatientDocumentDTO = z.infer<typeof updatePatientDocumentSchema>;
export type PatientDocumentsListQuery = z.infer<typeof patientDocumentsListQuerySchema>;
