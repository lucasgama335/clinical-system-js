import { describe, expect, it } from 'vitest';
import {
    applyMask,
    formatCpfDisplay,
    formatCpfMask,
    formatPhoneMask,
    formatZipCodeMask,
    isValidCpf,
    MASK_FORMATTERS,
    normalizeDigits,
} from '../masks';

describe('[UNIT TEST]: utilitários de máscara', () => {
    it('remove caracteres não numéricos', () => {
        expect(normalizeDigits('529.982.247-25')).toBe('52998224725');
        expect(normalizeDigits('(11) 99999-9999')).toBe('11999999999');
        expect(normalizeDigits('abc')).toBe('');
    });

    it('formata CPF progressivamente', () => {
        expect(formatCpfMask('')).toBe('');
        expect(formatCpfMask('123')).toBe('123');
        expect(formatCpfMask('1234')).toBe('123.4');
        expect(formatCpfMask('123456')).toBe('123.456');
        expect(formatCpfMask('1234567')).toBe('123.456.7');
        expect(formatCpfMask('12345678901')).toBe('123.456.789-01');
    });

    it('trunca o CPF em 11 dígitos', () => {
        expect(formatCpfMask('123456789012345')).toBe('123.456.789-01');
    });

    it('preserva CPF já mascarado pelo backend', () => {
        expect(formatCpfDisplay('***.982.247-**')).toBe('***.982.247-**');
        expect(formatCpfDisplay('  52998224725  ')).toBe('529.982.247-25');
        expect(formatCpfDisplay('   ')).toBe('');
    });

    it('valida CPF pelos dígitos verificadores', () => {
        expect(isValidCpf('529.982.247-25')).toBe(true);
        expect(isValidCpf('52998224724')).toBe(false);
        expect(isValidCpf('11111111111')).toBe(false);
        expect(isValidCpf('123')).toBe(false);
    });

    it('formata telefone fixo e celular', () => {
        expect(formatPhoneMask('')).toBe('');
        expect(formatPhoneMask('1')).toBe('(1');
        expect(formatPhoneMask('11')).toBe('(11');
        expect(formatPhoneMask('119')).toBe('(11) 9');
        expect(formatPhoneMask('113333')).toBe('(11) 3333');
        expect(formatPhoneMask('1133334444')).toBe('(11) 3333-4444');
        expect(formatPhoneMask('11999998888')).toBe('(11) 99999-8888');
    });

    it('formata CEP', () => {
        expect(formatZipCodeMask('')).toBe('');
        expect(formatZipCodeMask('01310')).toBe('01310');
        expect(formatZipCodeMask('01310100')).toBe('01310-100');
        expect(formatZipCodeMask('013101009999')).toBe('01310-100');
    });

    it('aplica a máscara conforme o tipo', () => {
        expect(applyMask('52998224725', 'cpf')).toBe('529.982.247-25');
        expect(applyMask('11999998888', 'phone')).toBe('(11) 99999-8888');
        expect(applyMask('01310100', 'zipCode')).toBe('01310-100');
        expect(MASK_FORMATTERS.cpf).toBe(formatCpfMask);
    });
});
