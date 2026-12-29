import { APP_ROUTE_ROOT } from '@/shared/config/appConfig';

// Todas as rotas do sistema ficam neste arquivo.
// Rotas com ":param" são preenchidas pela função buildRoute abaixo.
export const APP_ROUTES = {
    // Fora do dashboard
    home: APP_ROUTE_ROOT,
    tvPanel: '/painel',
    login: '/login',
    twoFactor: '/autenticacao-dois-fatores',
    forgotPassword: '/recuperar-senha',
    confirmEmail: '/confirmar-email',
    acceptConsents: '/aceitar-termos',
    confirmAppointment: '/confirmar-consulta/:token',
    errorPage: '/erro/:code',

    // Dashboard
    dashboardAdmin: `${APP_ROUTE_ROOT}/dashboard-administrativa`,
    dashboardProfessional: `${APP_ROUTE_ROOT}/dashboard-profissional`,
    dentalFollowUp: `${APP_ROUTE_ROOT}/followup-odontologico`,
    appointments: `${APP_ROUTE_ROOT}/agendamentos`,
    queuePanel: `${APP_ROUTE_ROOT}/painel-tv`,
    whatsapp: `${APP_ROUTE_ROOT}/whatsapp`,
    whatsappAutomations: `${APP_ROUTE_ROOT}/whatsapp/automacoes`,
    whatsappTemplates: `${APP_ROUTE_ROOT}/whatsapp/templates`,
    whatsappCampaigns: `${APP_ROUTE_ROOT}/whatsapp/campanhas`,
    whatsappMessages: `${APP_ROUTE_ROOT}/whatsapp/mensagens`,

    financial: `${APP_ROUTE_ROOT}/financeiro`,
    financialExpenses: `${APP_ROUTE_ROOT}/financeiro/despesas`,
    financialPayouts: `${APP_ROUTE_ROOT}/financeiro/repasses`,
    financialSettings: `${APP_ROUTE_ROOT}/financeiro/configuracoes`,
    metrics: `${APP_ROUTE_ROOT}/metricas`,

    patients: `${APP_ROUTE_ROOT}/pacientes`,
    patientsNew: `${APP_ROUTE_ROOT}/pacientes/novo`,
    patientEdit: `${APP_ROUTE_ROOT}/pacientes/:patientId/editar`,
    patientRecord: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario`,
    patientRecordRegistration: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/cadastro`,
    patientRecordClinicalProfile: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/perfil-clinico`,
    patientRecordEvolutions: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/evolucoes`,
    patientRecordTomographies: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/tomografias`,
    patientRecordTomography: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/tomografias/:tomographyId`,
    patientRecordFiles: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/arquivos`,
    patientRecordBudgets: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/orcamentos`,
    patientRecordBudgetDetail: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/orcamentos/:budgetId`,
    patientRecordDocumentsBase: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/documentos`,
    patientRecordDocuments: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/documentos/:documentSlug`,
    patientRecordToolsBase: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/ferramentas`,
    patientRecordTools: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/ferramentas/:toolSlug`,
    patientRecordOdontogram: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/ferramentas/odontograma`,
    patientRecordAnthropometry: `${APP_ROUTE_ROOT}/pacientes/:patientId/prontuario/ferramentas/antropometria`,

    departments: `${APP_ROUTE_ROOT}/departamentos`,
    departmentsNew: `${APP_ROUTE_ROOT}/departamentos/novo`,
    departmentEdit: `${APP_ROUTE_ROOT}/departamentos/:departmentId/editar`,

    notices: `${APP_ROUTE_ROOT}/avisos`,
    noticesNew: `${APP_ROUTE_ROOT}/avisos/novo`,
    noticeEdit: `${APP_ROUTE_ROOT}/avisos/:noticeId/editar`,

    permissions: `${APP_ROUTE_ROOT}/permissoes`,

    users: `${APP_ROUTE_ROOT}/usuarios`,
    usersNew: `${APP_ROUTE_ROOT}/usuarios/novo`,
    userEdit: `${APP_ROUTE_ROOT}/usuarios/:userId/editar`,

    auditLogs: `${APP_ROUTE_ROOT}/auditoria`,
    profile: `${APP_ROUTE_ROOT}/perfil`,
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
    { match: (p) => p.startsWith('/confirmar-consulta/'), title: 'Confirmar consulta' },
];
