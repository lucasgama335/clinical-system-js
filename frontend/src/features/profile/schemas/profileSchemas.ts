import { BRAZILIAN_UFS, HEALTH_COUNCIL_CODES } from '@/shared/constants/healthCouncils';
import {
    optionalBirthDateField,
    optionalPhoneField,
    userFirstNameField,
    userLastNameField,
} from '@/shared/validations/primitives';
import { z } from 'zod';

export const profileSchema = z.object({
    firstName: userFirstNameField('Informe seu primeiro nome (mínimo 2 caracteres).'),
    lastName: userLastNameField('Informe seu último nome (mínimo 2 caracteres).'),
    phone: optionalPhoneField,
    birthDate: optionalBirthDateField,
});

export type ProfileFormValues = z.infer<typeof profileSchema>;

const councilTypeSet = new Set<string>(HEALTH_COUNCIL_CODES);
const ufSet = new Set<string>(BRAZILIAN_UFS);

export const professionalDataSchema = z
    .object({
        professionalCouncilType: z.string().trim(),
        professionalCouncilState: z.string().trim(),
        professionalCouncilNumber: z
            .string()
            .trim()
            .max(30, 'O número de registro deve ter no máximo 30 caracteres.'),
        professionalRqe: z
            .string()
            .trim()
            .max(30, 'O número de RQE deve ter no máximo 30 caracteres.'),
    })
    .superRefine((data, ctx) => {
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
    });

export type ProfessionalDataFormValues = z.infer<typeof professionalDataSchema>;
