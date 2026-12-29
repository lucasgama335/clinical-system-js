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
        version: '2.0.0',
        required: true,
        title: 'Termos de Uso',
        summary: 'Regras de utilização da plataforma de gestão clínica, responsabilidades sobre prontuários e conteúdo clínico, controle de acessos, confidencialidade, comunicações e uso adequado das credenciais.',
        effectiveAt: '2026-12-29',
        content: [
            '1. Objeto e Alcance: Estes Termos regulam o acesso e o uso da plataforma Vértice, sistema de gestão clínica e financeira destinado a profissionais e equipes autorizadas de clínicas e consultórios. A plataforma abrange, conforme as funcionalidades habilitadas para a organização, cadastro de pacientes, agenda e confirmação de consultas, prontuário eletrônico, evoluções clínicas, documentos, assinatura eletrônica, orçamentos, odontograma, antropometria, visualização de tomografias, gestão financeira e repasses, fila e painel de chamadas, auditoria e comunicações por WhatsApp e e-mail.',
            '2. Credenciais e Segurança da Conta: O acesso é pessoal e intransferível. O usuário deve manter uma senha forte, utilizar autenticação em dois fatores quando disponível, não compartilhar códigos ou dispositivos confiáveis e encerrar sessões em dispositivos compartilhados. Qualquer suspeita de comprometimento de conta deve ser comunicada imediatamente ao administrador.',
            '3. Perfis, Permissões e Departamentos: O acesso a dados de pacientes, agenda, prontuários, documentos, financeiro e configurações é limitado por permissões, departamentos, vínculos e concessões temporárias de acesso. É proibido tentar contornar controles de acesso (RBAC), usar credenciais de terceiros, acessar dados sem necessidade operacional ou extrair dados em massa sem autorização.',
            '4. Responsabilidade sobre Conteúdo Clínico e Operacional: Profissionais e demais usuários são responsáveis pela veracidade, atualidade e adequação dos dados que registram, incluindo informações clínicas, evoluções, prescrições, atestados, declarações, orçamentos, valores, cobranças, repasses e comunicações. Recursos de apoio à redação por inteligência artificial, quando habilitados, apenas auxiliam o texto e não substituem a análise, a revisão e a responsabilidade do profissional habilitado. A plataforma é ferramenta de apoio e não emite diagnóstico ou prescrição de forma autônoma.',
            '5. Documentos, Assinaturas e Imagens: Documentos, contratos e evoluções podem ser enviados para assinatura eletrônica por meio de provedores integrados, e arquivos, imagens e tomografias podem ser armazenados e processados para visualização e gestão. O usuário declara possuir base legal e autorização para inserir e compartilhar esses dados na plataforma.',
            '6. Comunicações: A plataforma pode enviar comunicações transacionais por e-mail e mensagens por WhatsApp relacionadas a agendamentos, confirmações, lembretes, orientações, acompanhamento, pedidos de avaliação, aniversário, campanhas e assinatura de documentos, conforme configuração da clínica, templates aprovados e consentimentos aplicáveis. O envio a pacientes depende de consentimento válido quando exigido e cessa após revogação ou pedido de descadastro.',
            '7. Auditoria e Monitoramento: Ações críticas, acessos e alterações de dados são registrados em trilha de auditoria com identificação do usuário, data/hora, origem técnica e metadados operacionais, para fins de segurança, governança e conformidade legal. Os registros podem ser consultados por administradores autorizados e não devem ser alterados ou removidos indevidamente.',
            '8. Uso Adequado e Condutas Proibidas: É proibido usar a plataforma para finalidades ilícitas, violar sigilo profissional, inserir informações falsas, interferir na operação, explorar vulnerabilidades, contornar limites de envio ou utilizar os canais de comunicação para spam ou conteúdo não autorizado.',
            '9. Disponibilidade, Atualizações e Encerramento: A plataforma pode passar por manutenções programadas, atualizações e indisponibilidades temporárias, e funcionalidades podem ser alteradas ou descontinuadas. Alterações relevantes nestes Termos gerarão nova versão e novo aceite quando necessário. O acesso pode ser suspenso ou encerrado por violação destes Termos, risco à segurança ou determinação do controlador, preservadas as obrigações legais de guarda de registros.',
        ].join('\n\n'),
    },
    {
        type: 'privacy_policy',
        version: '2.0.0',
        required: true,
        title: 'Política de Privacidade',
        summary: 'Como tratamos dados de usuários, pacientes e registros técnicos — incluindo dados pessoais sensíveis de saúde — com finalidade, segurança, retenção e direitos previstos na LGPD.',
        effectiveAt: '2026-12-29',
        content: [
            '1. Escopo e Papéis: Esta Política descreve o tratamento de dados pessoais realizado na plataforma Vértice. A clínica ou consultório contratante atua como controlador dos dados de pacientes e de sua equipe; a plataforma atua como operadora, tratando os dados conforme as instruções do controlador e a legislação aplicável, em especial a Lei nº 13.709/2018 (LGPD).',
            '2. Dados de Usuários e Equipe: Tratamos nome, sobrenome, e-mail, telefone, cargo, perfil de acesso, departamentos, permissões, registros de sessão e acesso (endereço IP, data/hora e agente de navegação), preferências de interface, dispositivos confiáveis, segredo de autenticação em dois fatores e histórico de consentimentos.',
            '3. Dados de Pacientes e Dados Sensíveis: A plataforma armazena dados cadastrais de pacientes (nome, nome social, CPF, documentos, data de nascimento, contato, endereço, convênio, responsáveis legais e observações administrativas), registros de saúde e dados pessoais sensíveis como informações clínicas, evoluções, diagnósticos, alergias, medicações, sinais vitais, prescrições, atestados, declarações, odontograma, antropometria, imagens de tomografia, arquivos, documentos e histórico de agendamentos, atendimentos, comunicações, orçamentos e financeiro.',
            '4. Dados de Comunicação: Registramos consentimentos e revogações de comunicações (inclusive WhatsApp e e-mail), status de envio, entrega, leitura e falhas, validação de número no WhatsApp, preferências de opt-in/opt-out e o conteúdo necessário para envio de lembretes, confirmações, campanhas, automações e solicitações de assinatura.',
            '5. Finalidades e Bases Legais: Os dados são tratados para prestação e administração dos serviços clínicos e financeiros, agendamento e atendimento, manutenção de prontuário, comunicação com pacientes, segurança da informação, cumprimento de obrigações legais e regulatórias, exercício regular de direitos e, quando aplicável, consentimento do titular ou responsável legal. Dados sensíveis são tratados nas hipóteses legais específicas, inclusive proteção da saúde e tutela da saúde por profissionais de saúde e serviços de saúde.',
            '6. Segurança da Informação: Adotamos controles como hash de senhas, criptografia de segredos e payloads sensíveis, autenticação em dois fatores, sessões revogáveis, controle de permissões por perfil, departamento e vínculo, trilha de auditoria, validação de uploads, limitação de requisições e registros de segurança. Backups e arquivos podem ser protegidos por criptografia conforme a configuração da infraestrutura.',
            '7. Compartilhamento e Operadores: Dados podem ser processados por provedores de infraestrutura e armazenamento, envio de e-mail e WhatsApp, assinatura eletrônica (Autentique), recursos de apoio à redação com inteligência artificial quando habilitados e ferramentas de monitoramento, sempre limitados às finalidades e sob obrigações contratuais e de confidencialidade. Não vendemos dados pessoais.',
            '8. Retenção e Eliminação: Mantemos os dados pelo tempo necessário às finalidades, obrigações legais, regulatórias, contratuais e de guarda de prontuário e registros financeiros. Payloads temporários de envio de e-mail e WhatsApp são eliminados após a entrega ou falha definitiva; sessões, uploads temporários, itens de fila e trilhas de auditoria seguem prazos de retenção configuráveis, com expurgo periódico.',
            '9. Direitos do Titular: O titular ou responsável legal pode solicitar confirmação de tratamento, acesso, correção, portabilidade quando aplicável, informação sobre compartilhamento, revisão e revogação de consentimentos e eliminação nos limites da lei. Usuários podem consultar e gerenciar seus próprios consentimentos na área de Perfil. Solicitações de pacientes devem ser encaminhadas à clínica/controlador e ao encarregado (DPO) para avaliação e atendimento.',
            '10. Alterações: Esta Política pode ser atualizada para refletir mudanças legais, de segurança ou das funcionalidades. Alterações relevantes gerarão nova versão e novo aceite quando aplicável.',
        ].join('\n\n'),
    },
    {
        type: 'data_processing',
        version: '2.0.0',
        required: true,
        title: 'Termo de Tratamento de Dados e Confidencialidade (LGPD)',
        summary: 'Compromisso de confidencialidade, minimização, uso adequado de recursos sensíveis, rastreabilidade e proteção de dados pessoais e dados de saúde durante a operação da plataforma.',
        effectiveAt: '2026-12-29',
        content: [
            '1. Confidencialidade e Sigilo Profissional: O operador compromete-se a manter sigilo absoluto sobre dados pessoais e dados pessoais sensíveis (Art. 5º, II da LGPD), especialmente informações clínicas, dados de saúde, documentos, imagens, dados financeiros e comunicações de pacientes e da equipe, acessados durante a operação do sistema.',
            '2. Minimização e Finalidade: A consulta, alteração, exportação, impressão ou compartilhamento de registros deve restringir-se às atividades autorizadas pelo perfil, departamento, vínculo e necessidade operacional, sendo proibido coletar, registrar ou disseminar dados além do necessário à finalidade pretendida.',
            '3. Uso de Recursos Sensíveis: Recursos de assinatura eletrônica, envio de WhatsApp e e-mail, campanhas, automações, relatórios, tomografias, prontuários e apoio à redação por inteligência artificial devem ser utilizados somente conforme consentimentos, autorizações e configurações da clínica. Mensagens externas não devem conter resultados de exames, diagnósticos ou detalhes clínicos desnecessários.',
            '4. Rastreabilidade e Auditoria: Acessos e mutações sobre dados de titulares são registrados com identificação do operador, data/hora, origem técnica e metadados operacionais, podendo ser auditados pelo controlador e pelo encarregado (DPO). Remoções e alterações de registros exigem autorização e justificativa quando aplicável, respeitados os limites legais e os prazos de retenção.',
            '5. Incidentes e Comunicação: Qualquer suspeita de acesso indevido, vazamento, comprometimento de conta ou dispositivo, envio equivocado de mensagens ou uso incorreto de recursos deve ser comunicada imediatamente ao administrador e ao encarregado (DPO) para contenção, avaliação e eventual notificação aos titulares e à ANPD nos prazos legais.',
            '6. Consentimentos e Revogações: O operador deve registrar e respeitar consentimentos e revogações de pacientes (inclusive solicitações por WhatsApp, como a resposta "PARAR", e registros feitos na recepção) e da equipe, cessando os envios correspondentes e preservando o histórico de auditoria necessário.',
            '7. Responsabilidade: O operador declara ter ciência das políticas internas de segurança e privacidade, comprometendo-se a manter suas credenciais em sigilo, utilizar dispositivos seguros e não compartilhar dados fora dos canais autorizados, estando ciente de que o descumprimento pode gerar sanções administrativas, disciplinares, cíveis e criminais.',
        ].join('\n\n'),
    },
    {
        type: 'marketing',
        version: '2.0.0',
        required: false,
        title: 'Comunicações e Novidades do Produto',
        summary: 'Autorização opcional para receber comunicados sobre novas funcionalidades, melhorias, guias de uso e novidades do produto por e-mail.',
        effectiveAt: '2026-12-29',
        content: [
            '1. Escopo: Permite o envio eventual de comunicados informativos sobre atualizações, novas funcionalidades, guias de uso, boas práticas e melhorias da plataforma por e-mail.',
            '2. Comunicações Transacionais: E-mails essenciais de segurança e operação (confirmação de conta, recuperação de senha e alertas de alteração de e-mail) e comunicações a pacientes sobre consultas, cuidados e documentos independem desta autorização.',
            '3. Canais e Preferências: Os comunicados serão enviados aos canais de contato cadastrados, respeitando suas preferências e a legislação aplicável. O uso de WhatsApp para comunicações a pacientes depende do consentimento específico registrado no prontuário.',
            '4. Revogação Livre: Este consentimento é totalmente opcional e pode ser concedido ou revogado a qualquer momento no seu Perfil, sem qualquer prejuízo ao uso da plataforma.',
            '5. Atualizações: Alterações relevantes nesta política podem gerar nova versão e novo aceite.',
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
