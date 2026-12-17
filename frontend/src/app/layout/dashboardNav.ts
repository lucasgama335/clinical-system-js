import { APP_ROUTES } from '@/app/router/routeMeta';
import { PERMISSIONS, type PermissionCode } from '@/shared/constants/permissions';
import {
    Building2,
    CalendarDays,
    HeartPulse,
    LayoutDashboard,
    ScrollText,
    ShieldCheck,
    Users,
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
        id: 'general',
        ariaLabel: 'Navegação geral',
        items: [
            { to: APP_ROUTES.home, label: 'Início', icon: LayoutDashboard, end: true },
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
        ],
    },
    {
        id: 'access-control',
        label: 'Controle de acesso',
        items: [
            {
                to: APP_ROUTES.departments,
                label: 'Departamentos',
                icon: Building2,
                end: false,
                permission: PERMISSIONS.DEPARTMENTS_SHOW,
            },
            {
                to: APP_ROUTES.permissions,
                label: 'Permissões',
                icon: ShieldCheck,
                end: false,
                permission: PERMISSIONS.PERMISSIONS_SHOW,
            },
            {
                to: APP_ROUTES.users,
                label: 'Usuários',
                icon: Users,
                end: false,
                permission: PERMISSIONS.USERS_SHOW,
            },
            {
                to: APP_ROUTES.auditLogs,
                label: 'Auditoria',
                icon: ScrollText,
                end: false,
                permission: PERMISSIONS.AUDIT_LOGS_SHOW,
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
const BREADCRUMB_RULES: readonly {
    match: (pathname: string) => boolean;
    segments: BreadcrumbSegment[];
}[] = [
    {
        match: (p) => p === '/app/departamentos/novo',
        segments: [
            { label: 'Departamentos', to: '/app/departamentos' },
            { label: 'Novo departamento' },
        ],
    },
    {
        match: (p) => /^\/app\/departamentos\/[^/]+\/editar$/.test(p),
        segments: [
            { label: 'Departamentos', to: '/app/departamentos' },
            { label: 'Editar departamento' },
        ],
    },
    {
        match: (p) => p === '/app/usuarios/novo',
        segments: [{ label: 'Usuários', to: '/app/usuarios' }, { label: 'Novo usuário' }],
    },
    {
        match: (p) => /^\/app\/usuarios\/[^/]+\/editar$/.test(p),
        segments: [{ label: 'Usuários', to: '/app/usuarios' }, { label: 'Gerenciar usuário' }],
    },
    {
        match: (p) => p === '/app/patients/novo',
        segments: [{ label: 'Pacientes', to: '/app/patients' }, { label: 'Novo paciente' }],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/editar$/.test(p),
        segments: [{ label: 'Pacientes', to: '/app/patients' }, { label: 'Editar paciente' }],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/cadastro$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Dados cadastrais' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario$/.test(p),
        segments: [{ label: 'Pacientes', to: '/app/patients' }, { label: 'Prontuário' }],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/perfil-clinico$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Perfil clínico' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/evolucoes$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Evoluções clínicas' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/documentos\/atestados$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Atestados' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/documentos\/receitas$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Receitas' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/documentos\/comparecimento$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Declaração de Comparecimento' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/documentos\/acompanhamento$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Declaração de Acompanhamento' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/documentos$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Documentos' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/ferramentas\/odontograma$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Odontograma' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/ferramentas\/antropometria$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Avaliação Antropométrica' },
        ],
    },
    {
        match: (p) => /^\/app\/patients\/[^/]+\/prontuario\/ferramentas$/.test(p),
        segments: [
            { label: 'Pacientes', to: '/app/patients' },
            { label: 'Prontuário' },
            { label: 'Ferramentas' },
        ],
    },
    { match: (p) => p.startsWith('/app/agendamentos'), segments: [{ label: 'Agenda' }] },
    {
        match: (p) => p === '/app/financeiro/repasses',
        segments: [{ label: 'Financeiro', to: '/app/financeiro' }, { label: 'Repasses' }],
    },
    {
        match: (p) => p === '/app/financeiro/configuracoes',
        segments: [{ label: 'Financeiro', to: '/app/financeiro' }, { label: 'Configurações' }],
    },
    { match: (p) => p.startsWith('/app/financeiro'), segments: [{ label: 'Financeiro' }] },
    { match: (p) => p.startsWith('/app/departamentos'), segments: [{ label: 'Departamentos' }] },
    { match: (p) => p.startsWith('/app/permissoes'), segments: [{ label: 'Permissões' }] },
    { match: (p) => p.startsWith('/app/usuarios'), segments: [{ label: 'Usuários' }] },
    { match: (p) => p.startsWith('/app/perfil'), segments: [{ label: 'Perfil' }] },
    { match: (p) => p.startsWith('/app/auditoria'), segments: [{ label: 'Auditoria' }] },
    { match: (p) => p.startsWith('/app/patients'), segments: [{ label: 'Pacientes' }] },
    { match: (p) => p === '/app', segments: [{ label: 'Página Inicial' }] },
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
const PATIENT_RECORD_BASE_REGEX = /^(\/app\/patients\/[^/]+\/prontuario)(?:\/.*)?$/;
export function getLayoutTransitionKey(pathname: string): string {
    const recordMatch = PATIENT_RECORD_BASE_REGEX.exec(pathname);
    if (recordMatch) {
        return recordMatch[1];
    }
    return pathname;
}
