export interface PatientCommunicationConsentPolicy {
    version: string;
    title: string;
    summary: string;
    content: string;
    effectiveAt: string;
}

/**
 * Catálogo versionado do termo de consentimento para comunicações com o paciente
 * (WhatsApp como canal principal e e-mail como fallback em caso de falha).
 * O registro é digital, feito na recepção e vinculado ao prontuário.
 */
export const PATIENT_COMMUNICATION_CONSENT_POLICIES: readonly PatientCommunicationConsentPolicy[] = [
    {
        version: '1.0',
        title: 'Consentimento para comunicações sobre consultas e cuidados',
        summary: 'Autorização para receber, pelo WhatsApp e por e-mail (em caso de falha), lembretes de consulta, convites de retorno e orientações gerais de preparo e cuidado.',
        effectiveAt: '2026-12-21',
        content: [
            'Autorizo a clínica a enviar comunicações pelo WhatsApp e, em caso de falha, pelo e-mail informado, exclusivamente sobre:',
            '1. Lembretes e confirmações de consultas agendadas;',
            '2. Convites para retorno e acompanhamento;',
            '3. Orientações gerais de preparo e cuidado pré e pós-atendimento.',
            'Estou ciente de que essas mensagens são um lembrete, não substituem o atendimento e não contêm resultados de exames nem diagnósticos. Posso cancelar este consentimento a qualquer momento respondendo "PARAR" no WhatsApp ou solicitando na recepção da clínica.',
            'Versão 1.0 — vigente desde 21/12/2026.',
        ].join('\n\n'),
    },
];

export function getCurrentPatientCommunicationConsentPolicy(): PatientCommunicationConsentPolicy {
    return PATIENT_COMMUNICATION_CONSENT_POLICIES[0];
}

export function isCurrentPatientCommunicationConsentVersion(version: string): boolean {
    return getCurrentPatientCommunicationConsentPolicy().version === version;
}
