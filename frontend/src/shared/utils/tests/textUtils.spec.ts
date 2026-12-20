import { describe, expect, it } from 'vitest';
import { capitalizeName, capitalizeWords } from '../capitalizeWords';
import { cn } from '../cn';
import { getInitials } from '../initials';

describe('[UNIT TEST]: utilitários de texto', () => {
    it('gera iniciais a partir do nome completo', () => {
        expect(getInitials('')).toBe('U');
        expect(getInitials('   ')).toBe('U');
        expect(getInitials('Lucas')).toBe('LU');
        expect(getInitials('Lucas Silva')).toBe('LS');
        expect(getInitials('  Ana  Maria  Souza ')).toBe('AS');
        expect(getInitials('lucas silva')).toBe('LS');
    });

    it('capitaliza palavras normalizando espaços', () => {
        expect(capitalizeWords('lucas silva')).toBe('Lucas Silva');
        expect(capitalizeWords('  joão   da   silva  ')).toBe('João Da Silva');
        expect(capitalizeWords('maria-clara')).toBe('Maria-Clara');
        expect(capitalizeWords('ÉLIDA')).toBe('Élida');
        expect(capitalizeWords('clínica são joão')).toBe('Clínica São João');
        expect(capitalizeName).toBe(capitalizeWords);
    });

    it('combina classes resolvendo conflitos do Tailwind', () => {
        expect(cn('px-2', 'px-4')).toBe('px-4');
        expect(cn('text-sm', undefined, null, false)).toBe('text-sm');
        expect(cn({ 'font-bold': true, hidden: false })).toBe('font-bold');
    });
});
