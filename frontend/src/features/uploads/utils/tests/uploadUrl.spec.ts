import { describe, expect, it } from 'vitest';
import { resolveApiClientPath } from '../uploadUrl';

describe('[UNIT TEST]: resolução de URLs de upload', () => {
    it('mantém a URL quando não há baseURL', () => {
        expect(resolveApiClientPath('/api/uploads/init')).toBe('/api/uploads/init');
        expect(resolveApiClientPath('/api/uploads/init', undefined)).toBe('/api/uploads/init');
        expect(resolveApiClientPath('/api/uploads/init', '')).toBe('/api/uploads/init');
    });

    it('remove o prefixo /api quando o cliente já aponta para /api', () => {
        expect(resolveApiClientPath('/api/uploads/init', '/api')).toBe('/uploads/init');
        expect(resolveApiClientPath('/api/uploads/u1/content', '/api/')).toBe(
            '/uploads/u1/content',
        );
        expect(resolveApiClientPath('/api/uploads/u1/binary', 'https://api.exemplo.com/api/')).toBe(
            '/uploads/u1/binary',
        );
    });

    it('mantém a URL quando o prefixo não corresponde ao baseURL', () => {
        expect(resolveApiClientPath('/api/uploads/init', 'https://api.exemplo.com')).toBe(
            '/api/uploads/init',
        );
        expect(resolveApiClientPath('/uploads/init', '/api')).toBe('/uploads/init');
        expect(resolveApiClientPath('/api/uploads/init', '/api/v1')).toBe('/api/uploads/init');
    });
});
