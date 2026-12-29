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
        version: '2.0',
        title: 'Consentimento para comunicações sobre consultas, cuidados e acompanhamento',
        summary: 'Autorização para receber, pelo WhatsApp e por e-mail em caso de falha, avisos e lembretes de consulta, orientações de cuidado, convites de retorno, mensagem de aniversário, pedido de avaliação e campanhas de acompanhamento definidas pela clínica.',
        effectiveAt: '2026-12-29',
        content: [
            'Eu, na qualidade de paciente ou de responsável legal, autorizo a clínica a enviar comunicações pelo WhatsApp e, em caso de falha ou indisponibilidade do canal, pelo e-mail informado, exclusivamente sobre:',
            '1. Avisos, confirmações e lembretes de consultas agendadas, remarcações e cancelamentos;',
            '2. Convites para retorno, recall e acompanhamento de cuidados;',
            '3. Orientações gerais de preparo e cuidado pré e pós-atendimento;',
            '4. Mensagem de aniversário e pedido de avaliação do atendimento, quando habilitados pela clínica;',
            '5. Campanhas de acompanhamento definidas pela clínica, incluindo pacientes sem consulta recente ou filtrados por departamento, profissional ou tipo de atendimento.',
            'Estou ciente de que:',
            '• As mensagens podem ser enviadas automaticamente, em horários e limites definidos pela clínica, com intervalos e pausas para prevenir excesso de envios;',
            '• Essas mensagens são de caráter informativo e de lembrete, não substituem o atendimento e não contêm resultados de exames, diagnósticos nem detalhes clínicos desnecessários;',
            '• Posso revogar este consentimento a qualquer momento respondendo "PARAR" no WhatsApp, solicitando na recepção da clínica ou atualizando meu cadastro, quando deixarei de receber essas comunicações;',
            '• O aceite e eventual revogação ficam registrados no prontuário com data, hora, usuário responsável e versão deste termo;',
            'Versão 2.0 — vigente desde 29/12/2026.',
        ].join('\n\n'),
    },
];

export function getCurrentPatientCommunicationConsentPolicy(): PatientCommunicationConsentPolicy {
    return PATIENT_COMMUNICATION_CONSENT_POLICIES[0];
}

export function isCurrentPatientCommunicationConsentVersion(version: string): boolean {
    return getCurrentPatientCommunicationConsentPolicy().version === version;
}
