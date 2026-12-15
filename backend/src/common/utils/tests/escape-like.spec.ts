import { describe, expect, it } from 'vitest';
import { escapeLikePattern } from '../escape-like';

describe('[UNIT TEST]: Util - escapeLikePattern', () => {
    it('deve escapar barra invertida, porcentagem e sublinhado para buscas literais em ILIKE', () => {
        expect(escapeLikePattern('100%_test\\path')).toBe('100\\%\\_test\\\\path');
        expect(escapeLikePattern('users:read_all')).toBe('users:read\\_all');
        expect(escapeLikePattern('%%')).toBe('\\%\\%');
    });

    it('deve manter textos sem curingas inalterados', () => {
        expect(escapeLikePattern('Financeiro')).toBe('Financeiro');
        expect(escapeLikePattern('ana.silva@example.com')).toBe('ana.silva@example.com');
        expect(escapeLikePattern('')).toBe('');
    });
});
