import { z } from 'zod';
import { apiDocumentSignatureSchema } from './documentSignatureSchemas';

const patientDocumentTypeSchema = z.enum([
    'medical_certificate',
    'prescription',
    'attendance_declaration',
    'companion_declaration',
]);

const medicalCertificatePayloadSchema = z.object({
    purpose: z.enum(['work_leave', 'school_leave', 'physical_activity', 'other']),
    daysOff: z.number().nullable(),
    startDate: z.string(),
    cidCode: z.string().nullable(),
    includeCid: z.boolean(),
    observations: z.string().nullable(),
});

const prescriptionItemResponseSchema = z.object({
    medication: z.string(),
    dosage: z.string(),
    route: z.string().nullable(),
    frequency: z.string(),
    duration: z.string(),
    quantity: z.string().nullable(),
    instructions: z.string().nullable(),
});

const prescriptionPayloadSchema = z.object({
    prescriptionKind: z.enum(['simple', 'special_control']),
    items: z.array(prescriptionItemResponseSchema),
    generalInstructions: z.string().nullable(),
});

const attendanceDeclarationPayloadSchema = z.object({
    attendanceDate: z.string(),
    arrivalTime: z.string(),
    departureTime: z.string(),
    reason: z.string().nullable(),
    observations: z.string().nullable(),
});

const companionDeclarationPayloadSchema = z.object({
    companionName: z.string(),
    companionCpf: z.string().nullable(),
    companionRelationship: z.string().nullable(),
    attendanceDate: z.string(),
    arrivalTime: z.string(),
    departureTime: z.string(),
    observations: z.string().nullable(),
});

export const apiPatientDocumentSchema = z.object({
    id: z.string(),
    patientId: z.string(),
    type: patientDocumentTypeSchema,
    title: z.string(),
    issuedAt: z.string(),
    professional: z.object({
        id: z.string().nullable(),
        name: z.string(),
        council: z.string().nullable(),
    }),
    department: z
        .object({
            id: z.string().nullable(),
            name: z.string().nullable(),
        })
        .nullable(),
    payload: z.union([
        medicalCertificatePayloadSchema,
        prescriptionPayloadSchema,
        attendanceDeclarationPayloadSchema,
        companionDeclarationPayloadSchema,
    ]),
    updatedBy: z
        .object({
            id: z.string().nullable(),
            name: z.string(),
        })
        .nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    signature: apiDocumentSignatureSchema
        .nullable()
        .optional()
        .transform((value) => value ?? null),
});

export const patientDocumentsListResponseSchema = z.object({
    documents: z.array(apiPatientDocumentSchema),
    meta: z.object({
        total: z.number(),
        page: z.number().optional(),
        limit: z.number().optional(),
        totalPages: z.number().optional(),
        countsByType: z.object({
            medical_certificate: z.number(),
            prescription: z.number(),
            attendance_declaration: z.number(),
            companion_declaration: z.number(),
        }),
    }),
});

export const patientDocumentSingleResponseSchema = z.object({
    document: apiPatientDocumentSchema,
});

export const savedPrescriptionMedicationSchema = z.object({
    id: z.string(),
    medication: z.string(),
    dosage: z.string(),
    route: z.string().nullable(),
    frequency: z.string(),
    duration: z.string(),
    quantity: z.string().nullable(),
    instructions: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const prescriptionMedicationsListResponseSchema = z.object({
    medications: z.array(savedPrescriptionMedicationSchema),
    meta: z.object({
        page: z.number(),
        limit: z.number(),
        total: z.number(),
        totalPages: z.number(),
    }),
});

export const prescriptionMedicationResponseSchema = z.object({
    medication: savedPrescriptionMedicationSchema,
});

const CID10_REGEX = /^[A-Z]\d{2}(?:\.\d{1,2})?$/i;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const prescriptionItemFormSchema = z.object({
    medication: z
        .string()
        .trim()
        .min(2, 'Informe o nome do medicamento.')
        .max(200, 'Máximo de 200 caracteres.'),
    dosage: z.string().trim().min(1, 'Informe a dosagem.').max(120, 'Máximo de 120 caracteres.'),
    route: z.string().trim().max(80, 'Máximo de 80 caracteres.'),
    frequency: z
        .string()
        .trim()
        .min(1, 'Informe a posologia.')
        .max(160, 'Máximo de 160 caracteres.'),
    duration: z.string().trim().min(1, 'Informe a duração.').max(120, 'Máximo de 120 caracteres.'),
    quantity: z.string().trim().max(80, 'Máximo de 80 caracteres.'),
    instructions: z.string().trim().max(500, 'Máximo de 500 caracteres.'),
});

const commonFormFields = {
    title: z.string().trim().max(200, 'O título deve ter no máximo 200 caracteres.'),
    issuedAtLocal: z.string().min(1, 'Informe a data e hora de emissão.'),
    departmentId: z.string(),
};

export const patientDocumentFormSchema = z
    .discriminatedUnion('type', [
        z.object({
            type: z.literal('medical_certificate'),
            ...commonFormFields,
            purpose: z.enum(['work_leave', 'school_leave', 'physical_activity', 'other']),
            daysOff: z.string().trim(),
            startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de início.'),
            cidCode: z.string().trim(),
            includeCid: z.boolean(),
            observations: z.string().trim().max(1500, 'Máximo de 1500 caracteres.'),
        }),
        z.object({
            type: z.literal('prescription'),
            ...commonFormFields,
            prescriptionKind: z.enum(['simple', 'special_control']),
            items: z
                .array(prescriptionItemFormSchema)
                .min(1, 'Adicione pelo menos um medicamento à receita.')
                .max(30, 'Máximo de 30 medicamentos por receita.'),
            generalInstructions: z.string().trim().max(2000, 'Máximo de 2000 caracteres.'),
        }),
        z.object({
            type: z.literal('attendance_declaration'),
            ...commonFormFields,
            attendanceDate: z
                .string()
                .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do comparecimento.'),
            arrivalTime: z.string().regex(TIME_HHMM_REGEX, 'Informe o horário de entrada (HH:mm).'),
            departureTime: z.string().regex(TIME_HHMM_REGEX, 'Informe o horário de saída (HH:mm).'),
            reason: z.string().trim().max(200, 'Máximo de 200 caracteres.'),
            observations: z.string().trim().max(1500, 'Máximo de 1500 caracteres.'),
        }),
        z.object({
            type: z.literal('companion_declaration'),
            ...commonFormFields,
            companionName: z
                .string()
                .trim()
                .min(2, 'Informe o nome completo do acompanhante.')
                .max(180, 'Máximo de 180 caracteres.'),
            companionCpf: z.string().trim(),
            companionRelationship: z.string().trim().max(80, 'Máximo de 80 caracteres.'),
            attendanceDate: z
                .string()
                .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do acompanhamento.'),
            arrivalTime: z.string().regex(TIME_HHMM_REGEX, 'Informe o horário de entrada (HH:mm).'),
            departureTime: z.string().regex(TIME_HHMM_REGEX, 'Informe o horário de saída (HH:mm).'),
            observations: z.string().trim().max(1500, 'Máximo de 1500 caracteres.'),
        }),
    ])
    .superRefine((data, ctx) => {
        if (data.type === 'medical_certificate') {
            if (data.daysOff !== '') {
                const parsed = /^\d+$/.test(data.daysOff) ? Number(data.daysOff) : NaN;
                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        path: ['daysOff'],
                        message: 'Informe um número inteiro de 1 a 365 dias.',
                    });
                }
            }
            if (data.cidCode !== '' && !CID10_REGEX.test(data.cidCode)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['cidCode'],
                    message: 'Informe um código CID-10 válido (ex.: A09 ou J06.9).',
                });
            }
            if (data.includeCid && data.cidCode === '') {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['cidCode'],
                    message: 'Informe o código CID-10 para incluí-lo no atestado.',
                });
            }
        }
        if (data.type === 'attendance_declaration' || data.type === 'companion_declaration') {
            if (
                TIME_HHMM_REGEX.test(data.arrivalTime) &&
                TIME_HHMM_REGEX.test(data.departureTime) &&
                data.departureTime < data.arrivalTime
            ) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['departureTime'],
                    message: 'O horário de saída deve ser igual ou posterior à entrada.',
                });
            }
        }
        if (data.type === 'companion_declaration' && data.companionCpf !== '') {
            const digits = data.companionCpf.replace(/\D/g, '');
            if (digits.length !== 11) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['companionCpf'],
                    message: 'Informe um CPF completo com 11 dígitos ou deixe em branco.',
                });
            }
        }
    });

export type PatientDocumentFormValues = z.infer<typeof patientDocumentFormSchema>;
