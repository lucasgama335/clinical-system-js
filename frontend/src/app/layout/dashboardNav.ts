import { APP_ROUTES } from '@/app/router/routeMeta';
import { PATIENT_DOCUMENT_TYPE_LIST } from '@/features/patients/utils/patientDocuments';
import { PERMISSIONS, type PermissionCode } from '@/shared/constants/permissions';
import {
    CalendarDays,
    ChartNoAxesCombined,
    ClipboardList,
    HeartPulse,
    LayoutDashboard,
    Megaphone,
    MessageCircle,
    MonitorPlay,
    Settings,
    Wallet,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
type SidebarIcon = ComponentType<SVGProps<SVGSVGElement>>;
export interface SidebarLinkItem {
    type?: 'link';
    to: string;
    label: string;
    icon: SidebarIcon;
    end?: boolean;
    permission?: PermissionCode;
    permissionsAny?: readonly PermissionCode[];
}
export interface SidebarDropdownSubItem {
    to: string;
    label: string;
    end?: boolean;
    permission?: PermissionCode;
}
export interface SidebarDropdownItem {
    type: 'dropdown';
    id: string;
    label: string;
    icon: SidebarIcon;
    permission?: PermissionCode;
    items: SidebarDropdownSubItem[];
}
export type SidebarNavItem = SidebarLinkItem | SidebarDropdownItem;
export interface SidebarNavGroup {
    id: string;
    label?: string;
    ariaLabel?: string;
    permission?: PermissionCode;
    items: SidebarNavItem[];
}
export interface BreadcrumbSegment {
    label: string;
    to?: string;
}
export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
    {
        id: 'overview',
        label: 'Visão geral',
        items: [{ to: APP_ROUTES.home, label: 'Início', icon: LayoutDashboard, end: true }],
    },
    {
        id: 'care',
        label: 'Atendimento',
        items: [
            {
                to: APP_ROUTES.appointments,
                label: 'Agenda',
                icon: CalendarDays,
                end: false,
                permissionsAny: [
                    PERMISSIONS.APPOINTMENTS_SHOW,
                    PERMISSIONS.APPOINTMENTS_SHOW_ALL,
                    PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE,
                ],
            },
            {
                to: APP_ROUTES.patients,
                label: 'Pacientes',
                icon: HeartPulse,
                end: false,
                permissionsAny: [
                    PERMISSIONS.PATIENTS_SHOW,
                    PERMISSIONS.PATIENTS_SHOW_ALL,
                    PERMISSIONS.PATIENTS_GRANTS_MANAGE,
                    PERMISSIONS.PATIENTS_CREATE,
                ],
            },
            {
                to: APP_ROUTES.dentalFollowUp,
                label: 'FollowUp Odontológico',
                icon: ClipboardList,
                end: false,
                permissionsAny: [
                    PERMISSIONS.DENTAL_FOLLOWUPS_SHOW,
                    PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE,
                ],
            },
            {
                to: APP_ROUTES.queuePanel,
                label: 'Painel TV',
                icon: MonitorPlay,
                end: false,
                permissionsAny: [
                    PERMISSIONS.QUEUE_SHOW,
                    PERMISSIONS.QUEUE_MANAGE,
                    PERMISSIONS.TV_DISPLAYS_MANAGE,
                ],
            },
        ],
    },
    {
        id: 'financial',
        label: 'Gestão',
        items: [
            {
                to: APP_ROUTES.financial,
                label: 'Financeiro',
                icon: Wallet,
                end: false,
                permissionsAny: [
                    PERMISSIONS.FINANCIAL_SHOW,
                    PERMISSIONS.FINANCIAL_SHOW_ALL,
                    PERMISSIONS.FINANCIAL_CREATE,
                    PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
                    PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
                    PERMISSIONS.SERVICES_SHOW,
                    PERMISSIONS.SERVICES_MANAGE,
                ],
            },
            {
                to: APP_ROUTES.metrics,
                label: 'Métricas',
                icon: ChartNoAxesCombined,
                end: false,
                permissionsAny: [PERMISSIONS.METRICS_SHOW, PERMISSIONS.METRICS_PATIENTS_INACTIVE],
            },
        ],
    },
    {
        id: 'administration',
        label: 'Administração',
        items: [
            {
                to: APP_ROUTES.notices,
                label: 'Avisos',
                icon: Megaphone,
                end: false,
                permission: PERMISSIONS.NOTICES_SHOW,
            },
            {
                to: APP_ROUTES.whatsapp,
                label: 'WhatsApp',
                icon: MessageCircle,
                end: false,
                permissionsAny: [
                    PERMISSIONS.WHATSAPP_SESSION_MANAGE,
                    PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE,
                    PERMISSIONS.WHATSAPP_RULES_MANAGE,
                    PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE,
                    PERMISSIONS.WHATSAPP_MESSAGES_SHOW,
                    PERMISSIONS.WHATSAPP_MESSAGES_SEND,
                ],
            },
            {
                type: 'dropdown',
                id: 'settings',
                label: 'Configurações',
                icon: Settings,
                items: [
                    {
                        to: APP_ROUTES.departments,
                        label: 'Departamentos',
                        end: false,
                        permission: PERMISSIONS.DEPARTMENTS_SHOW,
                    },
                    {
                        to: APP_ROUTES.permissions,
                        label: 'Permissões',
                        end: false,
                        permission: PERMISSIONS.PERMISSIONS_SHOW,
                    },
                    {
                        to: APP_ROUTES.users,
                        label: 'Usuários',
                        end: false,
                        permission: PERMISSIONS.USERS_SHOW,
                    },
                    {
                        to: APP_ROUTES.auditLogs,
                        label: 'Auditoria',
                        end: false,
                        permission: PERMISSIONS.AUDIT_LOGS_SHOW,
                    },
                ],
            },
        ],
    },
];
export function filterVisibleNavItems(
    items: readonly SidebarNavItem[],
    can: (permissionCode: string) => boolean,
    hasAppointmentGrantAccess = false,
    hasPatientRecordAccess = false,
): SidebarNavItem[] {
    const visible: SidebarNavItem[] = [];
    for (const item of items) {
        if (item.permission && !can(item.permission)) {
            continue;
        }
        if (
            item.type !== 'dropdown' &&
            item.permissionsAny &&
            !item.permissionsAny.some(can) &&
            !(hasAppointmentGrantAccess && item.to === APP_ROUTES.appointments) &&
            !(hasPatientRecordAccess && item.to === APP_ROUTES.patients)
        ) {
            continue;
        }
        if (item.type === 'dropdown') {
            const visibleSubItems = item.items.filter(
                (sub) => !sub.permission || can(sub.permission),
            );
            if (visibleSubItems.length === 0) {
                continue;
            }
            visible.push({ ...item, items: visibleSubItems });
            continue;
        }
        visible.push(item);
    }
    return visible;
}
export function filterVisibleNavGroups(
    groups: readonly SidebarNavGroup[],
    can: (permissionCode: string) => boolean,
    hasAppointmentGrantAccess = false,
    hasPatientRecordAccess = false,
): SidebarNavGroup[] {
    const visibleGroups: SidebarNavGroup[] = [];
    for (const group of groups) {
        if (group.permission && !can(group.permission)) {
            continue;
        }
        const visibleItems = filterVisibleNavItems(
            group.items,
            can,
            hasAppointmentGrantAccess,
            hasPatientRecordAccess,
        );
        if (visibleItems.length === 0) {
            continue;
        }
        visibleGroups.push({ ...group, items: visibleItems });
    }
    return visibleGroups;
}
type BreadcrumbRule = {
    match: (pathname: string) => boolean;
    segments: BreadcrumbSegment[];
};

const splitPath = (value: string) => value.split('/').filter(Boolean);

function matchesRoute(
    pattern: string,
    pathname: string,
    expectedParams: Record<string, string> = {},
): boolean {
    const patternParts = splitPath(pattern);
    const pathParts = splitPath(pathname);
    if (patternParts.length !== pathParts.length) return false;
    const params: Record<string, string> = {};
    for (let index = 0; index < patternParts.length; index += 1) {
        const patternPart = patternParts[index];
        const pathPart = pathParts[index];
        if (patternPart.startsWith(':')) {
            params[patternPart.slice(1)] = pathPart;
        } else if (patternPart !== pathPart) {
            return false;
        }
    }
    return Object.entries(expectedParams).every(([key, value]) => params[key] === value);
}

function getRouteBase(route: string, pathname: string): string | null {
    const routeParts = splitPath(route);
    const pathParts = splitPath(pathname);
    if (pathParts.length < routeParts.length) return null;
    for (let index = 0; index < routeParts.length; index += 1) {
        const part = routeParts[index];
        if (!part.startsWith(':') && part !== pathParts[index]) return null;
    }
    return `/${pathParts.slice(0, routeParts.length).join('/')}`;
}

const isInsideRoute = (route: string, pathname: string) => getRouteBase(route, pathname) !== null;

const PATIENTS_BREADCRUMB: BreadcrumbSegment = {
    label: 'Pacientes',
    to: APP_ROUTES.patients,
};
const RECORD_BREADCRUMB: BreadcrumbSegment = { label: 'Prontuário' };

const PATIENT_DOCUMENT_BREADCRUMB_RULES: BreadcrumbRule[] = PATIENT_DOCUMENT_TYPE_LIST.map(
    (item) => ({
        match: (p) =>
            matchesRoute(APP_ROUTES.patientRecordDocuments, p, { documentSlug: item.slug }),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: item.navLabel }],
    }),
);

const BREADCRUMB_RULES: readonly BreadcrumbRule[] = [
    {
        match: (p) => p === APP_ROUTES.departmentsNew,
        segments: [
            { label: 'Departamentos', to: APP_ROUTES.departments },
            { label: 'Novo departamento' },
        ],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.departmentEdit, p),
        segments: [
            { label: 'Departamentos', to: APP_ROUTES.departments },
            { label: 'Editar departamento' },
        ],
    },
    {
        match: (p) => p === APP_ROUTES.noticesNew,
        segments: [{ label: 'Avisos', to: APP_ROUTES.notices }, { label: 'Novo aviso' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.noticeEdit, p),
        segments: [{ label: 'Avisos', to: APP_ROUTES.notices }, { label: 'Editar aviso' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.notices, p),
        segments: [{ label: 'Avisos' }],
    },
    {
        match: (p) => p === APP_ROUTES.usersNew,
        segments: [{ label: 'Usuários', to: APP_ROUTES.users }, { label: 'Novo usuário' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.userEdit, p),
        segments: [{ label: 'Usuários', to: APP_ROUTES.users }, { label: 'Gerenciar usuário' }],
    },
    {
        match: (p) => p === APP_ROUTES.patientsNew,
        segments: [PATIENTS_BREADCRUMB, { label: 'Novo paciente' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientEdit, p),
        segments: [PATIENTS_BREADCRUMB, { label: 'Editar paciente' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordRegistration, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Dados cadastrais' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecord, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordClinicalProfile, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Perfil clínico' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordEvolutions, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Evoluções clínicas' }],
    },
    ...PATIENT_DOCUMENT_BREADCRUMB_RULES,
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordDocumentsBase, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Documentos' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordOdontogram, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Odontograma' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordAnthropometry, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Avaliação Antropométrica' }],
    },
    {
        match: (p) => matchesRoute(APP_ROUTES.patientRecordToolsBase, p),
        segments: [PATIENTS_BREADCRUMB, RECORD_BREADCRUMB, { label: 'Ferramentas' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.appointments, p),
        segments: [{ label: 'Agenda' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.dentalFollowUp, p),
        segments: [{ label: 'FollowUp Odontológico' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.queuePanel, p),
        segments: [{ label: 'Painel TV' }],
    },
    {
        match: (p) => p === APP_ROUTES.financialExpenses,
        segments: [{ label: 'Financeiro', to: APP_ROUTES.financial }, { label: 'Despesas' }],
    },
    {
        match: (p) => p === APP_ROUTES.financialPayouts,
        segments: [{ label: 'Financeiro', to: APP_ROUTES.financial }, { label: 'Repasses' }],
    },
    {
        match: (p) => p === APP_ROUTES.financialSettings,
        segments: [{ label: 'Financeiro', to: APP_ROUTES.financial }, { label: 'Configurações' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.financial, p),
        segments: [{ label: 'Financeiro' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.departments, p),
        segments: [{ label: 'Departamentos' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.permissions, p),
        segments: [{ label: 'Permissões' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.users, p),
        segments: [{ label: 'Usuários' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.profile, p),
        segments: [{ label: 'Perfil' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.auditLogs, p),
        segments: [{ label: 'Auditoria' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.metrics, p),
        segments: [{ label: 'Métricas' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.whatsappAutomations, p),
        segments: [{ label: 'WhatsApp', to: APP_ROUTES.whatsapp }, { label: 'Automações' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.whatsappTemplates, p),
        segments: [{ label: 'WhatsApp', to: APP_ROUTES.whatsapp }, { label: 'Modelos' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.whatsappCampaigns, p),
        segments: [{ label: 'WhatsApp', to: APP_ROUTES.whatsapp }, { label: 'Campanhas' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.whatsappMessages, p),
        segments: [{ label: 'WhatsApp', to: APP_ROUTES.whatsapp }, { label: 'Histórico' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.whatsapp, p),
        segments: [{ label: 'WhatsApp' }],
    },
    {
        match: (p) => isInsideRoute(APP_ROUTES.patients, p),
        segments: [{ label: 'Pacientes' }],
    },
    {
        match: (p) => p === APP_ROUTES.dashboardAdmin,
        segments: [{ label: 'Dashboard administrativa' }],
    },
    {
        match: (p) => p === APP_ROUTES.dashboardProfessional || p === APP_ROUTES.home,
        segments: [{ label: 'Dashboard do profissional' }],
    },
];
function findNavBreadcrumb(
    items: readonly SidebarNavItem[],
    pathname: string,
): BreadcrumbSegment[] | null {
    for (const item of items) {
        if (item.type === 'dropdown') {
            const match = item.items.find((sub) =>
                sub.end === false
                    ? pathname === sub.to || pathname.startsWith(`${sub.to}/`)
                    : pathname === sub.to,
            );
            if (match) {
                return [{ label: item.label }, { label: match.label }];
            }
        } else if (
            item.end === false
                ? pathname === item.to || pathname.startsWith(`${item.to}/`)
                : pathname === item.to
        ) {
            return [{ label: item.label }];
        }
    }
    return null;
}
export function getBreadcrumbs(pathname: string): BreadcrumbSegment[] {
    const rule = BREADCRUMB_RULES.find((entry) => entry.match(pathname));
    if (rule) return rule.segments;
    const allNavItems = SIDEBAR_NAV_GROUPS.flatMap((group) => group.items);
    return findNavBreadcrumb(allNavItems, pathname) ?? [{ label: 'Página Inicial' }];
}
export function getLayoutTransitionKey(pathname: string): string {
    return getRouteBase(APP_ROUTES.patientRecord, pathname) ?? pathname;
}
