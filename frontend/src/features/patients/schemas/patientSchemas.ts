import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import {
    formatCpfMask,
    formatPhoneMask,
    formatZipCodeMask,
    isValidCpf,
    normalizeDigits,
} from '@/shared/utils/masks';
import { z } from 'zod';
import type {
    ApiPatient,
    BiologicalSex,
    CreatePatientPayload,
    UpdatePatientPayload,
} from '../types';
import {
    BRAZILIAN_UF_CODES,
    calculateAge,
    getTodayClinicIsoDate,
    isPatientMinor,
} from '../utils/clinical';

const BIOLOGICAL_SEX_VALUES = ['', 'male', 'female', 'intersex'] as const;

const GENDER_IDENTITY_VALUES = [
    '',
    'cisgender_man',
    'cisgender_woman',
    'transgender_man',
    'transgender_woman',
    'non_binary',
    'other',
    'not_disclosed',
] as const;

const MARITAL_STATUS_VALUES = [
    '',
    'single',
    'married',
    'common_law_marriage',
    'divorced',
    'widowed',
    'separated',
    'not_informed',
] as const;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const optionalCapitalizedField = (maxLength: number, maxMessage: string) =>
    z
        .string()
        .transform((val) => (val.trim() ? capitalizeWords(val) : ''))
        .pipe(z.string().max(maxLength, maxMessage));

const optionalDateField = z
    .string()
    .trim()
    .refine(
        (val) =>
            val === '' ||
            (ISO_DATE_REGEX.test(val) &&
                val <= getTodayClinicIsoDate() &&
                calculateAge(val) !== null),
        'Informe uma data válida e não futura.',
    );

const optionalCpfField = z
    .string()
    .trim()
    .refine((val) => val === '' || isValidCpf(val), 'Informe um CPF válido.');

const optionalPhoneDigitsField = z
    .string()
    .trim()
    .refine((val) => {
        if (val === '') return true;
        const digits = normalizeDigits(val);
        return digits.length >= 8 && digits.length <= 11;
    }, 'Informe um telefone válido com DDD ou deixe em branco.');

export const patientSchema = z
    .object({
        // Identificação e dados pessoais
        fullName: z
            .string()
            .transform((val) => capitalizeWords(val))
            .pipe(
                z
                    .string()
                    .min(3, 'O nome completo deve ter no mínimo 3 caracteres.')
                    .max(180, 'O nome completo deve ter no máximo 180 caracteres.'),
            ),
        socialName: optionalCapitalizedField(
            180,
            'O nome social deve ter no máximo 180 caracteres.',
        ),
        cpf: z
            .string()
            .trim()
            .refine((val) => isValidCpf(val), 'Informe um CPF válido.'),
        rg: z.string().trim().max(20, 'O RG deve ter no máximo 20 caracteres.'),
        birthDate: z
            .string()
            .trim()
            .min(1, 'Informe a data de nascimento.')
            .refine(
                (val) =>
                    ISO_DATE_REGEX.test(val) &&
                    val <= getTodayClinicIsoDate() &&
                    calculateAge(val) !== null,
                'Informe uma data de nascimento válida e não futura.',
            ),
        biologicalSex: z
            .enum(BIOLOGICAL_SEX_VALUES)
            .refine((val): boolean => val !== '', 'Selecione o sexo biológico.'),
        genderIdentity: z.enum(GENDER_IDENTITY_VALUES),
        genderIdentityOther: optionalCapitalizedField(
            100,
            'A descrição de identidade de gênero deve ter no máximo 100 caracteres.',
        ),
        maritalStatus: z.enum(MARITAL_STATUS_VALUES),
        isIncapable: z.boolean(),

        // Contato e emergência
        phone: z
            .string()
            .trim()
            .refine((val) => {
                const digits = normalizeDigits(val);
                return digits.length >= 8 && digits.length <= 11;
            }, 'Informe o telefone principal com DDD.'),
        email: z
            .string()
            .trim()
            .toLowerCase()
            .refine(
                (val) => val === '' || (val.length <= 254 && z.email().safeParse(val).success),
                'Informe um endereço de e-mail válido ou deixe em branco.',
            ),
        emergencyContactName: optionalCapitalizedField(
            180,
            'O nome do contato de emergência deve ter no máximo 180 caracteres.',
        ),
        emergencyContactPhone: optionalPhoneDigitsField,

        // Endereço
        zipCode: z
            .string()
            .trim()
            .refine(
                (val) => val === '' || normalizeDigits(val).length === 8,
                'Informe um CEP válido com 8 dígitos ou deixe em branco.',
            ),
        street: optionalCapitalizedField(200, 'O logradouro deve ter no máximo 200 caracteres.'),
        streetNumber: z.string().trim().max(20, 'O número deve ter no máximo 20 caracteres.'),
        neighborhood: optionalCapitalizedField(120, 'O bairro deve ter no máximo 120 caracteres.'),
        city: optionalCapitalizedField(120, 'A cidade deve ter no máximo 120 caracteres.'),
        state: z
            .string()
            .trim()
            .toUpperCase()
            .refine(
                (val) => val === '' || (BRAZILIAN_UF_CODES as readonly string[]).includes(val),
                'Selecione uma UF válida.',
            ),

        // Convênio / atendimento
        coverageType: z.enum(['particular', 'convenio']),
        insuranceName: z
            .string()
            .trim()
            .max(150, 'O nome do convênio deve ter no máximo 150 caracteres.'),
        insuranceCardNumber: z
            .string()
            .trim()
            .max(80, 'O número da carteirinha deve ter no máximo 80 caracteres.'),
        insurancePlan: optionalCapitalizedField(
            100,
            'O plano do convênio deve ter no máximo 100 caracteres.',
        ),

        // Complementares e controle administrativo
        occupation: optionalCapitalizedField(120, 'A ocupação deve ter no máximo 120 caracteres.'),
        workplace: optionalCapitalizedField(
            180,
            'O local de trabalho deve ter no máximo 180 caracteres.',
        ),
        administrativeNotes: z
            .string()
            .trim()
            .max(500, 'A observação administrativa deve ter no máximo 500 caracteres.'),

        // Cônjuge
        spouseName: optionalCapitalizedField(
            180,
            'O nome do cônjuge deve ter no máximo 180 caracteres.',
        ),
        spouseCpf: optionalCpfField,
        spouseBirthDate: optionalDateField,
        spousePhone: optionalPhoneDigitsField,

        // Responsável legal
        legalGuardianName: optionalCapitalizedField(
            180,
            'O nome do responsável deve ter no máximo 180 caracteres.',
        ),
        legalGuardianRelationship: optionalCapitalizedField(
            80,
            'O vínculo do responsável deve ter no máximo 80 caracteres.',
        ),
        legalGuardianCpf: optionalCpfField,
        legalGuardianBirthDate: optionalDateField,
        legalGuardianPhone: optionalPhoneDigitsField,
    })
    .superRefine((data, ctx) => {
        if (data.coverageType === 'convenio') {
            if (data.insuranceName.trim().length < 2) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['insuranceName'],
                    message: 'Selecione ou informe o nome do convênio.',
                });
            }

            if (data.insuranceCardNumber.trim().length < 2) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['insuranceCardNumber'],
                    message: 'Informe o número da carteirinha ou do Cartão SUS.',
                });
            }
        }

        const requiresGuardian = isPatientMinor(data.birthDate) || data.isIncapable;
        if (requiresGuardian) {
            if (data.legalGuardianName.trim().length < 3) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['legalGuardianName'],
                    message: 'Informe o nome completo do responsável legal.',
                });
            }

            if (data.legalGuardianRelationship.trim().length < 2) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['legalGuardianRelationship'],
                    message: 'Informe o vínculo ou parentesco do responsável legal.',
                });
            }

            const guardianPhoneDigits = normalizeDigits(data.legalGuardianPhone);
            if (guardianPhoneDigits.length < 8) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['legalGuardianPhone'],
                    message: 'Informe o telefone do responsável legal com DDD.',
                });
            }
        }
    });

export type PatientFormValues = z.infer<typeof patientSchema>;

export function buildPatientFormValues(existingPatient?: ApiPatient | null): PatientFormValues {
    if (!existingPatient) {
        return {
            fullName: '',
            socialName: '',
            cpf: '',
            rg: '',
            birthDate: '',
            biologicalSex: '',
            genderIdentity: '',
            genderIdentityOther: '',
            maritalStatus: '',
            isIncapable: false,
            phone: '',
            email: '',
            emergencyContactName: '',
            emergencyContactPhone: '',
            zipCode: '',
            street: '',
            streetNumber: '',
            neighborhood: '',
            city: '',
            state: '',
            coverageType: 'particular',
            insuranceName: '',
            insuranceCardNumber: '',
            insurancePlan: '',
            occupation: '',
            workplace: '',
            administrativeNotes: '',
            spouseName: '',
            spouseCpf: '',
            spouseBirthDate: '',
            spousePhone: '',
            legalGuardianName: '',
            legalGuardianRelationship: '',
            legalGuardianCpf: '',
            legalGuardianBirthDate: '',
            legalGuardianPhone: '',
        };
    }

    return {
        fullName: existingPatient.fullName,
        socialName: existingPatient.socialName ?? '',
        cpf: formatCpfMask(existingPatient.cpf),
        rg: existingPatient.rg ?? '',
        birthDate: existingPatient.birthDate,
        biologicalSex: existingPatient.biologicalSex,
        genderIdentity: existingPatient.genderIdentity ?? '',
        genderIdentityOther: existingPatient.genderIdentityOther ?? '',
        maritalStatus: existingPatient.maritalStatus ?? '',
        isIncapable: existingPatient.isIncapable,
        phone: formatPhoneMask(existingPatient.phone),
        email: existingPatient.email ?? '',
        emergencyContactName: existingPatient.emergencyContactName ?? '',
        emergencyContactPhone: existingPatient.emergencyContactPhone
            ? formatPhoneMask(existingPatient.emergencyContactPhone)
            : '',
        zipCode: existingPatient.zipCode ? formatZipCodeMask(existingPatient.zipCode) : '',
        street: existingPatient.street ?? '',
        streetNumber: existingPatient.streetNumber ?? '',
        neighborhood: existingPatient.neighborhood ?? '',
        city: existingPatient.city ?? '',
        state: existingPatient.state ?? '',
        coverageType: existingPatient.coverageType,
        insuranceName: existingPatient.insuranceName ?? '',
        insuranceCardNumber: existingPatient.insuranceCardNumber ?? '',
        insurancePlan: existingPatient.insurancePlan ?? '',
        occupation: existingPatient.occupation ?? '',
        workplace: existingPatient.workplace ?? '',
        administrativeNotes: existingPatient.administrativeNotes ?? '',
        spouseName: existingPatient.spouseName ?? '',
        spouseCpf: existingPatient.spouseCpf ? formatCpfMask(existingPatient.spouseCpf) : '',
        spouseBirthDate: existingPatient.spouseBirthDate ?? '',
        spousePhone: existingPatient.spousePhone
            ? formatPhoneMask(existingPatient.spousePhone)
            : '',
        legalGuardianName: existingPatient.legalGuardianName ?? '',
        legalGuardianRelationship: existingPatient.legalGuardianRelationship ?? '',
        legalGuardianCpf: existingPatient.legalGuardianCpf
            ? formatCpfMask(existingPatient.legalGuardianCpf)
            : '',
        legalGuardianBirthDate: existingPatient.legalGuardianBirthDate ?? '',
        legalGuardianPhone: existingPatient.legalGuardianPhone
            ? formatPhoneMask(existingPatient.legalGuardianPhone)
            : '',
    };
}

function toNullableString(value: string): string | null {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function toNullableDigits(value: string): string | null {
    const digits = normalizeDigits(value);
    return digits.length > 0 ? digits : null;
}

export function toPatientApiPayload(values: PatientFormValues): CreatePatientPayload {
    const isParticular = values.coverageType === 'particular';
    const genderIdentity = values.genderIdentity === '' ? null : values.genderIdentity;
    const maritalStatus = values.maritalStatus === '' ? null : values.maritalStatus;

    return {
        fullName: values.fullName,
        socialName: toNullableString(values.socialName),
        cpf: normalizeDigits(values.cpf),
        rg: toNullableString(values.rg),
        birthDate: values.birthDate.trim(),
        biologicalSex: values.biologicalSex as BiologicalSex,
        genderIdentity,
        genderIdentityOther:
            genderIdentity === 'other' ? toNullableString(values.genderIdentityOther) : null,
        maritalStatus,
        isIncapable: values.isIncapable,

        phone: normalizeDigits(values.phone),
        email: toNullableString(values.email),
        emergencyContactName: toNullableString(values.emergencyContactName),
        emergencyContactPhone: toNullableDigits(values.emergencyContactPhone),

        zipCode: toNullableDigits(values.zipCode),
        street: toNullableString(values.street),
        streetNumber: toNullableString(values.streetNumber),
        neighborhood: toNullableString(values.neighborhood),
        city: toNullableString(values.city),
        state: toNullableString(values.state),

        coverageType: values.coverageType,
        insuranceName: isParticular ? null : toNullableString(values.insuranceName),
        insuranceCardNumber: isParticular ? null : toNullableString(values.insuranceCardNumber),
        insurancePlan: isParticular ? null : toNullableString(values.insurancePlan),

        occupation: toNullableString(values.occupation),
        workplace: toNullableString(values.workplace),
        administrativeNotes: toNullableString(values.administrativeNotes),

        spouseName: toNullableString(values.spouseName),
        spouseCpf: toNullableDigits(values.spouseCpf),
        spouseBirthDate: toNullableString(values.spouseBirthDate),
        spousePhone: toNullableDigits(values.spousePhone),

        legalGuardianName: toNullableString(values.legalGuardianName),
        legalGuardianRelationship: toNullableString(values.legalGuardianRelationship),
        legalGuardianCpf: toNullableDigits(values.legalGuardianCpf),
        legalGuardianBirthDate: toNullableString(values.legalGuardianBirthDate),
        legalGuardianPhone: toNullableDigits(values.legalGuardianPhone),
    };
}

function normalizeBaselinePayloadForDiff(payload: CreatePatientPayload): CreatePatientPayload {
    const cap = (value: string | null): string | null =>
        value && value.trim() ? capitalizeWords(value) : null;
    return {
        ...payload,
        fullName: capitalizeWords(payload.fullName),
        socialName: cap(payload.socialName),
        genderIdentityOther: cap(payload.genderIdentityOther),
        email: payload.email ? payload.email.trim().toLowerCase() : null,
        emergencyContactName: cap(payload.emergencyContactName),
        street: cap(payload.street),
        neighborhood: cap(payload.neighborhood),
        city: cap(payload.city),
        state: payload.state ? payload.state.trim().toUpperCase() : null,
        insurancePlan: cap(payload.insurancePlan),
        occupation: cap(payload.occupation),
        workplace: cap(payload.workplace),
        spouseName: cap(payload.spouseName),
        legalGuardianName: cap(payload.legalGuardianName),
        legalGuardianRelationship: cap(payload.legalGuardianRelationship),
    };
}

/**
 * Monta um payload de PATCH contendo exclusivamente os campos que mudaram em relação ao registro
 * carregado do servidor, acompanhado de `expectedUpdatedAt` para concorrência otimista.
 * Retorna `null` quando não há nenhuma alteração efetiva.
 */
export function toPatientUpdatePayload(
    values: PatientFormValues,
    existingPatient: ApiPatient,
): UpdatePatientPayload | null {
    const nextPayload = toPatientApiPayload(values);
    const baselinePayload = normalizeBaselinePayloadForDiff(
        toPatientApiPayload(buildPatientFormValues(existingPatient)),
    );

    const diff: UpdatePatientPayload = {};
    let hasChanges = false;

    const keys = Object.keys(nextPayload) as (keyof CreatePatientPayload)[];
    for (const key of keys) {
        if (nextPayload[key] !== baselinePayload[key]) {
            (diff as Record<string, unknown>)[key] = nextPayload[key];
            hasChanges = true;
        }
    }

    if (!hasChanges) {
        return null;
    }

    return {
        ...diff,
        expectedUpdatedAt: existingPatient.updatedAt,
    };
}
