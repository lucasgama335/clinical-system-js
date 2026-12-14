import z from 'zod';

export const JWT_FORMAT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export const MAX_JWT_TOKEN_LENGTH = 2048;

export const createJwtTokenSchema = (requiredMessage?: string) =>
    (requiredMessage ? z.string(requiredMessage) : z.string())
        .max(MAX_JWT_TOKEN_LENGTH, 'Token com formato inválido')
        .pipe(z.string().regex(JWT_FORMAT_REGEX, 'Token com formato inválido'));

export const idParamSchema = z.object({
    id: z.uuid('O ID informado não é um UUID válido.'),
});

export const emailSchema = z.string().trim().toLowerCase().max(254, 'O e-mail deve ter no máximo 254 caracteres').pipe(z.email('Formato de e-mail inválido'));

export const createPaginationSchema = (defaultLimit = 20, maxLimit = 100, maxPage = 200) => {
    return z.object({
        page: z.coerce
            .number()
            .int('A página deve ser um número inteiro')
            .min(1, 'A página deve ser maior ou igual a 1')
            .max(maxPage, `A página máxima permitida é ${maxPage}`)
            .default(1),
        limit: z.coerce
            .number()
            .int('O limite por página deve ser um número inteiro')
            .min(1, 'O limite mínimo por página é 1')
            .max(maxLimit, `O limite máximo por página é ${maxLimit}`)
            .default(defaultLimit),
    });
};

export const strongPasswordSchema = z
    .string()
    .min(8, 'A senha deve ter no mínimo 8 caracteres')
    .max(128, 'A senha deve ter no máximo 128 caracteres')
    .regex(/[A-Z]/, 'A senha deve conter pelo menos uma letra maiúscula')
    .regex(/[0-9]/, 'A senha deve conter pelo menos um número')
    .regex(/[!@#$%^&*(),.?":{}|<>]/, 'A senha deve conter pelo menos um caractere especial');
