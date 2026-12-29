export const AUDIT_ENTITY_OPTIONS = [
    { value: 'patient', label: 'Paciente' },
    { value: 'patient_clinical_profile', label: 'Perfil clínico do paciente' },
    { value: 'patient_clinical_evolution', label: 'Evolução clínica do paciente' },
    { value: 'patient_document', label: 'Documento do paciente' },
    { value: 'document_signature_request', label: 'Solicitação de assinatura digital' },
    { value: 'patient_odontogram', label: 'Odontograma do paciente' },
    { value: 'patient_anthropometry', label: 'Avaliação corporal do paciente' },
    { value: 'patient_budget', label: 'Orçamento do paciente' },
    { value: 'patient_budget_contract', label: 'Contrato do orçamento' },
    { value: 'budget_contract_template', label: 'Modelo de contrato do orçamento' },
    { value: 'patient_file', label: 'Arquivo do paciente' },
    { value: 'patient_tomography', label: 'Tomografia do paciente' },
    { value: 'patient_tomography_import', label: 'Importação de tomografia' },
    { value: 'patient_access_grant', label: 'Permissão de acesso ao paciente' },
    { value: 'clinical_evolution_grant', label: 'Autorização de leitura clínica' },
    { value: 'evolution', label: 'Evolução clínica' },
    { value: 'appointment', label: 'Agendamento' },
    { value: 'appointment_grant', label: 'Autorização de agenda' },
    { value: 'clinical_service', label: 'Serviço clínico' },
    { value: 'service_location', label: 'Local de atendimento' },
    { value: 'payment_method', label: 'Meio de pagamento' },
    { value: 'professional_commission', label: 'Regra de repasse' },
    { value: 'financial_order', label: 'Lançamento financeiro' },
    { value: 'professional_payout', label: 'Lote de repasse' },
    { value: 'user', label: 'Usuário' },
    { value: 'department', label: 'Departamento' },
    { value: 'notice', label: 'Aviso' },
    { value: 'financial_partner', label: 'Cliente / Fornecedor' },
    { value: 'expense_category', label: 'Categoria de despesa' },
    { value: 'financial_expense', label: 'Despesa da clínica' },
    { value: 'recurring_expense', label: 'Despesa recorrente' },
    { value: 'permission', label: 'Permissão' },
    { value: 'permission_template', label: 'Modelo de permissões' },
    { value: 'consent', label: 'Consentimento' },
    { value: 'session', label: 'Sessão' },
    { value: 'trusted_device', label: 'Dispositivo confiável' },
    { value: 'route', label: 'Rota / Acesso' },
    { value: 'tv_display', label: 'Painel de TV' },
    { value: 'tv_display_device', label: 'TV do painel' },
    { value: 'queue_ticket', label: 'Senha de atendimento' },
    { value: 'upload', label: 'Upload / Arquivo' },
    { value: 'metrics', label: 'Métricas' },
    { value: 'whatsapp_session', label: 'Sessão do WhatsApp' },
    { value: 'whatsapp_template', label: 'Template do WhatsApp' },
    { value: 'whatsapp_automation_rule', label: 'Automação do WhatsApp' },
    { value: 'whatsapp_campaign', label: 'Campanha do WhatsApp' },
    { value: 'whatsapp_message', label: 'Mensagem do WhatsApp' },
    { value: 'dental_followup', label: 'Serviço do FollowUp Odontológico' },
    { value: 'dental_label', label: 'Rótulo do FollowUp Odontológico' },
    { value: 'dental_laboratory', label: 'Laboratório do FollowUp Odontológico' },
] as const;

const ENTITY_LABEL_MAP: Record<string, string> = Object.fromEntries(
    AUDIT_ENTITY_OPTIONS.map((item) => [item.value, item.label]),
);

const ACTION_LABEL_MAP: Record<string, string> = {
    'appointment.created': 'Agendamento criado',
    'appointment.viewed': 'Agendamento visualizado',
    'appointment.updated': 'Agendamento atualizado',
    'appointment.status_changed': 'Situação do agendamento alterada',
    'appointment.deleted': 'Agendamento excluído',
    'appointment.whatsapp_confirmation_sent': 'Confirmação de consulta enviada por WhatsApp',
    'appointment_grant.created': 'Autorização de agenda concedida',
    'appointment_grant.revoked': 'Autorização de agenda revogada',
    'budget_contract_template.created': 'Modelo de contrato criado',
    'budget_contract_template.updated': 'Modelo de contrato atualizado',
    'budget_contract_template.deleted': 'Modelo de contrato excluído',
    'patient.created': 'Paciente cadastrado',
    'patient.viewed': 'Cadastro de paciente visualizado',
    'patient.avatar_updated': 'Foto de paciente atualizada',
    'patient.avatar_removed': 'Foto de paciente removida',
    'patient.clinical_timeline_viewed': 'Linha do tempo do paciente visualizada',
    'patient.clinical_profile_viewed': 'Perfil clínico do paciente visualizado',
    'patient.clinical_profile_updated': 'Perfil clínico do paciente atualizado',
    'patient.clinical_evolutions_listed': 'Evoluções clínicas do paciente consultadas',
    'patient.clinical_evolution_viewed': 'Evolução clínica visualizada',
    'patient.clinical_evolution_printed': 'Evolução clínica impressa',
    'patient.clinical_evolutions_printed': 'Evoluções clínicas impressas por profissional',
    'patient.clinical_evolution_created': 'Evolução clínica registrada',
    'patient.clinical_evolution_updated': 'Evolução clínica atualizada',
    'patient.clinical_evolution_deleted': 'Evolução clínica excluída',
    'patient.documents_listed': 'Documentos do paciente consultados',
    'patient.document_viewed': 'Documento do paciente visualizado',
    'patient.document_printed': 'Documento do paciente impresso',
    'patient.document_created': 'Documento do paciente adicionado',
    'patient.document_updated': 'Documento do paciente atualizado',
    'patient.document_deleted': 'Documento do paciente excluído',
    'document_signature.requested': 'Assinatura digital solicitada',
    'document_signature.sent': 'Links de assinatura reenviados',
    'document_signature.signed': 'Documento assinado digitalmente',
    'document_signature.rejected': 'Assinatura digital recusada',
    'document_signature.uploaded': 'Documento assinado anexado',
    'document_signature.cancelled': 'Solicitação de assinatura cancelada',
    'document_signature.failed': 'Falha na assinatura digital',
    'patient.odontogram_viewed': 'Odontograma do paciente visualizado',
    'patient.odontogram_created': 'Odontograma do paciente registrado',
    'patient.odontogram_updated': 'Odontograma do paciente atualizado',
    'patient.odontogram_deleted': 'Odontograma do paciente excluído',
    'patient.anthropometry_viewed': 'Avaliação corporal do paciente visualizada',
    'patient.anthropometry_created': 'Avaliação corporal do paciente registrada',
    'patient.anthropometry_updated': 'Avaliação corporal do paciente atualizada',
    'patient.anthropometry_deleted': 'Avaliação corporal do paciente excluída',
    'patient.budgets_listed': 'Orçamentos do paciente consultados',
    'patient.budget_viewed': 'Orçamento visualizado',
    'patient.budget_created': 'Orçamento criado',
    'patient.budget_updated': 'Orçamento atualizado',
    'patient.budget_deleted': 'Orçamento excluído',
    'patient.budget_approved': 'Orçamento aprovado',
    'patient.budget_rejected': 'Orçamento reprovado',
    'patient.budget_restored': 'Orçamento restaurado',
    'patient.budget_duplicated': 'Orçamento duplicado',
    'patient.budget_contract_saved': 'Contrato do orçamento salvo',
    'patient_access_grant.created': 'Acesso ao paciente liberado',
    'patient_access_grant.revoked': 'Acesso ao paciente revogado',
    'clinical_evolution_grant.created': 'Autorização de leitura clínica concedida',
    'clinical_evolution_grant.revoked': 'Autorização de leitura clínica revogada',
    'patient.updated': 'Cadastro de paciente atualizado',
    'patient.deleted': 'Paciente excluído',
    'patient.whatsapp_opt_in': 'Aceite de comunicações por WhatsApp registrado',
    'patient.tomographies_listed': 'Tomografias do paciente listadas',
    'patient.tomography_viewed': 'Tomografia visualizada',
    'patient.tomography_import_requested': 'Importação de tomografia solicitada',
    'patient.tomography_imported': 'Tomografia importada',
    'patient.tomography_import_failed': 'Falha na importação de tomografia',
    'patient.tomography_updated': 'Tomografia atualizada',
    'patient.tomography_deleted': 'Tomografia excluída',
    'patient.file_uploaded': 'Arquivo do paciente enviado',
    'patient.file_deleted': 'Arquivo do paciente excluído',
    'patient.whatsapp_opt_out': 'Aceite de comunicações por WhatsApp revogado',
    'user.created': 'Usuário criado',
    'user.profile_updated': 'Perfil próprio atualizado',
    'user.updated': 'Usuário atualizado',
    'user.email_changed': 'E-mail de usuário alterado',
    'user.avatar_updated': 'Foto de usuário atualizada',
    'user.avatar_removed': 'Foto de usuário removida',
    'user.professional_council_document_updated': 'Documento do conselho profissional atualizado',
    'user.professional_council_document_removed': 'Documento do conselho profissional removido',
    'user.deleted': 'Usuário excluído',
    'user.email_confirmed': 'E-mail confirmado',
    'user.suspended': 'Usuário suspenso',
    'user.reactivated': 'Usuário reativado',
    'user.sessions_revoked_by_admin': 'Sessões do usuário encerradas por administrador',
    'auth.password_reset': 'Senha redefinida',
    'auth.password_changed': 'Senha alterada',
    'auth.sessions_revoked_all': 'Todas as sessões encerradas',
    'auth.session_revoked': 'Sessão encerrada',
    'auth.token_reuse_detected': 'Tentativa de reutilização de sessão detectada',
    'auth.2fa_enabled': '2FA ativado',
    'auth.2fa_disabled': '2FA desativado',
    'auth.2fa_backup_codes_regenerated': 'Códigos de recuperação regenerados',
    'auth.trusted_device_revoked': 'Dispositivo confiável removido',
    'auth.trusted_devices_revoked_all': 'Todos os dispositivos confiáveis removidos',
    'auth.2fa_locked': '2FA bloqueado por excesso de tentativas',
    'department.created': 'Departamento criado',
    'department.updated': 'Departamento atualizado',
    'department.deleted': 'Departamento excluído',
    'notice.created': 'Aviso criado',
    'notice.updated': 'Aviso atualizado',
    'notice.deleted': 'Aviso excluído',
    'financial_partner.created': 'Parceiro financeiro criado',
    'financial_partner.updated': 'Parceiro financeiro atualizado',
    'financial_partner.deleted': 'Parceiro financeiro excluído',
    'expense_category.created': 'Categoria de despesa criada',
    'expense_category.updated': 'Categoria de despesa atualizada',
    'expense_category.deleted': 'Categoria de despesa excluída',
    'financial_expense.created': 'Despesa da clínica criada',
    'financial_expense.updated': 'Despesa da clínica atualizada',
    'financial_expense.cancelled': 'Despesa da clínica cancelada',
    'financial_expense.deleted': 'Despesa da clínica excluída',
    'financial_expense.payment_recorded': 'Pagamento de despesa registrado',
    'financial_expense.payment_removed': 'Pagamento de despesa desfeito',
    'recurring_expense.created': 'Despesa recorrente criada',
    'recurring_expense.updated': 'Despesa recorrente atualizada',
    'recurring_expense.deleted': 'Despesa recorrente excluída',
    'recurring_expense.generated': 'Competência de despesa recorrente gerada',
    'permission.created': 'Permissão criada',
    'permission.updated': 'Permissão atualizada',
    'permission.deleted': 'Permissão excluída',
    'permission_template.created': 'Modelo de permissões criado',
    'permission_template.updated': 'Modelo de permissões atualizado',
    'permission_template.deleted': 'Modelo de permissões excluído',
    'user_access.permissions_set': 'Permissões diretas do usuário definidas',
    'user_access.permission_added': 'Permissão direta concedida ao usuário',
    'user_access.permission_removed': 'Permissão direta removida do usuário',
    'user_access.denied_permissions_set': 'Permissões bloqueadas do usuário definidas',
    'user_access.denied_permission_added': 'Permissão bloqueada para o usuário',
    'user_access.denied_permission_removed': 'Bloqueio de permissão removido',
    'user_access.departments_set': 'Departamentos do usuário definidos',
    'user_access.department_added': 'Usuário vinculado ao departamento',
    'user_access.department_removed': 'Usuário desvinculado do departamento',
    'consent.granted': 'Consentimento registrado',
    'consent.revoked': 'Consentimento revogado',
    'consent.viewed_by_admin': 'Consentimentos consultados por administrador',
    'service.created': 'Serviço clínico criado',
    'service.updated': 'Serviço clínico atualizado',
    'service.deleted': 'Serviço clínico excluído',
    'service_location.created': 'Local de atendimento criado',
    'service_location.updated': 'Local de atendimento atualizado',
    'service_location.deleted': 'Local de atendimento excluído',
    'service_location.user_linked': 'Profissional vinculado ao local de atendimento',
    'service_location.user_unlinked': 'Profissional desvinculado do local de atendimento',
    'payment_method.created': 'Meio de pagamento criado',
    'payment_method.updated': 'Meio de pagamento atualizado',
    'payment_method.deleted': 'Meio de pagamento excluído',
    'professional_commission.updated': 'Regra de repasse atualizada',
    'financial_order.created': 'Lançamento financeiro criado',
    'financial_order.updated': 'Lançamento financeiro atualizado',
    'financial_order.deleted': 'Lançamento financeiro excluído',
    'financial_payment.recorded': 'Pagamento registrado',
    'financial_payment.removed': 'Pagamento removido',
    'professional_payout.created': 'Lote de repasse fechado',
    'professional_payout.reopened': 'Lote de repasse estornado',
    'tv_display.created': 'Painel de TV criado',
    'tv_display.updated': 'Painel de TV atualizado',
    'tv_display.deleted': 'Painel de TV excluído',
    'tv_display.device_paired': 'TV conectada ao painel',
    'tv_display.device_revoked': 'TV desconectada do painel',
    'queue_ticket.created': 'Senha de atendimento emitida',
    'queue_ticket.called': 'Senha de atendimento chamada',
    'queue_ticket.recalled': 'Senha de atendimento rechamada',
    'queue_ticket.status_changed': 'Situação da senha de atendimento alterada',
    'upload.completed': 'Upload de arquivo concluído',
    'upload.discarded': 'Upload de arquivo descartado',
    'metrics.viewed': 'Painel de métricas consultado',
    'metrics.inactive_patients_viewed': 'Pacientes inativos consultados',
    'metrics.exported': 'Relatório de métricas exportado',
    'access.denied': 'Tentativa de acesso negada',
    'whatsapp.session_connect_requested': 'Conexão do WhatsApp solicitada',
    'whatsapp.session_paused': 'Envios do WhatsApp pausados',
    'whatsapp.session_resumed': 'Envios do WhatsApp retomados',
    'whatsapp.session_logout_requested': 'Desconexão do WhatsApp solicitada',
    'whatsapp.session_settings_updated': 'Configurações do WhatsApp atualizadas',
    'whatsapp.template_created': 'Template de WhatsApp criado',
    'whatsapp.template_updated': 'Template de WhatsApp atualizado',
    'whatsapp.template_deleted': 'Template de WhatsApp excluído',
    'whatsapp.rule_created': 'Automação de WhatsApp criada',
    'whatsapp.rule_updated': 'Automação de WhatsApp atualizada',
    'whatsapp.rule_deleted': 'Automação de WhatsApp excluída',
    'whatsapp.campaign_created': 'Campanha de WhatsApp criada',
    'whatsapp.campaign_updated': 'Campanha de WhatsApp atualizada',
    'whatsapp.campaign_started': 'Campanha de WhatsApp iniciada',
    'whatsapp.campaign_paused': 'Campanha de WhatsApp pausada',
    'whatsapp.campaign_cancelled': 'Campanha de WhatsApp cancelada',
    'whatsapp.message_sent': 'Mensagem de WhatsApp enviada',
    'whatsapp.message_failed': 'Falha no envio de mensagem de WhatsApp',
    'whatsapp.message_cancelled': 'Mensagem de WhatsApp cancelada',
    'whatsapp.fallback_email_enqueued': 'E-mail de fallback enfileirado',
    'dental_followup.created': 'Serviço do FollowUp Odontológico criado',
    'dental_followup.updated': 'Serviço do FollowUp Odontológico atualizado',
    'dental_followup.stage_changed': 'Etapa do serviço do FollowUp Odontológico alterada',
    'dental_followup.note_added': 'Anotação adicionada ao serviço do FollowUp Odontológico',
    'dental_followup.links_updated': 'Vínculos do serviço do FollowUp Odontológico atualizados',
    'dental_label.created': 'Rótulo do FollowUp Odontológico criado',
    'dental_label.updated': 'Rótulo do FollowUp Odontológico atualizado',
    'dental_label.deleted': 'Rótulo do FollowUp Odontológico excluído',
    'dental_laboratory.created': 'Laboratório do FollowUp Odontológico cadastrado',
    'dental_laboratory.updated': 'Laboratório do FollowUp Odontológico atualizado',
    'dental_laboratory.deleted': 'Laboratório do FollowUp Odontológico excluído',
};

interface AuditActionAreaDefinition {
    key: string;
    label: string;
}

const ACTION_AREA_DEFINITIONS: readonly AuditActionAreaDefinition[] = [
    { key: 'patients', label: 'Pacientes e prontuário' },
    { key: 'dental', label: 'FollowUp Odontológico' },
    { key: 'appointments', label: 'Agenda' },
    { key: 'whatsapp', label: 'WhatsApp' },
    { key: 'access', label: 'Usuários e permissões' },
    { key: 'notices', label: 'Avisos' },
    { key: 'financial', label: 'Financeiro e repasses' },
    { key: 'services', label: 'Serviços, filas e painéis' },
    { key: 'privacy', label: 'Privacidade e consentimentos' },
    { key: 'metrics', label: 'Métricas' },
    { key: 'uploads', label: 'Arquivos' },
    { key: 'security', label: 'Segurança' },
    { key: 'other', label: 'Outros' },
];

function getAuditActionAreaKey(action: string): string {
    if (
        action.startsWith('patient') ||
        action.startsWith('clinical_evolution_grant') ||
        action.startsWith('document_signature')
    ) {
        return 'patients';
    }
    if (
        action.startsWith('dental_followup') ||
        action.startsWith('dental_label') ||
        action.startsWith('dental_laboratory')
    ) {
        return 'dental';
    }
    if (action.startsWith('appointment')) return 'appointments';
    if (action.startsWith('notice.')) return 'notices';
    if (action.startsWith('whatsapp.')) return 'whatsapp';
    if (
        action.startsWith('user') ||
        action.startsWith('auth.') ||
        action.startsWith('permission') ||
        action.startsWith('department')
    ) {
        return 'access';
    }
    if (
        action.startsWith('financial') ||
        action.startsWith('payment_method') ||
        action.startsWith('professional_commission') ||
        action.startsWith('professional_payout') ||
        action.startsWith('expense_category') ||
        action.startsWith('recurring_expense')
    ) {
        return 'financial';
    }
    if (
        action.startsWith('service') ||
        action.startsWith('queue_ticket') ||
        action.startsWith('tv_display')
    ) {
        return 'services';
    }
    if (action.startsWith('consent')) return 'privacy';
    if (action.startsWith('metrics')) return 'metrics';
    if (action.startsWith('upload')) return 'uploads';
    if (action.startsWith('access')) return 'security';
    return 'other';
}

export function getAuditActionAreaLabel(action: string): string {
    const areaKey = getAuditActionAreaKey(action);
    return (
        ACTION_AREA_DEFINITIONS.find((area) => area.key === areaKey)?.label ??
        ACTION_AREA_DEFINITIONS[ACTION_AREA_DEFINITIONS.length - 1].label
    );
}

export const AUDIT_ACTION_GROUPED_OPTIONS = ACTION_AREA_DEFINITIONS.map((area) => ({
    label: area.label,
    options: Object.entries(ACTION_LABEL_MAP)
        .filter(([action]) => getAuditActionAreaKey(action) === area.key)
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
})).filter((group) => group.options.length > 0);

export interface AuditActorInfo {
    actorId: string | null;
    actorName?: string | null;
    actorEmail?: string | null;
}

export function getAuditActorLabel(actor: AuditActorInfo): string {
    if (!actor.actorId) return 'Sistema';
    return actor.actorName || actor.actorEmail || 'Usuário do sistema';
}

export function getAuditEntityLabel(entityType: string): string {
    return ENTITY_LABEL_MAP[entityType] ?? entityType;
}

export function getAuditActionLabel(action: string): string {
    return ACTION_LABEL_MAP[action] ?? action;
}

export function shortenUuid(value: string | null): string {
    if (!value) return '—';
    return value.length > 13 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}
