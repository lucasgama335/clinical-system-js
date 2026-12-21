import type { ApiPermission } from '../types';

export function extractPermissionResource(code: string): string {
    const [resource] = code.split(':');
    return resource || 'geral';
}

export function groupPermissionsByResource(
    permissions: readonly ApiPermission[],
): [string, ApiPermission[]][] {
    const map = new Map<string, ApiPermission[]>();

    for (const perm of permissions) {
        const resource = extractPermissionResource(perm.code);
        const list = map.get(resource) ?? [];
        list.push(perm);
        map.set(resource, list);
    }

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
}
