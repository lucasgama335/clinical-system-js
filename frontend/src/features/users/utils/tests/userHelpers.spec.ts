import { describe, expect, it } from 'vitest';
import { formatUserFullName, stringSetsAreEqual } from '../userHelpers';

describe('[UNIT TEST]: utilitários de usuários', () => {
    it('compõe o nome completo', () => {
        expect(formatUserFullName({ firstName: 'Ana', lastName: 'Souza' })).toBe('Ana Souza');
        expect(formatUserFullName({ firstName: 'Ana', lastName: '' })).toBe('Ana');
        expect(formatUserFullName({ firstName: '', lastName: 'Souza' })).toBe('Souza');
        expect(formatUserFullName({ firstName: ' ', lastName: ' ' })).toBe('');
    });

    it('compara conjuntos de strings', () => {
        expect(stringSetsAreEqual([], [])).toBe(true);
        expect(stringSetsAreEqual(['a', 'b'], ['b', 'a'])).toBe(true);
        expect(stringSetsAreEqual(['a', 'b'], ['a'])).toBe(false);
        expect(stringSetsAreEqual(['a', 'c'], ['a', 'b'])).toBe(false);
    });
});
