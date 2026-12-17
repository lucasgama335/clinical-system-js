export const HEALTH_COUNCILS = [
    { code: 'CRM', name: 'Conselho Regional de Medicina' },
    { code: 'COREN', name: 'Conselho Regional de Enfermagem' },
    { code: 'CRO', name: 'Conselho Regional de Odontologia' },
    { code: 'CRP', name: 'Conselho Regional de Psicologia' },
    { code: 'CRN', name: 'Conselho Regional de Nutricionistas' },
    { code: 'CREFITO', name: 'Conselho Regional de Fisioterapia e Terapia Ocupacional' },
    { code: 'CRF', name: 'Conselho Regional de Farmácia' },
    { code: 'CRFa', name: 'Conselho Regional de Fonoaudiologia' },
    { code: 'CRBM', name: 'Conselho Regional de Biomedicina' },
    { code: 'CREF', name: 'Conselho Regional de Educação Física' },
    { code: 'CRESS', name: 'Conselho Regional de Serviço Social' },
    { code: 'CRBio', name: 'Conselho Regional de Biologia' },
    { code: 'CRMV', name: 'Conselho Regional de Medicina Veterinária' },
    { code: 'CRTR', name: 'Conselho Regional de Técnicos em Radiologia' },
    { code: 'CRQ', name: 'Conselho Regional de Química' },
] as const;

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

export const BRAZILIAN_UFS = [
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'MG',
    'PA',
    'PB',
    'PR',
    'PE',
    'PI',
    'RJ',
    'RN',
    'RS',
    'RO',
    'RR',
    'SC',
    'SP',
    'SE',
    'TO',
] as const;

export interface ProfessionalCouncilFields {
    professionalCouncilType?: string | null;
    professionalCouncilState?: string | null;
    professionalCouncilNumber?: string | null;
    professionalRqe?: string | null;
}

export function formatProfessionalCouncilLabel(
    input: ProfessionalCouncilFields | null | undefined,
): string | null {
    if (!input) return null;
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
