import { describe, expect, it } from 'vitest';
import { isValidCpf, maskCpfForList, normalizeDigits } from '../cpf';

describe('[UNIT TEST]: Util - cpf (normalizeDigits, isValidCpf & maskCpfForList)', () => {
    describe('normalizeDigits', () => {
        it('deve remover qualquer caractere não numérico preservando apenas dígitos', () => {
            expect(normalizeDigits('529.982.247-25')).toBe('52998224725');
            expect(normalizeDigits('(79) 99568-8563')).toBe('79995688563');
            expect(normalizeDigits('49.200-000')).toBe('49200000');
            expect(normalizeDigits('abc-!@#')).toBe('');
        });
    });

    describe('isValidCpf', () => {
        it.each([
            '52998224725',
            '529.982.247-25',
            '11144477735',
            '111.444.777-35',
            // Casos de borda em que (soma * 10) % 11 === 10 e o dígito verificador vira 0
            '12345678909',
            '123.456.789-09',
            '39053344705',
            '390.533.447-05',
        ])('deve aceitar CPF válido (%s)', (validCpf) => {
            expect(isValidCpf(validCpf)).toBe(true);
        });

        it.each([
            '00000000000',
            '11111111111',
            '22222222222',
            '33333333333',
            '44444444444',
            '55555555555',
            '66666666666',
            '77777777777',
            '88888888888',
            '99999999999',
            '111.111.111-11',
        ])('deve rejeitar sequências de 11 dígitos repetidos (%s)', (repeatedCpf) => {
            expect(isValidCpf(repeatedCpf)).toBe(false);
        });

        it.each([
            '',
            '123',
            '5299822472',
            '529982247250',
            '52998224715', // 1º dígito verificador incorreto
            '52998224724', // 2º dígito verificador incorreto
            '12345678900',
            'abc.def.ghi-jk',
        ])('deve rejeitar CPF malformado ou com dígitos verificadores inválidos (%s)', (invalidCpf) => {
            expect(isValidCpf(invalidCpf)).toBe(false);
        });
    });

    describe('maskCpfForList', () => {
        it('LGPD: deve mascarar os 3 primeiros e os 2 últimos dígitos preservando os 6 dígitos centrais', () => {
            expect(maskCpfForList('52998224725')).toBe('***.982.247-**');
            expect(maskCpfForList('529.982.247-25')).toBe('***.982.247-**');
            expect(maskCpfForList('11144477735')).toBe('***.444.777-**');
        });

        it('deve retornar máscara integral para valores fora do comprimento de 11 dígitos', () => {
            expect(maskCpfForList('')).toBe('***.***.***-**');
            expect(maskCpfForList('12345')).toBe('***.***.***-**');
            expect(maskCpfForList('123456789012')).toBe('***.***.***-**');
        });
    });
});
