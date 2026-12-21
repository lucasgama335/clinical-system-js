// Todas as rotas do sistema ficam neste arquivo.
// Rotas com ":param" são preenchidas pela função buildRoute abaixo.
export const APP_ROUTES = {
    // Fora do dashboard
    home: '/app',
    tvPanel: '/painel',
    login: '/login',
    twoFactor: '/autenticacao-dois-fatores',
    forgotPassword: '/recuperar-senha',
    confirmEmail: '/confirmar-email',
    acceptConsents: '/aceitar-termos',
    errorPage: '/erro/:code',

    // Dashboard
    appointments: '/app/agendamentos',
    queuePanel: '/app/painel-tv',

    financial: '/app/financeiro',
    financialPayouts: '/app/financeiro/repasses',
    financialSettings: '/app/financeiro/configuracoes',

    patients: '/app/pacientes',
    patientsNew: '/app/pacientes/novo',
    patientEdit: '/app/pacientes/:patientId/editar',
    patientRecord: '/app/pacientes/:patientId/prontuario',
    patientRecordRegistration: '/app/pacientes/:patientId/prontuario/cadastro',
    patientRecordClinicalProfile: '/app/pacientes/:patientId/prontuario/perfil-clinico',
    patientRecordEvolutions: '/app/pacientes/:patientId/prontuario/evolucoes',
    patientRecordDocumentsBase: '/app/pacientes/:patientId/prontuario/documentos',
    patientRecordDocuments: '/app/pacientes/:patientId/prontuario/documentos/:documentSlug',
    patientRecordToolsBase: '/app/pacientes/:patientId/prontuario/ferramentas',
    patientRecordTools: '/app/pacientes/:patientId/prontuario/ferramentas/:toolSlug',
    patientRecordOdontogram: '/app/pacientes/:patientId/prontuario/ferramentas/odontograma',
    patientRecordAnthropometry: '/app/pacientes/:patientId/prontuario/ferramentas/antropometria',

    departments: '/app/departamentos',
    departmentsNew: '/app/departamentos/novo',
    departmentEdit: '/app/departamentos/:departmentId/editar',

    permissions: '/app/permissoes',

    users: '/app/usuarios',
    usersNew: '/app/usuarios/novo',
    userEdit: '/app/usuarios/:userId/editar',

    auditLogs: '/app/auditoria',
    profile: '/app/perfil',
} as const;

// Monta o caminho final substituindo os ":param" pelos valores informados.
export function buildRoute(
    name: keyof typeof APP_ROUTES,
    params: Record<string, string | number> = {},
): string {
    let route: string = APP_ROUTES[name];
    for (const [key, value] of Object.entries(params)) {
        route = route.replace(`:${key}`, encodeURIComponent(String(value)));
    }
    return route;
}

export const PUBLIC_ROUTE_TITLES: readonly {
    match: (pathname: string) => boolean;
    title: string;
}[] = [
    { match: (p) => p === APP_ROUTES.login, title: 'Entrar' },
    { match: (p) => p === APP_ROUTES.twoFactor, title: 'Autenticação em dois fatores' },
    { match: (p) => p === APP_ROUTES.forgotPassword, title: 'Recuperar senha' },
    { match: (p) => p === APP_ROUTES.confirmEmail, title: 'Confirmar e-mail' },
    { match: (p) => p === APP_ROUTES.acceptConsents, title: 'Termos e consentimentos' },
    { match: (p) => p === APP_ROUTES.tvPanel, title: 'Painel de Chamadas' },
];
