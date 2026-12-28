import { BRAZILIAN_UFS, HEALTH_COUNCIL_CODES } from '@/shared/constants/healthCouncils';
import {
    normalizedUserEmailField,
    optionalBirthDateField,
    optionalPhoneField,
    strongPasswordSchema,
    userFirstNameField,
    userLastNameField,
} from '@/shared/validations/primitives';
import { z } from 'zod';

const councilTypeSet = new Set<string>(HEALTH_COUNCIL_CODES);
const ufSet = new Set<string>(BRAZILIAN_UFS);

const professionalCouncilShape = {
    professionalCouncilType: z.string().trim(),
    professionalCouncilState: z.string().trim(),
    professionalCouncilNumber: z
        .string()
        .trim()
        .max(30, 'O número de registro deve ter no máximo 30 caracteres.'),
    professionalRqe: z.string().trim().max(30, 'O número de RQE deve ter no máximo 30 caracteres.'),
};

function validateProfessionalCouncilConsistency(
    data: {
        professionalCouncilType: string;
        professionalCouncilState: string;
        professionalCouncilNumber: string;
        professionalRqe: string;
    },
    ctx: z.RefinementCtx,
) {
    const hasType = data.professionalCouncilType !== '';
    const hasState = data.professionalCouncilState !== '';
    const hasNumber = data.professionalCouncilNumber !== '';

    if (hasType && !councilTypeSet.has(data.professionalCouncilType)) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalCouncilType'],
            message: 'Selecione um conselho profissional válido.',
        });
    }
    if (hasState && !ufSet.has(data.professionalCouncilState.toUpperCase())) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalCouncilState'],
            message: 'Selecione uma UF válida.',
        });
    }

    if (hasType || hasState || hasNumber) {
        if (!hasType) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['professionalCouncilType'],
                message: 'Selecione o conselho profissional.',
            });
        }
        if (!hasState) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['professionalCouncilState'],
                message: 'Selecione o estado (UF) de atuação.',
            });
        }
        if (!hasNumber) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['professionalCouncilNumber'],
                message: 'Informe o número de registro no conselho.',
            });
        } else if (data.professionalCouncilNumber.length < 2) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['professionalCouncilNumber'],
                message: 'O número de registro deve ter pelo menos 2 caracteres.',
            });
        }
    }

    if (data.professionalRqe !== '' && data.professionalRqe.length < 2) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalRqe'],
            message: 'O número de RQE deve ter pelo menos 2 caracteres.',
        });
    }
}

export const createUserSchema = z
    .object({
        firstName: userFirstNameField(),
        lastName: userLastNameField(),
        email: normalizedUserEmailField,
        phone: optionalPhoneField,
        birthDate: optionalBirthDateField,
        password: strongPasswordSchema,
        passwordConfirmation: z.string().min(1, 'Confirme a senha.'),
        departments: z.array(z.uuid('Cada departamento deve ter um ID válido.')),
        permissions: z.array(z.uuid('Cada permissão deve ter um ID válido.')),
        ...professionalCouncilShape,
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas informadas não coincidem.',
        path: ['passwordConfirmation'],
    })
    .superRefine(validateProfessionalCouncilConsistency);

export type CreateUserFormValues = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
    .object({
        firstName: userFirstNameField(),
        lastName: userLastNameField(),
        email: normalizedUserEmailField,
        phone: optionalPhoneField,
        birthDate: optionalBirthDateField,
        ...professionalCouncilShape,
    })
    .superRefine(validateProfessionalCouncilConsistency);

export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;
