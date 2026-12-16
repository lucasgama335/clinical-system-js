import {
    Building2,
    HeartPulse,
    LayoutDashboard,
    ScrollText,
    ShieldCheck,
    Users,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

type SidebarIcon = ComponentType<SVGProps<SVGSVGElement>>;

export interface SidebarLinkItem {
    type?: 'link';
    to: string;
    label: string;
    icon: SidebarIcon;
    end?: boolean;
    permission?: string;
}

export interface SidebarDropdownSubItem {
    to: string;
    label: string;
    end?: boolean;
    permission?: string;
}

export interface SidebarDropdownItem {
    type: 'dropdown';
    id: string;
    label: string;
    icon: SidebarIcon;
    permission?: string;
    items: SidebarDropdownSubItem[];
}

export type SidebarNavItem = SidebarLinkItem | SidebarDropdownItem;

export interface SidebarNavGroup {
    id: string;
    label?: string;
    ariaLabel?: string;
    permission?: string;
    items: SidebarNavItem[];
}

export interface BreadcrumbSegment {
    label: string;
    to?: string;
}

/**
 * Fonte única da estrutura de navegação lateral.
 * Grupos sem itens visíveis para o usuário atual são omitidos automaticamente.
 */
export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
    {
        id: 'general',
        ariaLabel: 'Navegação geral',
        items: [
            { to: '/app', label: 'Início', icon: LayoutDashboard, end: true },
            {
                to: '/app/patients',
                label: 'Pacientes',
                icon: HeartPulse,
                end: false,
                permission: 'patients:show',
            },
        ],
    },
    {
        id: 'access-control',
        label: 'Controle de acesso',
        items: [
            {
                to: '/app/departamentos',
                label: 'Departamentos',
                icon: Building2,
                end: false,
                permission: 'departments:show',
            },
            {
                to: '/app/permissoes',
                label: 'Permissões',
                icon: ShieldCheck,
                end: false,
                permission: 'permissions:show',
            },
            {
                to: '/app/usuarios',
                label: 'Usuários',
                icon: Users,
                end: false,
                permission: 'users:show',
            },
            {
                to: '/app/auditoria',
                label: 'Auditoria',
                icon: ScrollText,
                end: false,
                permission: 'audit-logs:show',
            },
        ],
    },
];

export function filterVisibleNavItems(
    items: readonly SidebarNavItem[],
    can: (permissionCode: string) => boolean,
): SidebarNavItem[] {
    const visible: SidebarNavItem[] = [];

    for (const item of items) {
        if (item.permission && !can(item.permission)) {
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
): SidebarNavGroup[] {
    const visibleGroups: SidebarNavGroup[] = [];

    for (const group of groups) {
        if (group.permission && !can(group.permission)) {
            continue;
        }

        const visibleItems = filterVisibleNavItems(group.items, can);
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

/**
 * Estabiliza a chave de transição do DashboardLayout para sub-rotas do Hub do Prontuário,
 * impedindo que o cabeçalho persistente de `PatientRecordLayout` desmonte ao trocar de aba.
 */
export function getLayoutTransitionKey(pathname: string): string {
    const recordMatch = PATIENT_RECORD_BASE_REGEX.exec(pathname);
    if (recordMatch) {
        return recordMatch[1];
    }

    return pathname;
}
