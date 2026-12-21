import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    changeUserEmailSchema,
    confirmEmailSchema,
    registerUserSchema,
    setUserAvatarSchema,
    updateOwnProfileSchema,
    updateUserSchema,
    updateUserStatusSchema,
    usersListQuerySchema,
} from '../schemas/users.schemas';

describe('[UNIT TEST]: Módulo de Usuários - Schemas', () => {
    const validRegisterPayload = {
        firstName: '  aNA   CLARA  ',
        lastName: '  dA   CONCEIÇÃO   gAMA  ',
        email: '  Ana.Clara@Clinica.com.br  ',
        phone: '  (79) 99999-8888  ',
        password: 'Password@123',
        passwordConfirmation: 'Password@123',
    };

    describe('[schema]: registerUserSchema', () => {
        it('deve sanitizar firstName e lastName com primeira letra maiúscula e demais minúsculas (incluindo caixa alta/mista, acentos e separadores)', () => {
            const result = registerUserSchema.safeParse(validRegisterPayload);

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.firstName).toBe('Ana Clara');
                expect(result.data.lastName).toBe('Da Conceição Gama');
                expect(result.data.email).toBe('ana.clara@clinica.com.br');
                expect(result.data.phone).toBe('(79) 99999-8888');
            }

            const compoundResult = registerUserSchema.safeParse({
                ...validRegisterPayload,
                firstName: '  ÁLVARO   JOÃO-PEDRO ',
                lastName: "  D'ÁVILA   SANTOS ",
            });

            expect(compoundResult.success).toBe(true);
            if (compoundResult.success) {
                expect(compoundResult.data.firstName).toBe('Álvaro João-Pedro');
                expect(compoundResult.data.lastName).toBe("D'Ávila Santos");
            }
        });

        it('deve rejeitar firstName ou lastName com menos de 2 caracteres úteis após sanitização', () => {
            const invalidFirstNames = ['', '     ', 'a', '   A   '];
            for (const firstName of invalidFirstNames) {
                const result = registerUserSchema.safeParse({ ...validRegisterPayload, firstName });
                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O nome deve ter no mínimo 2 caracteres');
                }
            }

            const invalidLastNames = ['', '     ', 's', '   S   '];
            for (const lastName of invalidLastNames) {
                const result = registerUserSchema.safeParse({ ...validRegisterPayload, lastName });
                expect(result.success).toBe(false);
                if (!result.success) {
                    expect(result.error.issues[0].message).toBe('O sobrenome deve ter no mínimo 2 caracteres');
                }
            }
        });

        it('deve rejeitar firstName ou lastName com mais de 100 caracteres após normalização e aceitar quando espaços extras eram o único excesso', () => {
            const tooLongFirst = registerUserSchema.safeParse({
                ...validRegisterPayload,
                firstName: 'A'.repeat(101),
            });
            expect(tooLongFirst.success).toBe(false);
            if (!tooLongFirst.success) {
                expect(tooLongFirst.error.issues[0].message).toBe('O nome deve ter no máximo 100 caracteres');
            }

            const tooLongLast = registerUserSchema.safeParse({
                ...validRegisterPayload,
                lastName: 'B'.repeat(101),
            });
            expect(tooLongLast.success).toBe(false);
            if (!tooLongLast.success) {
                expect(tooLongLast.error.issues[0].message).toBe('O sobrenome deve ter no máximo 100 caracteres');
            }

            const paddedValid = registerUserSchema.safeParse({
                ...validRegisterPayload,
                firstName: `   ${'A'.repeat(100)}   `,
                lastName: `   ${'B'.repeat(100)}   `,
            });
            expect(paddedValid.success).toBe(true);
            if (paddedValid.success) {
                expect(paddedValid.data.firstName).toBe(`A${'a'.repeat(99)}`);
                expect(paddedValid.data.lastName).toBe(`B${'b'.repeat(99)}`);
            }
        });

        it('deve converter telefone vazio em null e rejeitar senhas divergentes ou mais de 100 departamentos', () => {
            const emptyPhone = registerUserSchema.safeParse({
                ...validRegisterPayload,
                phone: '   ',
            });
            expect(emptyPhone.success).toBe(true);
            if (emptyPhone.success) {
                expect(emptyPhone.data.phone).toBeNull();
            }

            const mismatch = registerUserSchema.safeParse({
                ...validRegisterPayload,
                passwordConfirmation: 'OutraSenha@123',
            });
            expect(mismatch.success).toBe(false);
            if (!mismatch.success) {
                expect(mismatch.error.issues[0].message).toBe('As senhas não coincidem');
            }

            const tooManyDepartments = registerUserSchema.safeParse({
                ...validRegisterPayload,
                departments: Array.from({ length: 101 }, () => crypto.randomUUID()),
            });
            expect(tooManyDepartments.success).toBe(false);
            if (!tooManyDepartments.success) {
                expect(tooManyDepartments.error.issues[0].message).toBe('Máximo de 100 departamentos permitidos.');
            }
        });
    });

    describe('[schema]: updateOwnProfileSchema', () => {
        it('deve sanitizar firstName e lastName em caixa alta/mista e aceitar atualização parcial', () => {
            const result = updateOwnProfileSchema.safeParse({
                firstName: '  lUCAS   SANTOS  ',
                lastName: '  rAMALHO   dA   GAMA ',
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data).toEqual({
                    firstName: 'Lucas Santos',
                    lastName: 'Ramalho Da Gama',
                });
            }

            const phoneOnly = updateOwnProfileSchema.safeParse({ phone: '' });
            expect(phoneOnly.success).toBe(true);
            if (phoneOnly.success) {
                expect(phoneOnly.data).toEqual({ phone: null });
            }
        });

        it('deve rejeitar firstName ou lastName curtos após normalização no perfil próprio', () => {
            expect(updateOwnProfileSchema.safeParse({ firstName: '  a  ' }).success).toBe(false);
            expect(updateOwnProfileSchema.safeParse({ lastName: '  b  ' }).success).toBe(false);
        });

        it('deve aceitar data de nascimento válida, converter vazio em null e rejeitar data inválida ou futura', () => {
            const valid = updateOwnProfileSchema.safeParse({ birthDate: '1990-05-20' });
            expect(valid.success).toBe(true);
            if (valid.success) {
                expect(valid.data.birthDate).toBe('1990-05-20');
            }

            const cleared = updateOwnProfileSchema.safeParse({ birthDate: '' });
            expect(cleared.success).toBe(true);
            if (cleared.success) {
                expect(cleared.data.birthDate).toBeNull();
            }

            expect(updateOwnProfileSchema.safeParse({ birthDate: '20/05/1990' }).success).toBe(false);
            expect(updateOwnProfileSchema.safeParse({ birthDate: '2999-01-01' }).success).toBe(false);
            expect(updateOwnProfileSchema.safeParse({ birthDate: '1990-02-30' }).success).toBe(false);
        });

        it('deve validar dados profissionais completos, normalizar UF em maiúsculas e rejeitar preenchimento parcial do conselho', () => {
            const valid = updateOwnProfileSchema.safeParse({
                professionalCouncilType: 'CRM',
                professionalCouncilState: 'sp',
                professionalCouncilNumber: ' 123456 ',
                professionalRqe: ' 45678 ',
            });
            expect(valid.success).toBe(true);
            if (valid.success) {
                expect(valid.data).toEqual({
                    professionalCouncilType: 'CRM',
                    professionalCouncilState: 'SP',
                    professionalCouncilNumber: '123456',
                    professionalRqe: '45678',
                });
            }

            const partial = updateOwnProfileSchema.safeParse({
                professionalCouncilType: 'COREN',
                professionalCouncilState: null,
                professionalCouncilNumber: null,
            });
            expect(partial.success).toBe(false);

            const emptyCleared = updateOwnProfileSchema.safeParse({
                professionalCouncilType: '',
                professionalCouncilState: '',
                professionalCouncilNumber: '',
                professionalRqe: '',
            });
            expect(emptyCleared.success).toBe(true);
            if (emptyCleared.success) {
                expect(emptyCleared.data).toEqual({
                    professionalCouncilType: null,
                    professionalCouncilState: null,
                    professionalCouncilNumber: null,
                    professionalRqe: null,
                });
            }
        });
    });

    describe('[schema]: updateUserSchema', () => {
        it('deve sanitizar firstName, lastName em caixa alta/mista e normalizar e-mail na atualização administrativa', () => {
            const result = updateUserSchema.safeParse({
                firstName: '  mARÍA   JOSÉ  ',
                lastName: '  OLIVEIRA   sOUZA  ',
                email: '  Maria.Jose@Clinica.com  ',
            });

            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data).toEqual({
                    firstName: 'María José',
                    lastName: 'Oliveira Souza',
                    email: 'maria.jose@clinica.com',
                });
            }
        });

        it('deve rejeitar firstName ou lastName com menos de 2 ou mais de 100 caracteres úteis', () => {
            expect(updateUserSchema.safeParse({ firstName: ' x ' }).success).toBe(false);
            expect(updateUserSchema.safeParse({ lastName: ' y ' }).success).toBe(false);
            expect(updateUserSchema.safeParse({ firstName: 'a'.repeat(101) }).success).toBe(false);
            expect(updateUserSchema.safeParse({ lastName: 'b'.repeat(101) }).success).toBe(false);
        });
    });

    describe('[schemas auxiliares]: confirmEmail, status, changeEmail e listQuery', () => {
        it('deve validar status booleano, troca de e-mail, token JWT e filtros de listagem', () => {
            expect(updateUserStatusSchema.safeParse({ isActive: false }).success).toBe(true);
            expect(updateUserStatusSchema.safeParse({ isActive: 'false' }).success).toBe(false);

            const emailChange = changeUserEmailSchema.safeParse({ email: '  Novo@Clinica.com  ' });
            expect(emailChange.success).toBe(true);
            if (emailChange.success) {
                expect(emailChange.data.email).toBe('novo@clinica.com');
            }

            expect(confirmEmailSchema.safeParse({ token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig123' }).success).toBe(true);
            expect(confirmEmailSchema.safeParse({ token: 'invalido' }).success).toBe(false);

            const query = usersListQuerySchema.safeParse({
                page: '2',
                limit: '50',
                search: '  ana  ',
                isEmailConfirmed: 'true',
                isActive: 'false',
            });
            expect(query.success).toBe(true);
            if (query.success) {
                expect(query.data).toEqual({
                    page: 2,
                    limit: 50,
                    search: 'ana',
                    isEmailConfirmed: true,
                    isActive: false,
                });
            }
        });
    });

    describe('[schema]: setUserAvatarSchema', () => {
        it('deve aceitar somente objeto estrito com uploadId em formato UUID', () => {
            const valid = setUserAvatarSchema.safeParse({ uploadId: '550e8400-e29b-41d4-a716-446655440000' });
            expect(valid.success).toBe(true);

            for (const payload of [
                {},
                { uploadId: '' },
                { uploadId: 'nao-e-uuid' },
                { uploadId: 123 },
                { uploadId: '550e8400-e29b-41d4-a716-446655440000', extra: true },
                null,
            ]) {
                expect(setUserAvatarSchema.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
            }
        });
    });
});