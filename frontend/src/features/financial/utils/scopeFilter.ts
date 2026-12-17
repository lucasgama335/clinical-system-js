import type { ApiScopedLinkItem } from '../types';

export interface ScopedEntityLinks {
    departments: readonly ApiScopedLinkItem[];
    professionals: readonly ApiScopedLinkItem[];
}

export interface ScopeFilterContext {
    professionalIds?: readonly string[];
    departmentIds?: readonly string[];
}

export function matchesProfessionalOrDepartmentScope(
    entity: ScopedEntityLinks,
    context: ScopeFilterContext,
): boolean {
    if (entity.departments.length === 0 && entity.professionals.length === 0) {
        return true;
    }

    const profSet = new Set((context.professionalIds ?? []).filter(Boolean));
    const deptSet = new Set((context.departmentIds ?? []).filter(Boolean));

    if (profSet.size === 0 && deptSet.size === 0) {
        return true;
    }

    if (entity.professionals.some((p) => profSet.has(p.id))) {
        return true;
    }

    if (entity.departments.some((d) => deptSet.has(d.id))) {
        return true;
    }

    return false;
}
