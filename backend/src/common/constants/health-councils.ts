export const HEALTH_COUNCIL_CODES = [
    'CRM',
    'COREN',
    'CRO',
    'CRP',
    'CRN',
    'CREFITO',
    'CRF',
    'CRFa',
    'CRBM',
    'CREF',
    'CRESS',
    'CRBio',
    'CRMV',
    'CRTR',
    'CRQ',
] as const;

export type HealthCouncilCode = (typeof HEALTH_COUNCIL_CODES)[number];

export interface ProfessionalCouncilInput {
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
}

export function formatProfessionalCouncilLabel(input: ProfessionalCouncilInput): string | null {
    const type = input.professionalCouncilType?.trim() || null;
    const state = input.professionalCouncilState?.trim().toUpperCase() || null;
    const number = input.professionalCouncilNumber?.trim() || null;
    const rqe = input.professionalRqe?.trim() || null;

    const councilPart = type && state && number ? `${type}-${state} ${number}` : null;
    const rqePart = rqe ? `RQE ${rqe}` : null;

    if (councilPart && rqePart) {
        return `${councilPart} · ${rqePart}`;
    }
    return councilPart ?? rqePart ?? null;
}
