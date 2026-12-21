import { ConsentType, UserConsent } from '../types/consents.types';

export interface ConsentPolicyDefinition {
    type: ConsentType;
    version: string;
    required: boolean;
    title: string;
    summary: string;
    content: string;
    effectiveAt: string;
}

export const CONSENT_POLICIES: readonly ConsentPolicyDefinition[] = [
    {
        type: 'terms_of_service',
        version: '1.0.2',
        required: true,
        title: 'Termos de Uso',
        summary: 'Regras de utilização da plataforma, responsabilidades de acesso, confidencialidade e uso adequado das credenciais.',
        effectiveAt: '2026-12-01',
        content: [
            '1. Objeto: Estes Termos regulam o acesso e uso da plataforma Vértice pelos usuários autorizados.',
            '2. Credenciais e Sigilo: O acesso é pessoal e intransferível. O usuário compromete-se a proteger sua senha, utilizar autenticação em dois fatores quando aplicável e encerrar sessões em dispositivos compartilhados.',
            '3. Uso Adequado: É proibido tentar contornar controles de permissão (RBAC), extrair dados em massa sem autorização ou compartilhar informações sigilosas fora das finalidades institucionais.',
            '4. Auditoria: Ações críticas realizadas na plataforma são registradas em trilha de auditoria para fins de segurança, governança e conformidade legal.',
            '5. Atualizações: Alterações relevantes nestes Termos gerarão uma nova versão e exigirão novo aceite para continuidade do uso.',
        ].join('\n\n'),
    },
    {
        type: 'privacy_policy',
        version: '1.0.0',
        required: true,
        title: 'Política de Privacidade',
        summary: 'Como coletamos, armazenamos, protegemos e eliminamos seus dados cadastrais e registros técnicos conforme a LGPD.',
        effectiveAt: '2026-12-01',
        content: [
            '1. Dados Coletados: Tratamos nome, sobrenome, e-mail, telefone (opcional), registros de sessão, endereço IP e agente de navegação estritamente para autenticação, segurança e operação do sistema.',
            '2. Finalidade e Base Legal: O tratamento ocorre para execução do serviço contratado, cumprimento de obrigação legal e proteção contra fraudes (Lei nº 13.709/2018 — LGPD).',
            '3. Segurança e Retenção: Senhas e tokens são armazenados exclusivamente em formato criptográfico irreversível. Registros técnicos e trilhas de auditoria seguem prazos de retenção configurados com expurgo automático.',
            '4. Direitos do Titular: Você pode consultar seus dados cadastrais, revisar consentimentos ativos e histórico completo ou solicitar a revogação de consentimentos na área de Perfil.',
        ].join('\n\n'),
    },
    {
        type: 'data_processing',
        version: '1.0.0',
        required: true,
        title: 'Termo de Tratamento de Dados e Confidencialidade (LGPD)',
        summary: 'Compromisso de tratamento seguro, minimização e sigilo sobre dados pessoais e sensíveis operados na plataforma.',
        effectiveAt: '2026-12-01',
        content: [
            '1. Confidencialidade: O operador compromete-se a manter sigilo absoluto sobre quaisquer dados pessoais ou dados pessoais sensíveis (Art. 5º, II da LGPD) acessados durante a operação do sistema.',
            '2. Minimização e Finalidade: A consulta, alteração ou exportação de registros deve restringir-se estritamente às atividades autorizadas pelo perfil e departamento do usuário.',
            '3. Rastreabilidade: Acessos e mutações sobre dados de titulares são registrados com identificação do operador, data/hora e origem técnica, podendo ser auditados pelo controlador e encarregado (DPO).',
            '4. Incidentes: Qualquer suspeita de acesso indevido ou comprometimento de conta deve ser comunicada imediatamente ao administrador.',
        ].join('\n\n'),
    },
    {
        type: 'marketing',
        version: '1.0.0',
        required: false,
        title: 'Comunicações e Novidades do Produto',
        summary: 'Autorização opcional para receber comunicados sobre novas funcionalidades, melhorias e avisos não críticos por e-mail.',
        effectiveAt: '2026-12-01',
        content: [
            '1. Escopo: Permite o envio eventual de comunicados informativos sobre atualizações de recursos, guias de uso e melhorias na plataforma.',
            '2. Comunicações Transacionais: E-mails essenciais de segurança (confirmação de conta, recuperação de senha e alertas de alteração de e-mail) independem desta autorização.',
            '3. Revogação Livre: Este consentimento é totalmente opcional e pode ser concedido ou revogado a qualquer momento no seu Perfil sem qualquer prejuízo ao uso da plataforma.',
        ].join('\n\n'),
    },
];

export function getConsentPolicy(type: ConsentType, catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES): ConsentPolicyDefinition | undefined {
    return catalog.find((policy) => policy.type === type);
}

export function getRequiredConsentPolicies(catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES): ConsentPolicyDefinition[] {
    return catalog.filter((policy) => policy.required);
}

export function getRequiredConsentsFingerprint(catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES): string {
    return getRequiredConsentPolicies(catalog)
        .map((policy) => `${policy.type}@${policy.version}`)
        .sort()
        .join('|');
}

export function computePendingRequiredPolicies(activeConsents: readonly UserConsent[], catalog: readonly ConsentPolicyDefinition[] = CONSENT_POLICIES): ConsentPolicyDefinition[] {
    const activeByType = new Map<ConsentType, UserConsent>();
    for (const consent of activeConsents) {
        if (consent.revokedAt === null && !activeByType.has(consent.type)) {
            activeByType.set(consent.type, consent);
        }
    }

    return getRequiredConsentPolicies(catalog).filter((policy) => {
        const active = activeByType.get(policy.type);
        return !active || active.version !== policy.version;
    });
}
