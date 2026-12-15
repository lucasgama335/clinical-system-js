import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { getTodayIsoDate } from '@/shared/utils/date';
import {
    formatCpfMask,
    formatPhoneMask,
    formatZipCodeMask,
    isValidCpfFormat,
    normalizeDigits,
} from '@/shared/utils/masks';
import { z } from 'zod';
import type { Patient } from '../types';
import { calculateAge, isPatientMinor } from '../utils/clinical';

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
        (val) => val === '' || (ISO_DATE_REGEX.test(val) && calculateAge(val) !== null),
        'Informe uma data válida e não futura.',
    );

const optionalCpfField = z
    .string()
    .trim()
    .refine((val) => val === '' || isValidCpfFormat(val), 'Informe um CPF com 11 dígitos.');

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
            .refine((val) => isValidCpfFormat(val), 'Informe um CPF válido com 11 dígitos.'),
        birthDate: z
            .string()
            .trim()
            .min(1, 'Informe a data de nascimento.')
            .refine(
                (val) =>
                    ISO_DATE_REGEX.test(val) &&
                    val <= getTodayIsoDate() &&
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
                (val) =>
                    val === '' || (val.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)),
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
            .refine((val) => val === '' || /^[A-Z]{2}$/.test(val), 'Selecione uma UF válida.'),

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
        isActive: z.boolean(),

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

export function buildPatientFormValues(existingPatient?: Patient | null): PatientFormValues {
    if (!existingPatient) {
        return {
            fullName: '',
            socialName: '',
            cpf: '',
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
            isActive: true,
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
        socialName: existingPatient.socialName,
        cpf: formatCpfMask(existingPatient.cpf),
        birthDate: existingPatient.birthDate,
        biologicalSex: existingPatient.biologicalSex,
        genderIdentity: existingPatient.genderIdentity,
        genderIdentityOther: existingPatient.genderIdentityOther,
        maritalStatus: existingPatient.maritalStatus,
        isIncapable: existingPatient.isIncapable,
        phone: formatPhoneMask(existingPatient.phone),
        email: existingPatient.email,
        emergencyContactName: existingPatient.emergencyContactName,
        emergencyContactPhone: formatPhoneMask(existingPatient.emergencyContactPhone),
        zipCode: formatZipCodeMask(existingPatient.zipCode),
        street: existingPatient.street,
        streetNumber: existingPatient.streetNumber,
        neighborhood: existingPatient.neighborhood,
        city: existingPatient.city,
        state: existingPatient.state,
        coverageType: existingPatient.coverageType,
        insuranceName: existingPatient.insuranceName,
        insuranceCardNumber: existingPatient.insuranceCardNumber,
        insurancePlan: existingPatient.insurancePlan,
        occupation: existingPatient.occupation,
        workplace: existingPatient.workplace,
        administrativeNotes: existingPatient.administrativeNotes,
        isActive: existingPatient.isActive,
        spouseName: existingPatient.spouseName,
        spouseCpf: formatCpfMask(existingPatient.spouseCpf),
        spouseBirthDate: existingPatient.spouseBirthDate,
        spousePhone: formatPhoneMask(existingPatient.spousePhone),
        legalGuardianName: existingPatient.legalGuardianName,
        legalGuardianRelationship: existingPatient.legalGuardianRelationship,
        legalGuardianCpf: formatCpfMask(existingPatient.legalGuardianCpf),
        legalGuardianBirthDate: existingPatient.legalGuardianBirthDate,
        legalGuardianPhone: formatPhoneMask(existingPatient.legalGuardianPhone),
    };
}

export const clinicalEntrySchema = z.object({
    date: z
        .string()
        .trim()
        .min(1, 'Informe a data do atendimento.')
        .regex(ISO_DATE_REGEX, 'Informe uma data válida.'),
    time: z
        .string()
        .trim()
        .regex(/^\d{2}:\d{2}$/, 'Informe um horário válido (HH:mm).'),
    title: z
        .string()
        .trim()
        .min(3, 'Informe o título ou motivo do atendimento (mínimo 3 caracteres).')
        .max(150, 'Use no máximo 150 caracteres.'),
    notes: z
        .string()
        .trim()
        .min(5, 'Descreva a evolução clínica (mínimo 5 caracteres).')
        .max(5000, 'Use no máximo 5000 caracteres.'),
    diagnosis: z.string().trim().max(300, 'Use no máximo 300 caracteres.'),
    prescription: z.string().trim().max(2000, 'Use no máximo 2000 caracteres.'),
});

export type ClinicalEntryFormValues = z.infer<typeof clinicalEntrySchema>;
