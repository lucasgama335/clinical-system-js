import { APP_ROUTES } from '@/app/router/routeMeta';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { describe, expect, it } from 'vitest';
import {
    filterVisibleNavGroups,
    SIDEBAR_NAV_GROUPS,
    type SidebarLinkItem,
    type SidebarNavGroup,
} from '../dashboardNav';

function itemLabels(items: SidebarNavGroup['items']): string[] {
    return items.map((item) => item.label);
}

function findLink(to: string): SidebarLinkItem {
    for (const group of SIDEBAR_NAV_GROUPS) {
        for (const item of group.items) {
            if (item.type !== 'dropdown' && item.to === to) {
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
            ['financial', 'Gestão financeira'],
            ['administration', 'Administração'],
        ]);

        expect(SIDEBAR_NAV_GROUPS.map((group) => [group.label, itemLabels(group.items)])).toEqual([
            ['Visão geral', ['Início', 'Métricas']],
            ['Atendimento', ['Pacientes', 'Agenda', 'FollowUp Odontológico', 'Painel TV']],
            ['Gestão financeira', ['Financeiro']],
            [
                'Administração',
                ['Departamentos', 'Avisos', 'Permissões', 'Usuários', 'WhatsApp', 'Auditoria'],
            ],
        ]);

        const routes = SIDEBAR_NAV_GROUPS.flatMap((group) =>
            group.items.map((item) => (item.type === 'dropdown' ? item.id : item.to)),
        );
        expect(new Set(routes).size).toBe(routes.length);
        expect(routes).toHaveLength(13);
    });

    it('preserva as regras de permissão dos itens ao redistribuir os grupos', () => {
        expect(findLink(APP_ROUTES.financial).permissionsAny).toEqual([
            PERMISSIONS.FINANCIAL_SHOW,
            PERMISSIONS.FINANCIAL_SHOW_ALL,
            PERMISSIONS.FINANCIAL_CREATE,
            PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
            PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
            PERMISSIONS.SERVICES_SHOW,
            PERMISSIONS.SERVICES_MANAGE,
        ]);
        expect(findLink(APP_ROUTES.metrics).permissionsAny).toEqual([
            PERMISSIONS.METRICS_SHOW,
            PERMISSIONS.METRICS_PATIENTS_INACTIVE,
        ]);
        expect(findLink(APP_ROUTES.whatsapp).permissionsAny).toContain(
            PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE,
        );
        expect(findLink(APP_ROUTES.departments).permission).toBe(PERMISSIONS.DEPARTMENTS_SHOW);
        expect(findLink(APP_ROUTES.notices).permission).toBe(PERMISSIONS.NOTICES_SHOW);
        expect(findLink(APP_ROUTES.auditLogs).permission).toBe(PERMISSIONS.AUDIT_LOGS_SHOW);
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
        expect(visible.flatMap((group) => itemLabels(group.items))).toHaveLength(13);
    });

    it('mantém o grupo de visão geral quando somente Métricas está liberada', () => {
        const visible = filterVisibleNavGroups(
            SIDEBAR_NAV_GROUPS,
            (code) => code === PERMISSIONS.METRICS_SHOW,
        );

        expect(visible).toHaveLength(1);
        expect(visible[0]?.id).toBe('overview');
        expect(itemLabels(visible[0]?.items ?? [])).toEqual(['Início', 'Métricas']);
    });

    it('remove grupos administrativos e de comunicação quando o usuário não possui permissões neles', () => {
        const visible = filterVisibleNavGroups(
            SIDEBAR_NAV_GROUPS,
            (code) => code === PERMISSIONS.PATIENTS_SHOW || code === PERMISSIONS.APPOINTMENTS_SHOW,
        );

        expect(visible.map((group) => group.id)).toEqual(['overview', 'care']);
        expect(itemLabels(visible[1]?.items ?? [])).toEqual(['Pacientes', 'Agenda']);
    });

    it('mantém Agenda e Pacientes acessíveis por concessão mesmo sem permissão direta', () => {
        const visible = filterVisibleNavGroups(SIDEBAR_NAV_GROUPS, () => false, true, true);

        expect(visible.map((group) => group.id)).toEqual(['overview', 'care']);
        expect(itemLabels(visible[1]?.items ?? [])).toEqual(['Pacientes', 'Agenda']);
    });
});
