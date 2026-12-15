import { authenticateUserSchema, forgotPasswordSchema, resetPasswordSchema } from '@/modules/authentication/schemas/authentication.schemas';
import { verifyTwoFactorLoginSchema } from '@/modules/authentication/schemas/two-factor.schemas';
import { permissionsCreateSchema } from '@/modules/permissions/schemas/permissions.schemas';
import { confirmEmailSchema, registerUserSchema, updateUserSchema } from '@/modules/users/schemas/users.schemas';
import { describe, expect, it } from 'vitest';
import { createPaginationSchema, emailSchema } from '../common.schemas';

describe('[UNIT TEST]: Schemas Comuns - emailSchema (.max(254))', () => {
    const buildEmailWithLength = (totalLength: number) => {
        const domain = '@example.com';
        const localPart = 'a'.repeat(totalLength - domain.length);
        return `${localPart}${domain}`;
    };

    it('deve normalizar (trim + lowercase) e aceitar e-mail válido no limite de 254 caracteres', () => {
        const maxValidEmail = buildEmailWithLength(254);

        const parsed = emailSchema.parse(`  ${maxValidEmail.toUpperCase()}  `);

        expect(parsed).toBe(maxValidEmail);
        expect(parsed.length).toBe(254);
    });

    it('SEGURANÇA: deve rejeitar e-mail acima de 254 caracteres em todos os schemas de autenticação e usuários (evita SQLSTATE 22001)', () => {
        const oversizedEmail = buildEmailWithLength(255);

        expect(emailSchema.safeParse(oversizedEmail).success).toBe(false);
        expect(authenticateUserSchema.safeParse({ email: oversizedEmail, password: 'Password@123' }).success).toBe(false);
        expect(forgotPasswordSchema.safeParse({ email: oversizedEmail }).success).toBe(false);
        expect(updateUserSchema.safeParse({ email: oversizedEmail }).success).toBe(false);
        expect(
            registerUserSchema.safeParse({
                firstName: 'Ana',
                lastName: 'Silva',
                email: oversizedEmail,
                password: 'Password@123',
                passwordConfirmation: 'Password@123',
            }).success,
        ).toBe(false);
    });
});

describe('[UNIT TEST]: Schemas Comuns - createPaginationSchema', () => {
    const paginationSchema = createPaginationSchema(20, 100);

    it('deve aplicar valores padrão e aceitar inteiros válidos até o teto seguro de 200 páginas (inclusive via coerção de string)', () => {
        expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
        expect(paginationSchema.parse({ page: '3', limit: '50' })).toEqual({ page: 3, limit: 50 });
        expect(paginationSchema.parse({ page: 200, limit: 100 })).toEqual({ page: 200, limit: 100 });
    });

    it.each([
        { page: 1.5, limit: 20 },
        { page: '2.7', limit: 20 },
        { page: 1, limit: 10.5 },
        { page: 0, limit: 20 },
        { page: -1, limit: 20 },
        { page: 201, limit: 20 },
        { page: 999_999_999_999, limit: 20 },
        { page: 1, limit: 101 },
    ])('deve rejeitar paginação fracionária ou fora dos limites seguros (%o)', (input) => {
        expect(paginationSchema.safeParse(input).success).toBe(false);
    });

    it('deve permitir sobrescrever maxPage quando necessário', () => {
        const customSchema = createPaginationSchema(10, 50, 10);
        expect(customSchema.safeParse({ page: 10, limit: 50 }).success).toBe(true);
        expect(customSchema.safeParse({ page: 11, limit: 50 }).success).toBe(false);
    });
});

describe('[UNIT TEST]: Schemas Comuns - Proteção anti-ReDoS e limites .max()', () => {
    it('SEGURANÇA (ReDoS): deve rejeitar em tempo linear (< 50ms) tokens gigantes com sufixo inválido', () => {
        const redosPayload = `a.${'a'.repeat(50_000)}!`;

        const start = performance.now();
        const resetRes = resetPasswordSchema.safeParse({
            resetPasswordToken: redosPayload,
            password: 'NewPassword@123',
            passwordConfirmation: 'NewPassword@123',
        });
        const confirmRes = confirmEmailSchema.safeParse({ token: redosPayload });
        const elapsedMs = performance.now() - start;

        expect(resetRes.success).toBe(false);
        expect(confirmRes.success).toBe(false);
        expect(elapsedMs).toBeLessThan(50);
    });

    it('deve exigir exatamente 3 segmentos Base64URL nos tokens JWT e aplicar teto de 2048 caracteres', () => {
        expect(confirmEmailSchema.safeParse({ token: 'abc.def.ghi' }).success).toBe(true);
        expect(confirmEmailSchema.safeParse({ token: 'abc.def' }).success).toBe(false);
        expect(confirmEmailSchema.safeParse({ token: `a.${'b'.repeat(2050)}.c` }).success).toBe(false);
    });

    it('deve rejeitar challengeToken > 128 chars e description de permissão > 500 chars', () => {
        expect(
            verifyTwoFactorLoginSchema.safeParse({
                challengeToken: 'a'.repeat(129),
                code: '123456',
            }).success,
        ).toBe(false);

        expect(
            permissionsCreateSchema.safeParse({
                code: 'patients:show',
                description: 'a'.repeat(501),
            }).success,
        ).toBe(false);
    });
});
