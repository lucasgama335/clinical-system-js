export const AUDIT_ENTITY_OPTIONS = [
    { value: 'patient', label: 'Paciente' },
    { value: 'patient_clinical_profile', label: 'Perfil clínico' },
    { value: 'patient_clinical_evolution', label: 'Evolução clínica' },
    { value: 'clinical_evolution_grant', label: 'Concessão de leitura clínica' },
    { value: 'user', label: 'Usuário' },
    { value: 'department', label: 'Departamento' },
    { value: 'permission', label: 'Permissão' },
    { value: 'consent', label: 'Consentimento' },
    { value: 'session', label: 'Sessão' },
    { value: 'trusted_device', label: 'Dispositivo confiável' },
    { value: 'route', label: 'Rota / Acesso' },
] as const;

const ENTITY_LABEL_MAP: Record<string, string> = Object.fromEntries(
    AUDIT_ENTITY_OPTIONS.map((item) => [item.value, item.label]),
);

const ACTION_LABEL_MAP: Record<string, string> = {
    'patient.created': 'Paciente cadastrado',
    'patient.viewed': 'Cadastro de paciente visualizado',
    'patient.clinical_timeline_viewed': 'Timeline clínica do paciente visualizada',
    'patient.clinical_profile_viewed': 'Perfil clínico do paciente visualizado',
    'patient.clinical_profile_updated': 'Perfil clínico do paciente atualizado',
    'patient.clinical_evolutions_listed': 'Evoluções clínicas listadas',
    'patient.clinical_evolution_viewed': 'Evolução clínica visualizada',
    'patient.clinical_evolution_created': 'Evolução clínica registrada',
    'patient.clinical_evolution_updated': 'Evolução clínica atualizada',
    'patient.clinical_evolution_deleted': 'Evolução clínica excluída',
    'clinical_evolution_grant.created': 'Autorização de leitura clínica concedida',
    'clinical_evolution_grant.revoked': 'Autorização de leitura clínica revogada',
    'patient.updated': 'Paciente atualizado',
    'patient.deleted': 'Paciente excluído',
    'user.created': 'Usuário criado',
    'user.profile_updated': 'Perfil próprio atualizado',
    'user.updated': 'Usuário atualizado',
    'user.email_changed': 'E-mail de usuário alterado',
    'user.deleted': 'Usuário excluído',
    'user.email_confirmed': 'E-mail confirmado',
    'user.suspended': 'Usuário suspenso',
    'user.reactivated': 'Usuário reativado',
    'user.sessions_revoked_by_admin': 'Sessões revogadas por administrador',
    'auth.password_reset': 'Senha redefinida',
    'auth.password_changed': 'Senha alterada',
    'auth.sessions_revoked_all': 'Sessões revogadas em massa',
    'auth.session_revoked': 'Sessão encerrada',
    'auth.token_reuse_detected': 'Reuso de token detectado',
    'auth.2fa_enabled': '2FA ativado',
    'auth.2fa_disabled': '2FA desativado',
    'auth.2fa_backup_codes_regenerated': 'Códigos de recuperação regenerados',
    'auth.trusted_device_revoked': 'Dispositivo confiável removido',
    'auth.trusted_devices_revoked_all': 'Todos os dispositivos confiáveis removidos',
    'auth.2fa_locked': '2FA bloqueado por excesso de tentativas',
    'department.created': 'Departamento criado',
    'department.updated': 'Departamento atualizado',
    'department.deleted': 'Departamento excluído',
    'permission.created': 'Permissão criada',
    'permission.updated': 'Permissão atualizada',
    'permission.deleted': 'Permissão excluída',
    'user_access.permissions_set': 'Permissões diretas definidas',
    'user_access.permission_added': 'Permissão direta adicionada',
    'user_access.permission_removed': 'Permissão direta removida',
    'user_access.denied_permissions_set': 'Bloqueios de permissão definidos',
    'user_access.denied_permission_added': 'Permissão bloqueada',
    'user_access.denied_permission_removed': 'Bloqueio de permissão removido',
    'user_access.departments_set': 'Departamentos do usuário definidos',
    'user_access.department_added': 'Departamento vinculado ao usuário',
    'user_access.department_removed': 'Departamento desvinculado do usuário',
    'consent.granted': 'Consentimento registrado',
    'consent.revoked': 'Consentimento revogado',
    'consent.viewed_by_admin': 'Consentimentos consultados por admin',
    'access.denied': 'Tentativa de acesso negada',
};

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
