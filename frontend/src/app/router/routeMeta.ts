export const APP_ROUTES = {
    home: '/app',
    login: '/login',
    twoFactor: '/autenticacao-dois-fatores',
    forgotPassword: '/recuperar-senha',
    confirmEmail: '/confirmar-email',
    acceptConsents: '/aceitar-termos',
    appointments: '/app/agendamentos',
    patients: '/app/patients',
    patientsNew: '/app/patients/novo',
    patientEdit: (patientId: string) => `/app/patients/${patientId}/editar`,
    patientRecord: (patientId: string) => `/app/patients/${patientId}/prontuario`,
    patientRecordRegistration: (patientId: string) =>
        `/app/patients/${patientId}/prontuario/cadastro`,
    patientRecordClinicalProfile: (patientId: string) =>
        `/app/patients/${patientId}/prontuario/perfil-clinico`,
    patientRecordEvolutions: (patientId: string) =>
        `/app/patients/${patientId}/prontuario/evolucoes`,
    patientRecordDocuments: (patientId: string, slug = 'atestados') =>
        `/app/patients/${patientId}/prontuario/documentos/${slug}`,
    patientRecordTools: (patientId: string, toolSlug = 'odontograma') =>
        `/app/patients/${patientId}/prontuario/ferramentas/${toolSlug}`,
    financial: '/app/financeiro',
    financialPayouts: '/app/financeiro/repasses',
    financialSettings: '/app/financeiro/configuracoes',
    departments: '/app/departamentos',
    departmentsNew: '/app/departamentos/novo',
    departmentEdit: (departmentId: string) => `/app/departamentos/${departmentId}/editar`,
    permissions: '/app/permissoes',
    users: '/app/usuarios',
    usersNew: '/app/usuarios/novo',
    userEdit: (userId: string) => `/app/usuarios/${userId}/editar`,
    auditLogs: '/app/auditoria',
    profile: '/app/perfil',
} as const;
export const PUBLIC_ROUTE_TITLES: readonly {
    match: (pathname: string) => boolean;
    title: string;
}[] = [
    { match: (p) => p === APP_ROUTES.login, title: 'Entrar' },
    { match: (p) => p === APP_ROUTES.twoFactor, title: 'Autenticação em dois fatores' },
    { match: (p) => p === APP_ROUTES.forgotPassword, title: 'Recuperar senha' },
    { match: (p) => p === APP_ROUTES.confirmEmail, title: 'Confirmar e-mail' },
    { match: (p) => p === APP_ROUTES.acceptConsents, title: 'Termos e consentimentos' },
];
