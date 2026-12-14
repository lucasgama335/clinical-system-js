import {
    Building2,
    Calendar,
    DollarSign,
    LayoutDashboard,
    ScrollText,
    ShieldCheck,
    Users,
    UsersIcon,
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
    /** Título visual exibido acima do grupo quando a sidebar está expandida. Omita para grupos sem cabeçalho visual. */
    label?: string;
    /** Rótulo acessível do landmark <nav>. Quando omitido, usa `label`. */
    ariaLabel?: string;
    /** Permissão opcional aplicada ao grupo inteiro antes de filtrar os itens internos. */
    permission?: string;
    items: SidebarNavItem[];
}

export interface BreadcrumbSegment {
    label: string;
    to?: string;
}

/**
 * Fonte única da estrutura de navegação da sidebar.
 * Novos grupos são adicionados como novos objetos neste array; grupos sem itens visíveis
 * para o usuário atual são omitidos automaticamente junto com seu título e divisor.
 */
export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
    {
        id: 'general',
        ariaLabel: 'Navegação geral',
        items: [
            { to: '/app', label: 'Início', icon: LayoutDashboard, end: true },
            { to: '/app/patients', label: 'Pacientes', icon: UsersIcon, end: false },
            { to: '/app/calendar', label: 'Agendamentos', icon: Calendar, end: false },
            { to: '/app/cashier', label: 'Caixa', icon: DollarSign, end: false },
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
    if (pathname === '/app/departamentos/novo') {
        return [
            { label: 'Departamentos', to: '/app/departamentos' },
            { label: 'Novo departamento' },
        ];
    }
    if (/^\/app\/departamentos\/[^/]+\/editar$/.test(pathname)) {
        return [
            { label: 'Departamentos', to: '/app/departamentos' },
            { label: 'Editar departamento' },
        ];
    }
    if (pathname === '/app/usuarios/novo') {
        return [{ label: 'Usuários', to: '/app/usuarios' }, { label: 'Novo usuário' }];
    }
    if (/^\/app\/usuarios\/[^/]+\/editar$/.test(pathname)) {
        return [{ label: 'Usuários', to: '/app/usuarios' }, { label: 'Gerenciar usuário' }];
    }
    if (pathname.startsWith('/app/departamentos')) return [{ label: 'Departamentos' }];
    if (pathname.startsWith('/app/permissoes')) return [{ label: 'Permissões' }];
    if (pathname.startsWith('/app/usuarios')) return [{ label: 'Usuários' }];
    if (pathname.startsWith('/app/perfil')) return [{ label: 'Perfil' }];
    if (pathname.startsWith('/app/auditoria')) return [{ label: 'Auditoria' }];
    if (pathname === '/app') return [{ label: 'Página Inicial' }];

    const allNavItems = SIDEBAR_NAV_GROUPS.flatMap((group) => group.items);
    return findNavBreadcrumb(allNavItems, pathname) ?? [{ label: 'Página Inicial' }];
}
