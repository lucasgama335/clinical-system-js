import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { getTodayIsoDate } from '@/shared/utils/date';
import { z } from 'zod';

export const SPECIAL_CHAR_REGEX = /[!@#$%^&*(),.?":{}|<>]/;
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const RECOVERY_CODE_REGEX = /^[A-Za-z0-9]{3,4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2,4}$/;
export const OTP_CODE_REGEX = /^\d{6}$/;

export function isValidUuid(value: string): boolean {
    return UUID_REGEX.test(value.trim());
}

export const emailField = (emptyMessage: string) =>
    z
        .string()
        .trim()
        .min(1, emptyMessage)
        .max(254, 'O e-mail deve ter no máximo 254 caracteres.')
        .email('Digite um endereço de e-mail válido.');

export const normalizedUserEmailField = z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'O e-mail deve ter no máximo 254 caracteres.')
    .email('Informe um endereço de e-mail válido.');

export const currentPasswordField = z
    .string()
    .min(1, 'Informe sua senha atual.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.');

export const strongPasswordSchema = z
    .string()
    .min(8, 'A senha deve ter pelo menos 8 caracteres.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.')
    .regex(/[A-Z]/, 'Inclua ao menos uma letra maiúscula.')
    .regex(/[0-9]/, 'Inclua ao menos um número.')
    .regex(SPECIAL_CHAR_REGEX, 'Inclua ao menos um símbolo especial (ex.: !@#$%&*).');

export const optionalPhoneField = z
    .string()
    .trim()
    .refine(
        (val) => val === '' || (val.length >= 8 && val.length <= 30 && /^[0-9+()\-\s]+$/.test(val)),
        'Informe um telefone válido (ex.: (11) 99999-9999) ou deixe em branco.',
    );

const BIRTH_DATE_ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export const optionalBirthDateField = z
    .string()
    .trim()
    .refine((val) => {
        if (val === '') return true;
        const match = BIRTH_DATE_ISO_REGEX.exec(val);
        if (!match) return false;
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        if (year < 1900) return false;
        const parsed = new Date(year, month - 1, day);
        if (
            parsed.getFullYear() !== year ||
            parsed.getMonth() !== month - 1 ||
            parsed.getDate() !== day
        ) {
            return false;
        }
        return val <= getTodayIsoDate();
    }, 'Informe uma data de nascimento válida e não futura.');

export const userFirstNameField = (minMessage = 'O nome deve ter no mínimo 2 caracteres.') =>
    z
        .string()
        .transform((val) => capitalizeName(val))
        .pipe(z.string().min(2, minMessage).max(100, 'Use no máximo 100 caracteres.'));

export const userLastNameField = (minMessage = 'O sobrenome deve ter no mínimo 2 caracteres.') =>
    z
        .string()
        .transform((val) => capitalizeName(val))
        .pipe(z.string().min(2, minMessage).max(100, 'Use no máximo 100 caracteres.'));

export interface PasswordStrengthResult {
    score: 0 | 1 | 2 | 3 | 4;
    label: 'Vazia' | 'Fraca' | 'Razoável' | 'Boa' | 'Forte';
    checks: {
        minLength: boolean;
        hasUppercase: boolean;
        hasNumber: boolean;
        hasSymbol: boolean;
    };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
    const checks = {
        minLength: password.length >= 8,
        hasUppercase: /[A-Z]/.test(password),
        hasNumber: /[0-9]/.test(password),
        hasSymbol: SPECIAL_CHAR_REGEX.test(password),
    };

    if (!password) {
        return { score: 0, label: 'Vazia', checks };
    }

    const passed = Object.values(checks).filter(Boolean).length as 0 | 1 | 2 | 3 | 4;
    const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
        0: 'Fraca',
        1: 'Fraca',
        2: 'Razoável',
        3: 'Boa',
        4: 'Forte',
    };

    return {
        score: passed,
        label: labels[passed],
        checks,
    };
}
