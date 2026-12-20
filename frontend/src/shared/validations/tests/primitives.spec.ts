import { describe, expect, it } from 'vitest';
import {
    currentPasswordField,
    emailField,
    evaluatePasswordStrength,
    isValidUuid,
    normalizedUserEmailField,
    OTP_CODE_REGEX,
    optionalPhoneField,
    RECOVERY_CODE_REGEX,
    strongPasswordSchema,
    userFirstNameField,
    userLastNameField,
    UUID_REGEX,
} from '../primitives';

describe('[UNIT TEST]: validações primitivas', () => {
    it('valida UUID', () => {
        expect(isValidUuid('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
        expect(isValidUuid('  123E4567-E89B-12D3-A456-426614174000  ')).toBe(true);
        expect(isValidUuid('123e4567')).toBe(false);
        expect(UUID_REGEX.test('nao-e-uuid')).toBe(false);
    });

    it('valida e-mail obrigatório', () => {
        const schema = emailField('Informe o e-mail.');
        expect(schema.safeParse('  ana@clinica.com  ').success).toBe(true);
        expect(schema.safeParse('').success).toBe(false);
        expect(schema.safeParse('email-invalido').success).toBe(false);
        expect(schema.safeParse(`${'a'.repeat(250)}@x.com`).success).toBe(false);
    });

    it('normaliza e-mail de usuário para minúsculas', () => {
        const parsed = normalizedUserEmailField.parse('  ANA@Clinica.COM ');
        expect(parsed).toBe('ana@clinica.com');
        expect(normalizedUserEmailField.safeParse('invalido').success).toBe(false);
    });

    it('valida senha atual', () => {
        expect(currentPasswordField.safeParse('segredo').success).toBe(true);
        expect(currentPasswordField.safeParse('').success).toBe(false);
        expect(currentPasswordField.safeParse('a'.repeat(129)).success).toBe(false);
    });

    it('exige senha forte com maiúscula, número e símbolo', () => {
        expect(strongPasswordSchema.safeParse('Abcdef1!').success).toBe(true);
        expect(strongPasswordSchema.safeParse('abcdef1!').success).toBe(false);
        expect(strongPasswordSchema.safeParse('Abcdefg!').success).toBe(false);
        expect(strongPasswordSchema.safeParse('Abcdefg1').success).toBe(false);
        expect(strongPasswordSchema.safeParse('Ab1!').success).toBe(false);
    });

    it('valida telefone opcional', () => {
        expect(optionalPhoneField.safeParse('').success).toBe(true);
        expect(optionalPhoneField.safeParse('(11) 99999-9999').success).toBe(true);
        expect(optionalPhoneField.safeParse('+55 11 99999-9999').success).toBe(true);
        expect(optionalPhoneField.safeParse('abc').success).toBe(false);
        expect(optionalPhoneField.safeParse('123').success).toBe(false);
    });

    it('capitaliza nome e sobrenome', () => {
        expect(userFirstNameField().parse('  lucas ')).toBe('Lucas');
        expect(userLastNameField().parse(' da silva ')).toBe('Da Silva');
        expect(userFirstNameField().safeParse(' a ').success).toBe(false);
        expect(userLastNameField().safeParse('').success).toBe(false);
    });

    it('classifica a força da senha', () => {
        const empty = evaluatePasswordStrength('');
        expect(empty.score).toBe(0);
        expect(empty.label).toBe('Vazia');
        expect(empty.checks).toEqual({
            minLength: false,
            hasUppercase: false,
            hasNumber: false,
            hasSymbol: false,
        });

        expect(evaluatePasswordStrength('abc')).toMatchObject({ score: 0, label: 'Fraca' });
        expect(evaluatePasswordStrength('abcdefgh')).toMatchObject({ score: 1, label: 'Fraca' });
        expect(evaluatePasswordStrength('Abcdefgh')).toMatchObject({ score: 2, label: 'Razoável' });
        expect(evaluatePasswordStrength('Abcdefg1')).toMatchObject({ score: 3, label: 'Boa' });
        expect(evaluatePasswordStrength('Abcdef1!')).toMatchObject({ score: 4, label: 'Forte' });
    });

    it('expõe os padrões de OTP e código de recuperação', () => {
        expect(OTP_CODE_REGEX.test('123456')).toBe(true);
        expect(OTP_CODE_REGEX.test('12345')).toBe(false);
        expect(RECOVERY_CODE_REGEX.test('VRT-8492-K9')).toBe(true);
        expect(RECOVERY_CODE_REGEX.test('invalido')).toBe(false);
    });
});
