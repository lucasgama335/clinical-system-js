export interface SystemWhatsappTemplateDefinition {
    slug: string;
    name: string;
    category: 'alert' | 'recommendation' | 'recall';
    variants: string[];
    guardianVariants: string[];
    /** Fallback por e-mail: presente apenas em lembretes e recomendações com versão de e-mail equivalente. */
    emailSubject: string | null;
    emailHtmlBody: string | null;
}

export interface SystemWhatsappAutomationRuleDefinition {
    name: string;
    category: 'alert' | 'recommendation';
    trigger: 'appointment_created' | 'appointment_confirmation_before' | 'appointment_reminder_before' | 'appointment_completed_after' | 'patient_birthday';
    offsetMinutes: number;
    templateSlug: string;
}

/** Templates padrão antigos, substituídos pelas novas automações (removidos/desativados no seed). */
export const OBSOLETE_WHATSAPP_TEMPLATE_SLUGS: readonly string[] = ['appointment-reminder-24h', 'appointment-reminder-3h', 'post-visit-general', 'recall-periodic'];

export const SYSTEM_WHATSAPP_TEMPLATES: readonly SystemWhatsappTemplateDefinition[] = [
    {
        slug: 'appointment-created-notice',
        name: 'Aviso de agendamento',
        category: 'alert',
        variants: [
            'Olá, {{primeiro_nome}}! Sua consulta com {{profissional}} foi agendada para {{data}} às {{hora}}. Em caso de dúvida, fale com a recepção da {{clinica_nome}}.',
            'Oi, {{primeiro_nome}}! Agendamento confirmado na agenda: {{data}} às {{hora}} com {{profissional}}. Até lá!',
            '{{primeiro_nome}}, seu horário com {{profissional}} foi marcado para {{dia_semana}}, {{data}}, às {{hora}}. Anote na agenda!',
        ],
        guardianVariants: [
            'Olá! A consulta de {{primeiro_nome}} com {{profissional}} foi agendada para {{data}} às {{hora}}, na {{clinica_nome}}.',
            'Oi! Agendamos a consulta de {{primeiro_nome}} para {{data}} às {{hora}} com {{profissional}}. Em caso de dúvida, fale com a recepção.',
        ],
        emailSubject: null,
        emailHtmlBody: null,
    },
    {
        slug: 'appointment-confirm-request',
        name: 'Confirmação de consulta (link)',
        category: 'alert',
        variants: [
            'Olá, {{primeiro_nome}}! Sua consulta com {{profissional}} está marcada para {{data}} às {{hora}}. Para confirmar sua presença, acesse o link: {{link_confirmacao}}',
            'Oi, {{primeiro_nome}}! Confirme sua consulta de {{data}} às {{hora}} com {{profissional}} pelo link: {{link_confirmacao}}',
            '{{primeiro_nome}}, lembrete da {{clinica_nome}}: confirme sua presença na consulta de {{data}} às {{hora}} acessando {{link_confirmacao}}',
        ],
        guardianVariants: [
            'Olá! A consulta de {{primeiro_nome}} com {{profissional}} está marcada para {{data}} às {{hora}}. Para confirmar a presença, acesse: {{link_confirmacao}}',
            'Oi! Confirme a consulta de {{primeiro_nome}} em {{data}} às {{hora}} pelo link: {{link_confirmacao}}',
        ],
        emailSubject: null,
        emailHtmlBody: null,
    },
    {
        slug: 'appointment-reminder',
        name: 'Lembrete de consulta (confirmada)',
        category: 'alert',
        variants: [
            '{{primeiro_nome}}, sua consulta com {{profissional}} é hoje às {{hora}}. Esperamos você na {{clinica_nome}}!',
            'Oi, {{primeiro_nome}}! Lembrete rápido: hoje, às {{hora}}, você tem horário confirmado com {{profissional}}. Até já!',
            'Olá, {{primeiro_nome}}. Estamos aguardando você hoje às {{hora}} para a consulta com {{profissional}}. Chegue com 15 minutos de antecedência, por favor.',
        ],
        guardianVariants: [
            'Olá! Lembrete rápido: a consulta de {{primeiro_nome}} com {{profissional}} é hoje, às {{hora}}, na {{clinica_nome}}.',
            'Oi! Hoje, às {{hora}}, {{primeiro_nome}} tem consulta confirmada com {{profissional}}. Esperamos vocês!',
        ],
        emailSubject: 'Sua consulta é hoje às {{hora}}',
        emailHtmlBody:
            '<p>Olá, {{primeiro_nome}}!</p><p>Lembrete rápido: sua consulta com <strong>{{profissional}}</strong> é hoje, às <strong>{{hora}}</strong>, na {{clinica_nome}}.</p>',
    },
    {
        slug: 'patient-birthday',
        name: 'Mensagem de aniversário',
        category: 'recommendation',
        variants: [
            'Feliz aniversário, {{primeiro_nome}}! A equipe da {{clinica_nome}} deseja a você um dia especial e muita saúde. Parabéns!',
            'Oi, {{primeiro_nome}}! Hoje é dia de comemorar! A equipe da {{clinica_nome}} manda um abraço e os melhores votos de felicidades.',
            '{{primeiro_nome}}, parabéns pelo seu aniversário! Que venha mais um ano com muita saúde e alegria. Um abraço da equipe da {{clinica_nome}}.',
        ],
        guardianVariants: [
            'Olá! A equipe da {{clinica_nome}} deseja um feliz aniversário para {{primeiro_nome}}, com muita saúde e alegria!',
            'Oi! Hoje é aniversário de {{primeiro_nome}}! Deixamos aqui os parabéns e os melhores votos da equipe da {{clinica_nome}}.',
        ],
        emailSubject: 'Feliz aniversário, {{primeiro_nome}}!',
        emailHtmlBody: '<p>Olá, {{primeiro_nome}}!</p><p>A equipe da <strong>{{clinica_nome}}</strong> deseja a você um feliz aniversário, com muita saúde e alegria!</p>',
    },
    {
        slug: 'post-visit-review',
        name: 'Avaliação pós-consulta',
        category: 'recommendation',
        variants: [
            'Olá, {{primeiro_nome}}! Obrigado pela visita à {{clinica_nome}}. Sua opinião é muito importante para nós: avalie seu atendimento em {{link_avaliacao}}',
            'Oi, {{primeiro_nome}}! Como foi sua experiência na {{clinica_nome}}? Conte para a gente avaliando o atendimento em {{link_avaliacao}}. Leva menos de um minuto!',
            '{{primeiro_nome}}, esperamos que tenha sido bem atendido(a) na {{clinica_nome}}. Se puder, deixe sua avaliação em {{link_avaliacao}} — ela nos ajuda a melhorar sempre.',
        ],
        guardianVariants: [
            'Olá! Como foi o atendimento de {{primeiro_nome}} na {{clinica_nome}}? Sua avaliação nos ajuda a melhorar: {{link_avaliacao}}',
            'Oi! Esperamos que o atendimento de {{primeiro_nome}} na {{clinica_nome}} tenha sido ótimo. Se puder, avalie sua experiência em {{link_avaliacao}}.',
        ],
        emailSubject: 'Como foi sua experiência na {{clinica_nome}}?',
        emailHtmlBody:
            '<p>Olá, {{primeiro_nome}}!</p><p>Obrigado pela visita à <strong>{{clinica_nome}}</strong>. Sua opinião é muito importante para nós: avalie seu atendimento em <a href="{{link_avaliacao}}">{{link_avaliacao}}</a>.</p>',
    },
];

export const SYSTEM_WHATSAPP_AUTOMATION_RULES: readonly SystemWhatsappAutomationRuleDefinition[] = [
    {
        name: 'Aviso de agendamento',
        category: 'alert',
        trigger: 'appointment_created',
        offsetMinutes: 0,
        templateSlug: 'appointment-created-notice',
    },
    {
        name: 'Confirmação de consulta (1 dia antes)',
        category: 'alert',
        trigger: 'appointment_confirmation_before',
        offsetMinutes: 1440,
        templateSlug: 'appointment-confirm-request',
    },
    {
        name: 'Lembrete de consulta (3 horas antes)',
        category: 'alert',
        trigger: 'appointment_reminder_before',
        offsetMinutes: 180,
        templateSlug: 'appointment-reminder',
    },
    {
        name: 'Aniversário do paciente',
        category: 'recommendation',
        trigger: 'patient_birthday',
        offsetMinutes: 0,
        templateSlug: 'patient-birthday',
    },
    {
        name: 'Avaliação pós-consulta',
        category: 'recommendation',
        trigger: 'appointment_completed_after',
        offsetMinutes: 120,
        templateSlug: 'post-visit-review',
    },
];
