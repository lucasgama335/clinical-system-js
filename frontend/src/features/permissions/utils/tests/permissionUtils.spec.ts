import { describe, expect, it } from 'vitest';
import type { ApiPermission } from '../../types';
import { extractPermissionResource, groupPermissionsByResource } from '../permissionUtils';

function makePermission(code: string): ApiPermission {
    return {
        id: `id-${code}`,
        code,
        description: code,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
    };
}

describe('[UNIT TEST]: utilitários de permissões', () => {
    it('extrai o recurso antes dos dois-pontos', () => {
        expect(extractPermissionResource('patients:show')).toBe('patients');
        expect(extractPermissionResource('audit-logs:show')).toBe('audit-logs');
        expect(extractPermissionResource('single')).toBe('single');
        expect(extractPermissionResource(':show')).toBe('geral');
        expect(extractPermissionResource('')).toBe('geral');
    });

    it('agrupa permissões por recurso em ordem alfabética', () => {
        const groups = groupPermissionsByResource([
            makePermission('users:show'),
            makePermission('patients:show'),
            makePermission('patients:create'),
            makePermission('audit-logs:show'),
        ]);

        expect(groups.map(([resource]) => resource)).toEqual(['audit-logs', 'patients', 'users']);
        const patients = groups.find(([resource]) => resource === 'patients');
        expect(patients?.[1].map((permission) => permission.code)).toEqual([
            'patients:show',
            'patients:create',
        ]);
    });

    it('retorna lista vazia sem permissões', () => {
        expect(groupPermissionsByResource([])).toEqual([]);
    });
});
