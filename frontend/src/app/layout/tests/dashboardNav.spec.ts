import { APP_ROUTES } from '@/app/router/routeMeta';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { describe, expect, it } from 'vitest';
import {
    filterVisibleNavGroups,
    SIDEBAR_NAV_GROUPS,
    type SidebarDropdownSubItem,
    type SidebarLinkItem,
    type SidebarNavGroup,
} from '../dashboardNav';

function itemLabels(items: SidebarNavGroup['items']): string[] {
    return items.map((item) => item.label);
}

function findLink(to: string): SidebarLinkItem | SidebarDropdownSubItem {
    for (const group of SIDEBAR_NAV_GROUPS) {
        for (const item of group.items) {
            if (item.type === 'dropdown') {
                const sub = item.items.find((entry) => entry.to === to);
                if (sub) return sub;
            } else if (item.to === to) {
                return item;
            }
        }
    }
    throw new Error(`Item não encontrado: ${to}`);
}

describe('[UNIT TEST]: Agrupamento da navegação lateral', () => {
    it('organiza os itens em categorias lógicas e sem duplicar rotas', () => {
        expect(SIDEBAR_NAV_GROUPS.map((group) => [group.id, group.label])).toEqual([
            ['overview', 'Visão geral'],
            ['care', 'Atendimento'],
            ['financial', 'Gestão'],
            ['administration', 'Administração'],
        ]);

        expect(SIDEBAR_NAV_GROUPS.map((group) => [group.label, itemLabels(group.items)])).toEqual([
            ['Visão geral', ['Início']],
            ['Atendimento', ['Agenda', 'Pacientes', 'FollowUp Odontológico', 'Painel TV']],
            ['Gestão', ['Financeiro', 'Métricas']],
            ['Administração', ['Avisos', 'WhatsApp', 'Configurações']],
        ]);

        const allRoutes = SIDEBAR_NAV_GROUPS.flatMap((group) =>
            group.items.flatMap((item) =>
                item.type === 'dropdown' ? item.items.map((sub) => sub.to) : [item.to],
            ),
        );
        expect(new Set(allRoutes).size).toBe(allRoutes.length);
        expect(allRoutes).toHaveLength(13);
    });

    it('preserva as regras de permissão dos itens ao redistribuir os grupos', () => {
        const financial = findLink(APP_ROUTES.financial) as SidebarLinkItem;
        const metrics = findLink(APP_ROUTES.metrics) as SidebarLinkItem;
        const whatsapp = findLink(APP_ROUTES.whatsapp) as SidebarLinkItem;

        expect(financial.permissionsAny).toEqual([
            PERMISSIONS.FINANCIAL_SHOW,
            PERMISSIONS.FINANCIAL_SHOW_ALL,
            PERMISSIONS.FINANCIAL_CREATE,
            PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
            PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
            PERMISSIONS.SERVICES_SHOW,
            PERMISSIONS.SERVICES_MANAGE,
        ]);
        expect(metrics.permissionsAny).toEqual([
            PERMISSIONS.METRICS_SHOW,
            PERMISSIONS.METRICS_PATIENTS_INACTIVE,
        ]);
        expect(whatsapp.permissionsAny).toContain(PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE);
        expect(findLink(APP_ROUTES.departments).permission).toBe(PERMISSIONS.DEPARTMENTS_SHOW);
        expect(findLink(APP_ROUTES.notices).permission).toBe(PERMISSIONS.NOTICES_SHOW);
        expect(findLink(APP_ROUTES.auditLogs).permission).toBe(PERMISSIONS.AUDIT_LOGS_SHOW);
        expect(findLink(APP_ROUTES.permissions).permission).toBe(PERMISSIONS.PERMISSIONS_SHOW);
        expect(findLink(APP_ROUTES.users).permission).toBe(PERMISSIONS.USERS_SHOW);
    });

    it('sem permissões mantém apenas Início e remove grupos sem itens visíveis', () => {
        const visible = filterVisibleNavGroups(SIDEBAR_NAV_GROUPS, () => false);

        expect(visible).toHaveLength(1);
        expect(visible[0]?.id).toBe('overview');
        expect(itemLabels(visible[0]?.items ?? [])).toEqual(['Início']);
    });

    it('com todas as permissões mantém todos os grupos e itens', () => {
        const visible = filterVisibleNavGroups(SIDEBAR_NAV_GROUPS, () => true);

        expect(visible.map((group) => group.id)).toEqual([
            'overview',
            'care',
            'financial',
            'administration',
        ]);
        const allLeafRoutes = visible.flatMap((group) =>
            group.items.flatMap((item) =>
                item.type === 'dropdown' ? item.items.map((sub) => sub.to) : [item.to],
            ),
        );
        expect(allLeafRoutes).toHaveLength(13);
    });

    it('mantém o grupo de gestão quando somente Métricas está liberada', () => {
        const visible = filterVisibleNavGroups(
            SIDEBAR_NAV_GROUPS,
            (code) => code === PERMISSIONS.METRICS_SHOW,
        );

        expect(visible.map((group) => group.id)).toEqual(['overview', 'financial']);
        expect(itemLabels(visible[0]?.items ?? [])).toEqual(['Início']);
        expect(itemLabels(visible[1]?.items ?? [])).toEqual(['Métricas']);
    });

    it('remove grupos administrativos e de comunicação quando o usuário não possui permissões neles', () => {
        const visible = filterVisibleNavGroups(
            SIDEBAR_NAV_GROUPS,
            (code) => code === PERMISSIONS.PATIENTS_SHOW || code === PERMISSIONS.APPOINTMENTS_SHOW,
        );

        expect(visible.map((group) => group.id)).toEqual(['overview', 'care']);
        expect(itemLabels(visible[1]?.items ?? [])).toEqual(['Agenda', 'Pacientes']);
    });

    it('mantém Agenda e Pacientes acessíveis por concessão mesmo sem permissão direta', () => {
        const visible = filterVisibleNavGroups(SIDEBAR_NAV_GROUPS, () => false, true, true);

        expect(visible.map((group) => group.id)).toEqual(['overview', 'care']);
        expect(itemLabels(visible[1]?.items ?? [])).toEqual(['Agenda', 'Pacientes']);
    });
});
