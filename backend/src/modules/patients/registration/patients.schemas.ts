import { createPaginationSchema, emailSchema } from '@/common/schemas/common.schemas';
import { capitalizeWords } from '@/common/utils/capitalize-words';
import { isValidCpf, normalizeDigits } from '@/common/utils/cpf';
import z from 'zod';

export const CLINIC_TIMEZONE = 'America/Sao_Paulo';
export const PATIENT_BIOLOGICAL_SEX_VALUES = ['male', 'female', 'intersex'] as const;
export const PATIENT_GENDER_IDENTITY_VALUES = ['cisgender_man', 'cisgender_woman', 'transgender_man', 'transgender_woman', 'non_binary', 'other', 'not_disclosed'] as const;
export const PATIENT_MARITAL_STATUS_VALUES = ['single', 'married', 'common_law_marriage', 'divorced', 'widowed', 'separated', 'not_informed'] as const;
export const PATIENT_COVERAGE_TYPE_VALUES = ['particular', 'convenio'] as const;
export const BRAZILIAN_UFS = [
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'MG',
    'PA',
    'PB',
    'PR',
    'PE',
    'PI',
    'RJ',
    'RN',
    'RS',
    'RO',
    'RR',
    'SC',
    'SP',
    'SE',
    'TO',
] as const;

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_ISO_TIMESTAMP_REGEX = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:?\d{2})$/;
const MIN_BIRTH_YEAR = 1900;
const MAX_SUPPORTED_YEAR = 9999;

export function parseStrictIsoTimestamp(value: string): Date | null {
    const trimmed = value.trim();
    const match = STRICT_ISO_TIMESTAMP_REGEX.exec(trimmed);
    if (!match) {
        return null;
    }
    const year = Number(match[1]);
    if (year < MIN_BIRTH_YEAR || year > MAX_SUPPORTED_YEAR) {
        return null;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
        return null;
    }
    return parsed;
}

export function parseIsoCalendarDate(value: string): { year: number; iso: string } | null {
    const match = ISO_DATE_REGEX.exec(value);
    if (!match) {
        return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_BIRTH_YEAR || year > MAX_SUPPORTED_YEAR) {
        return null;
    }
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (utcDate.getUTCFullYear() !== year || utcDate.getUTCMonth() !== month - 1 || utcDate.getUTCDate() !== day) {
        return null;
    }
    return { year, iso: value };
}

export function createQueryDateSchema(boundary: 'start' | 'end', label: string) {
    return z.preprocess(
        (val) => {
            if (val === undefined || val === null) {
                return undefined;
            }
            if (val instanceof Date) {
                return val;
            }
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (trimmed === '') {
                    return undefined;
                }
                const dateOnly = parseIsoCalendarDate(trimmed);
                if (dateOnly) {
                    const suffix = boundary === 'start' ? 'T00:00:00.000-03:00' : 'T23:59:59.999-03:00';
                    return new Date(`${dateOnly.iso}${suffix}`);
                }
                const timestamp = parseStrictIsoTimestamp(trimmed);
                return timestamp ?? val;
            }
            return val;
        },
        z
            .date({ error: `${label} deve ser uma data ISO 8601 válida.` })
            .refine((d) => {
                const y = d.getUTCFullYear();
                return !Number.isNaN(d.getTime()) && y >= MIN_BIRTH_YEAR && y <= MAX_SUPPORTED_YEAR;
            }, `${label} está fora do intervalo permitido.`)
            .optional(),
    );
}

function normalizePhoneDigits(raw: string): string {
    const trimmed = raw.trim();
    const digits = normalizeDigits(trimmed);
    if (trimmed.startsWith('+') && digits.startsWith('55') && digits.length >= 12 && digits.length <= 13) {
        return digits.slice(2);
    }
    return digits;
}

const clinicDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function getTodayClinicIsoDate(referenceDate: Date = new Date()): string {
    return clinicDateFormatter.format(referenceDate);
}

export const getTodayLocalIsoDate = getTodayClinicIsoDate;

export function calculateAgeFromIsoDate(birthDate: string, referenceDate: Date = new Date()): number | null {
    const normalized = birthDate.trim();
    const match = ISO_DATE_REGEX.exec(normalized);
    if (!match) {
        return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < MIN_BIRTH_YEAR) {
        return null;
    }
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
        return null;
    }
    const todayIso = getTodayClinicIsoDate(referenceDate);
    if (normalized > todayIso) {
        return null;
    }
    const [refYear, refMonth, refDay] = todayIso.split('-').map(Number);
    let age = refYear - year;
    const monthDiff = refMonth - month;
    if (monthDiff < 0 || (monthDiff === 0 && refDay < day)) {
        age -= 1;
    }
    return age >= 0 ? age : null;
}

export function isMinorFromIsoDate(birthDate: string, referenceDate: Date = new Date()): boolean {
    const age = calculateAgeFromIsoDate(birthDate, referenceDate);
    return age !== null && age < 18;
}

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableCapitalizedField = (maxLength: number, maxMessage: string) =>
    z.preprocess(
        emptyStringToNull,
        z
            .union([
                z
                    .string()
                    .transform((val) => capitalizeWords(val))
                    .pipe(z.string().max(maxLength, maxMessage)),
                z.null(),
            ])
            .optional(),
    );

const optionalNullableTrimmedField = (maxLength: number, maxMessage: string) =>
    z.preprocess(emptyStringToNull, z.union([z.string().trim().max(maxLength, maxMessage), z.null()]).optional());

const requiredCpfField = z
    .string({ error: 'O CPF é obrigatório.' })
    .trim()
    .regex(/^[0-9.\-\s]+$/, 'Informe um CPF válido.')
    .transform((val) => normalizeDigits(val))
    .refine((val) => isValidCpf(val), 'Informe um CPF válido.');

const optionalNullableCpfField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .regex(/^[0-9.\-\s]+$/, 'Informe um CPF válido.')
                .transform((val) => normalizeDigits(val))
                .refine((val) => isValidCpf(val), 'Informe um CPF válido.'),
            z.null(),
        ])
        .optional(),
);

const requiredBirthDateField = z
    .string({ error: 'A data de nascimento é obrigatória.' })
    .trim()
    .refine((val) => calculateAgeFromIsoDate(val) !== null, 'Informe uma data de nascimento válida e não futura (YYYY-MM-DD).');

const optionalNullableBirthDateField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .refine((val) => calculateAgeFromIsoDate(val) !== null, 'Informe uma data válida e não futura (YYYY-MM-DD).'),
            z.null(),
        ])
        .optional(),
);

const requiredPhoneField = z
    .string({ error: 'O telefone principal é obrigatório.' })
    .trim()
    .regex(/^[0-9+()\-\s]+$/, 'Formato de telefone inválido.')
    .transform((val) => normalizePhoneDigits(val))
    .refine((val) => val.length >= 8 && val.length <= 11, 'O telefone deve conter entre 8 e 11 dígitos (com DDD).');

const optionalNullablePhoneField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .regex(/^[0-9+()\-\s]+$/, 'Formato de telefone inválido.')
                .transform((val) => normalizePhoneDigits(val))
                .refine((val) => val.length >= 8 && val.length <= 11, 'O telefone deve conter entre 8 e 11 dígitos (com DDD).'),
            z.null(),
        ])
        .optional(),
);

const optionalNullableEmailField = z.preprocess(emptyStringToNull, z.union([emailSchema, z.null()]).optional());

const optionalNullableZipCodeField = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .regex(/^[0-9.\-\s]+$/, 'O CEP deve conter apenas dígitos.')
                .transform((val) => normalizeDigits(val))
                .refine((val) => val.length === 8, 'O CEP deve conter exatamente 8 dígitos.'),
            z.null(),
        ])
        .optional(),
);

const optionalNullableStateField = z.preprocess(
    (val) => (typeof val === 'string' ? (val.trim() === '' ? null : val.trim().toUpperCase()) : val),
    z.union([z.enum(BRAZILIAN_UFS, { message: 'UF inválida.' }), z.null()]).optional(),
);

const optionalNullableGenderIdentityField = z.preprocess(
    emptyStringToNull,
    z.union([z.enum(PATIENT_GENDER_IDENTITY_VALUES, { message: 'Identidade de gênero inválida.' }), z.null()]).optional(),
);

const optionalNullableMaritalStatusField = z.preprocess(
    emptyStringToNull,
    z.union([z.enum(PATIENT_MARITAL_STATUS_VALUES, { message: 'Estado civil inválido.' }), z.null()]).optional(),
);

const patientFullNameField = z
    .string({ error: 'O nome completo é obrigatório.' })
    .transform((val) => capitalizeWords(val))
    .pipe(z.string().min(3, 'O nome completo deve ter no mínimo 3 caracteres.').max(180, 'O nome completo deve ter no máximo 180 caracteres.'));

const basePatientFields = {
    fullName: patientFullNameField,
    socialName: optionalNullableCapitalizedField(180, 'O nome social deve ter no máximo 180 caracteres.'),
    cpf: requiredCpfField,
    rg: optionalNullableTrimmedField(20, 'O RG deve ter no máximo 20 caracteres.'),
    birthDate: requiredBirthDateField,
    biologicalSex: z.enum(PATIENT_BIOLOGICAL_SEX_VALUES, {
        message: 'Sexo biológico inválido. Valores aceitos: male, female, intersex.',
    }),
    genderIdentity: optionalNullableGenderIdentityField,
    genderIdentityOther: optionalNullableCapitalizedField(100, 'A especificação de identidade de gênero deve ter no máximo 100 caracteres.'),
    maritalStatus: optionalNullableMaritalStatusField,
    isIncapable: z.boolean().default(false),
    phone: requiredPhoneField,
    email: optionalNullableEmailField,
    emergencyContactName: optionalNullableCapitalizedField(180, 'O nome do contato de emergência deve ter no máximo 180 caracteres.'),
    emergencyContactPhone: optionalNullablePhoneField,
    zipCode: optionalNullableZipCodeField,
    street: optionalNullableCapitalizedField(200, 'O logradouro deve ter no máximo 200 caracteres.'),
    streetNumber: optionalNullableTrimmedField(20, 'O número deve ter no máximo 20 caracteres.'),
    neighborhood: optionalNullableCapitalizedField(120, 'O bairro deve ter no máximo 120 caracteres.'),
    city: optionalNullableCapitalizedField(120, 'A cidade deve ter no máximo 120 caracteres.'),
    state: optionalNullableStateField,
    coverageType: z
        .enum(PATIENT_COVERAGE_TYPE_VALUES, {
            message: 'Tipo de atendimento inválido. Valores aceitos: particular, convenio.',
        })
        .default('particular'),
    insuranceName: optionalNullableTrimmedField(150, 'O nome do convênio deve ter no máximo 150 caracteres.'),
    insuranceCardNumber: optionalNullableTrimmedField(80, 'O número da carteirinha deve ter no máximo 80 caracteres.'),
    insurancePlan: optionalNullableCapitalizedField(100, 'O plano do convênio deve ter no máximo 100 caracteres.'),
    occupation: optionalNullableCapitalizedField(120, 'A ocupação deve ter no máximo 120 caracteres.'),
    workplace: optionalNullableCapitalizedField(180, 'O local de trabalho deve ter no máximo 180 caracteres.'),
    administrativeNotes: optionalNullableTrimmedField(500, 'A observação administrativa deve ter no máximo 500 caracteres.'),
    spouseName: optionalNullableCapitalizedField(180, 'O nome do cônjuge deve ter no máximo 180 caracteres.'),
    spouseCpf: optionalNullableCpfField,
    spouseBirthDate: optionalNullableBirthDateField,
    spousePhone: optionalNullablePhoneField,
    legalGuardianName: optionalNullableCapitalizedField(180, 'O nome do responsável legal deve ter no máximo 180 caracteres.'),
    legalGuardianRelationship: optionalNullableCapitalizedField(80, 'O vínculo do responsável legal deve ter no máximo 80 caracteres.'),
    legalGuardianCpf: optionalNullableCpfField,
    legalGuardianBirthDate: optionalNullableBirthDateField,
    legalGuardianPhone: optionalNullablePhoneField,
    // Consentimento digital para comunicações (WhatsApp + e-mail de fallback).
    // No cadastro o consentimento é ativado automaticamente com a versão vigente do termo.
    whatsappOptIn: z.boolean().optional(),
    whatsappConsentVersion: z.string().trim().min(1, 'Informe a versão do termo de consentimento.').max(20, 'Versão do termo inválida.').optional(),
};

export const createPatientSchema = z.object(basePatientFields).superRefine((data, ctx) => {
    if (data.coverageType === 'convenio') {
        if (!data.insuranceName || data.insuranceName.length < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['insuranceName'],
                message: 'O nome do convênio é obrigatório para atendimentos por convênio.',
            });
        }
        if (!data.insuranceCardNumber || data.insuranceCardNumber.length < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['insuranceCardNumber'],
                message: 'O número da carteirinha ou do Cartão SUS é obrigatório para atendimentos por convênio.',
            });
        }
    }
    if (data.whatsappOptIn === false) {
        ctx.addIssue({
            code: 'custom',
            path: ['whatsappOptIn'],
            message: 'Todo paciente recém-cadastrado inicia com o consentimento de comunicações ativado.',
        });
    }
    const requiresGuardian = isMinorFromIsoDate(data.birthDate) || data.isIncapable;
    if (requiresGuardian) {
        if (!data.legalGuardianName || data.legalGuardianName.length < 3) {
            ctx.addIssue({
                code: 'custom',
                path: ['legalGuardianName'],
                message: 'O nome completo do responsável legal é obrigatório para menores de 18 anos ou pacientes incapazes.',
            });
        }
        if (!data.legalGuardianRelationship || data.legalGuardianRelationship.length < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['legalGuardianRelationship'],
                message: 'O vínculo/parentesco do responsável legal é obrigatório.',
            });
        }
        if (!data.legalGuardianPhone || data.legalGuardianPhone.length < 8) {
            ctx.addIssue({
                code: 'custom',
                path: ['legalGuardianPhone'],
                message: 'O telefone do responsável legal é obrigatório.',
            });
        }
    }
});

export const updatePatientSchema = z
    .object({
        expectedUpdatedAt: z
            .union(
                [
                    z.date(),
                    z
                        .string()
                        .trim()
                        .min(1)
                        .refine((val) => parseStrictIsoTimestamp(val) !== null, 'expectedUpdatedAt deve ser uma data ISO 8601 válida.')
                        .transform((val) => parseStrictIsoTimestamp(val)!),
                ],
                { error: 'expectedUpdatedAt deve ser uma data ISO 8601 válida.' },
            )
            .optional(),
        fullName: patientFullNameField.optional(),
        socialName: basePatientFields.socialName,
        cpf: requiredCpfField.optional(),
        rg: basePatientFields.rg,
        birthDate: requiredBirthDateField.optional(),
        biologicalSex: z
            .enum(PATIENT_BIOLOGICAL_SEX_VALUES, {
                message: 'Sexo biológico inválido. Valores aceitos: male, female, intersex.',
            })
            .optional(),
        genderIdentity: basePatientFields.genderIdentity,
        genderIdentityOther: basePatientFields.genderIdentityOther,
        maritalStatus: basePatientFields.maritalStatus,
        isIncapable: z.boolean().optional(),
        phone: requiredPhoneField.optional(),
        email: basePatientFields.email,
        emergencyContactName: basePatientFields.emergencyContactName,
        emergencyContactPhone: basePatientFields.emergencyContactPhone,
        zipCode: basePatientFields.zipCode,
        street: basePatientFields.street,
        streetNumber: basePatientFields.streetNumber,
        neighborhood: basePatientFields.neighborhood,
        city: basePatientFields.city,
        state: basePatientFields.state,
        coverageType: z
            .enum(PATIENT_COVERAGE_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido. Valores aceitos: particular, convenio.',
            })
            .optional(),
        insuranceName: basePatientFields.insuranceName,
        insuranceCardNumber: basePatientFields.insuranceCardNumber,
        insurancePlan: basePatientFields.insurancePlan,
        occupation: basePatientFields.occupation,
        workplace: basePatientFields.workplace,
        administrativeNotes: basePatientFields.administrativeNotes,
        spouseName: basePatientFields.spouseName,
        spouseCpf: basePatientFields.spouseCpf,
        spouseBirthDate: basePatientFields.spouseBirthDate,
        spousePhone: basePatientFields.spousePhone,
        legalGuardianName: basePatientFields.legalGuardianName,
        legalGuardianRelationship: basePatientFields.legalGuardianRelationship,
        legalGuardianCpf: basePatientFields.legalGuardianCpf,
        legalGuardianBirthDate: basePatientFields.legalGuardianBirthDate,
        legalGuardianPhone: basePatientFields.legalGuardianPhone,
        whatsappOptIn: basePatientFields.whatsappOptIn,
        whatsappConsentVersion: basePatientFields.whatsappConsentVersion,
    })
    .refine((data) => Object.entries(data).some(([key, value]) => key !== 'expectedUpdatedAt' && value !== undefined), {
        message: 'Nenhum campo foi enviado para atualização.',
    });

export const setPatientAvatarSchema = z
    .object({
        uploadId: z.uuid('O ID do upload informado não é um UUID válido.'),
    })
    .strict();

export const patientsListQuerySchema = createPaginationSchema(20, 50)
    .extend({
        search: z.string().trim().max(120, 'A busca deve ter no máximo 120 caracteres.').optional(),
        coverageType: z
            .enum(PATIENT_COVERAGE_TYPE_VALUES, {
                message: 'Tipo de atendimento inválido. Valores aceitos: particular, convenio.',
            })
            .optional(),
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

export type CreatePatientDTO = z.infer<typeof createPatientSchema>;
export type UpdatePatientDTO = z.infer<typeof updatePatientSchema>;
export type SetPatientAvatarDTO = z.infer<typeof setPatientAvatarSchema>;
export type PatientsListQuery = z.infer<typeof patientsListQuerySchema>;
