import type { ApiPermission } from '@/features/permissions/types';
import type { UserAccessOverview } from '@/features/users/types';
import { useAppStore } from '@/shared/stores/appStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserPermissionOverridesCard } from '../UserPermissionOverridesCard';

const mocks = vi.hoisted(() => ({
    catalog: vi.fn(),
    templates: vi.fn(),
    templateDetail: vi.fn(),
    setDirectMutate: vi.fn(),
    setDeniedMutate: vi.fn(),
}));

vi.mock('@/features/permissions/api/permissionsQueries', () => ({
    usePermissionCatalog: mocks.catalog,
    usePermissionTemplates: mocks.templates,
    usePermissionTemplateDetail: mocks.templateDetail,
    permissionKeys: {
        all: ['permissions'],
        catalogAll: () => ['permissions', 'catalog'],
        templateDetail: (id: string) => ['permissions', 'templates', 'detail', id],
    },
}));

vi.mock('@/features/users/api/usersQueries', () => ({
    useSetUserDirectPermissions: () => ({
        isPending: false,
        mutateAsync: mocks.setDirectMutate,
    }),
    useSetUserDeniedPermissions: () => ({
        isPending: false,
        mutateAsync: mocks.setDeniedMutate,
    }),
}));

function permission(id: string, code: string, description = `Descrição ${code}`): ApiPermission {
    return {
        id,
        code,
        description,
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
    };
}

const usersShow = permission('p-users-show', 'users:show');
const usersCreate = permission('p-users-create', 'users:create');
const financialShow = permission('p-financial-show', 'financial:show');
const patientsShow = permission('p-patients-show', 'patients:show');
const reportsView = permission('p-reports-view', 'reports:view');

const access = {
    isSuperUser: false,
    directPermissions: [usersShow],
    departmentPermissions: [financialShow],
    deniedPermissions: [patientsShow],
    effectivePermissions: [usersShow, financialShow],
} as unknown as UserAccessOverview;

const resources = [
    { resource: 'financial', total: 5 },
    { resource: 'patients', total: 3 },
    { resource: 'reports', total: 2 },
    { resource: 'users', total: 10 },
];

const page1 = {
    permissions: [usersShow, usersCreate, financialShow, patientsShow],
    meta: { page: 1, limit: 25, total: 60, totalPages: 3 },
    resources,
};

const page2 = {
    permissions: [reportsView],
    meta: { page: 2, limit: 25, total: 60, totalPages: 3 },
    resources,
};

const financialPage = {
    permissions: [financialShow],
    meta: { page: 1, limit: 25, total: 5, totalPages: 1 },
    resources,
};

function queryResult(data: unknown) {
    return {
        data,
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
    };
}

function setupCatalogMock() {
    mocks.catalog.mockImplementation((params: { page?: number; resource?: string } = {}) => {
        if (params.resource === 'financial') {
            return queryResult(financialPage);
        }
        if (params.page === 2) {
            return queryResult(page2);
        }
        return queryResult(page1);
    });
}

function renderCard(overrides: Partial<Parameters<typeof UserPermissionOverridesCard>[0]> = {}) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }
    const props: Parameters<typeof UserPermissionOverridesCard>[0] = {
        userId: 'user-1',
        access,
        canManageTarget: true,
        canViewPermissions: true,
        isTargetSuperAdmin: false,
        can: () => true,
        ...overrides,
    };
    return { ...render(<UserPermissionOverridesCard {...props} />, { wrapper: Wrapper }), props };
}

function ruleGroup(code: string) {
    return screen.getByRole('group', { name: `Regra para ${code}` });
}

describe('[INTEGRATION TEST]: UserPermissionOverridesCard paginado', () => {
    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
        mocks.catalog.mockReset();
        mocks.templates.mockReset().mockReturnValue(
            queryResult({
                templates: [
                    {
                        id: 'tpl-1',
                        name: 'Recepção',
                        description: 'Modelo',
                        permissionCount: 2,
                        createdAt: '2026-01-01T10:00:00.000Z',
                        updatedAt: '2026-01-01T10:00:00.000Z',
                    },
                ],
                meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
            }),
        );
        mocks.templateDetail.mockReset().mockImplementation((id?: string) =>
            id
                ? queryResult({
                      id,
                      name: 'Recepção',
                      description: 'Modelo',
                      permissions: [patientsShow, reportsView],
                      createdAt: '2026-01-01T10:00:00.000Z',
                      updatedAt: '2026-01-01T10:00:00.000Z',
                  })
                : queryResult(undefined),
        );
        mocks.setDirectMutate.mockReset().mockResolvedValue({});
        mocks.setDeniedMutate.mockReset().mockResolvedValue({});
        setupCatalogMock();
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('exibe catálogo paginado, contadores por recurso e navega entre páginas e filtros', () => {
        const { container } = renderCard();

        expect(screen.getByRole('button', { name: 'Catálogo completo' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(
            screen.getByRole('button', { name: 'Com vínculo ou exceção (3)' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Todos (20)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'users 1/10' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'financial 1/5' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'patients 1/3' })).toBeInTheDocument();
        expect(container).toHaveTextContent('Mostrando 1–25 de 60 permissões');
        expect(screen.getByText('Página 1 de 3')).toBeInTheDocument();
        expect(screen.getByText('users:create')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
        expect(mocks.catalog).toHaveBeenLastCalledWith(
            { page: 2, limit: 25, search: '', resource: undefined },
            true,
        );
        expect(screen.getByText('reports:view')).toBeInTheDocument();
        expect(screen.queryByText('users:create')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'financial 1/5' }));
        expect(mocks.catalog).toHaveBeenLastCalledWith(
            { page: 1, limit: 25, search: '', resource: 'financial' },
            true,
        );
        expect(screen.getByText('financial:show')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Próxima' }),
        ).not.toBeInTheDocument();
    });

    it('envia busca por código ou descrição com debounce e volta para a primeira página', async () => {
        renderCard();

        fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
        expect(mocks.catalog).toHaveBeenLastCalledWith(
            expect.objectContaining({ page: 2 }),
            true,
        );

        fireEvent.change(screen.getByLabelText('Buscar permissões do usuário'), {
            target: { value: 'financeiro' },
        });

        await waitFor(
            () =>
                expect(mocks.catalog).toHaveBeenLastCalledWith(
                    { page: 1, limit: 25, search: 'financeiro', resource: undefined },
                    true,
                ),
            { timeout: 1000 },
        );
    });

    it('mostra visão consolidada com vínculos, herança e bloqueios, e preserva rascunho entre telas', async () => {
        renderCard();

        fireEvent.click(screen.getByRole('button', { name: 'Com vínculo ou exceção (3)' }));

        expect(
            screen.getByText(/Inclui permissões diretas, bloqueadas, herdadas de departamentos/),
        ).toBeInTheDocument();
        expect(screen.getByText('users:show')).toBeInTheDocument();
        expect(screen.getByText('financial:show')).toBeInTheDocument();
        expect(screen.getByText('patients:show')).toBeInTheDocument();
        expect(screen.queryByText('users:create')).not.toBeInTheDocument();
        expect(screen.getByText('Depto')).toBeInTheDocument();
        expect(screen.getByText('Bloqueada')).toBeInTheDocument();

        fireEvent.click(within(ruleGroup('users:show')).getByRole('button', { name: 'Padrão' }));
        expect(screen.queryByText('users:show')).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Com vínculo ou exceção (2)' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Catálogo completo' }));
        fireEvent.click(within(ruleGroup('users:create')).getByRole('button', { name: 'Permitir' }));
        expect(
            within(ruleGroup('users:create')).getByRole('button', { name: 'Permitir' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Com vínculo ou exceção (3)' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Com vínculo ou exceção (3)' }));
        expect(screen.getByText('users:create')).toBeInTheDocument();

        const saveButton = screen.getByRole('button', { name: 'Salvar permissões' });
        expect(saveButton).toBeEnabled();
        fireEvent.click(saveButton);

        await waitFor(() =>
            expect(mocks.setDirectMutate).toHaveBeenCalledWith({
                id: 'user-1',
                permissions: [usersCreate.id],
            }),
        );
        expect(mocks.setDeniedMutate).not.toHaveBeenCalled();
        expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
            variant: 'success',
            title: 'Exceções de permissão salvas',
        });
    });

    it('desfaz o rascunho sem salvar quando o usuário clica em Descartar', () => {
        renderCard();

        fireEvent.click(within(ruleGroup('users:show')).getByRole('button', { name: 'Padrão' }));
        const discardButton = screen.getByRole('button', { name: 'Descartar' });
        expect(discardButton).toBeEnabled();

        fireEvent.click(discardButton);

        expect(
            within(ruleGroup('users:show')).getByRole('button', { name: 'Permitir' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Salvar permissões' })).toBeDisabled();
        expect(mocks.setDirectMutate).not.toHaveBeenCalled();
    });

    it('aplica modelo substituindo as permissões diretas e removendo conflitos de bloqueio', async () => {
        renderCard();

        fireEvent.click(screen.getByRole('button', { name: 'Aplicar modelo' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: /Recepção/ }));

        await waitFor(() => expect(within(dialog).getByText('patients:show')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar modelo' }));

        const saveButton = screen.getByRole('button', { name: 'Salvar permissões' });
        expect(saveButton).toBeEnabled();
        fireEvent.click(saveButton);

        await waitFor(() =>
            expect(mocks.setDirectMutate).toHaveBeenCalledWith({
                id: 'user-1',
                permissions: [patientsShow.id, reportsView.id],
            }),
        );
        expect(mocks.setDeniedMutate).toHaveBeenCalledWith({
            id: 'user-1',
            permissions: [],
        });
    });

    it('sem permissions:show exibe apenas permissões conhecidas e desabilita o catálogo', () => {
        renderCard({ canViewPermissions: false });

        expect(screen.getByText('permissions:show')).toBeInTheDocument();
        expect(document.body).toHaveTextContent(
            'Você não possui a permissão permissions:show.',
        );
        expect(
            screen.queryByRole('button', { name: 'Catálogo completo' }),
        ).not.toBeInTheDocument();
        expect(screen.getByText('users:show')).toBeInTheDocument();
        expect(screen.getByText('financial:show')).toBeInTheDocument();
        expect(screen.getByText('patients:show')).toBeInTheDocument();
        expect(mocks.catalog).toHaveBeenLastCalledWith(expect.any(Object), false);
    });
});
