import type { ApiClinicalService } from '../types';
import { CLINICAL_SERVICE_CATEGORY_LABELS, CLINICAL_SERVICE_TYPE_LABELS } from './money';

export function formatClinicalServiceTypeLine(
    service: Pick<ApiClinicalService, 'category' | 'serviceType'>,
): string {
    const categoryLabel = CLINICAL_SERVICE_CATEGORY_LABELS[service.category];
    if (!service.serviceType) {
        return categoryLabel;
    }
    return `${categoryLabel} · ${CLINICAL_SERVICE_TYPE_LABELS[service.serviceType]}`;
}

export function formatClinicalServiceLinks(
    service: Pick<ApiClinicalService, 'departments' | 'professionals'>,
): string | null {
    const parts: string[] = [];

    if (service.professionals.length > 0) {
        const label = service.professionals.length === 1 ? 'Profissional' : 'Profissionais';
        parts.push(`${label}: ${service.professionals.map((professional) => professional.name).join(', ')}`);
    }

    if (service.departments.length > 0) {
        const label = service.departments.length === 1 ? 'Departamento' : 'Departamentos';
        parts.push(`${label}: ${service.departments.map((department) => department.name).join(', ')}`);
    }

    return parts.length > 0 ? parts.join(' · ') : null;
}

export function buildClinicalServiceSearchText(
    service: Pick<ApiClinicalService, 'name' | 'category' | 'serviceType' | 'departments' | 'professionals'>,
    includeLinks = false,
): string {
    const parts = [service.name, formatClinicalServiceTypeLine(service)];
    if (includeLinks) {
        const links = formatClinicalServiceLinks(service);
        if (links) parts.push(links);
    }
    return parts.join(' ');
}
