import type { ApiPermission } from '@/features/permissions/types';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DepartmentPermissionsSelector } from '../DepartmentPermissionsSelector';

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

function renderSelector(overrides: Partial<Parameters<typeof DepartmentPermissionsSelector>[0]> = {}) {
    const props: Parameters<typeof DepartmentPermissionsSelector>[0] = {
        canViewPermissions: true,
        can: () => true,
        searchInput: '',
        onSearchChange: vi.fn(),
        optionPermissions: [usersShow, usersCreate],
        meta: { page: 1, limit: 2, total: 15, totalPages: 8 },
        resources: [
            { resource: 'financial', total: 5 },
            { resource: 'users', total: 10 },
        ],
        resourceFilter: 'all',
        onResourceFilterChange: vi.fn(),
        onPageChange: vi.fn(),
        isLoading: false,
        isFetching: false,
        isError: false,
        errorMessage: undefined,
        onRetry: vi.fn(),
        selectedPermissionIds: [usersShow.id, financialShow.id],
        selectedPermissions: [usersShow, financialShow],
        onTogglePermission: vi.fn(),
        onToggleResourceGroup: vi.fn(),
        embedded: true,
        ...overrides,
    };
    return { ...render(<DepartmentPermissionsSelector {...props} />), props };
}

describe('[INTEGRATION TEST]: DepartmentPermissionsSelector paginado', () => {
    it('exibe contadores, chips de recursos, itens da página e paginação clássica', () => {
        const { props } = renderSelector();

        expect(screen.getByText('2 selecionadas')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Todos (15)' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'users 1/10' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'financial 1/5' })).toBeInTheDocument();
        expect(screen.getAllByText('1/10').length).toBeGreaterThanOrEqual(1);
        expect(document.body).toHaveTextContent('Mostrando 1–2 de 15 permissões');
        expect(screen.getByText('Página 1 de 8')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
        expect(props.onPageChange).toHaveBeenCalledWith(2);

        fireEvent.click(screen.getByRole('button', { name: 'financial 1/5' }));
        expect(props.onResourceFilterChange).toHaveBeenCalledWith('financial');

        fireEvent.change(screen.getByLabelText('Buscar permissões por código ou descrição'), {
            target: { value: 'financeiro' },
        });
        expect(props.onSearchChange).toHaveBeenCalledWith('financeiro');
    });

    it('propaga alternância individual e de grupo limitada aos itens exibidos', () => {
        const { props } = renderSelector();

        fireEvent.click(screen.getByLabelText('Vincular permissão users:show'));
        expect(props.onTogglePermission).toHaveBeenCalledWith(usersShow.id);

        const groupButton = screen.getByRole('button', { name: 'Selecionar exibidas' });
        expect(groupButton).toHaveAttribute(
            'title',
            'Aplica a ação somente às permissões exibidas nesta página.',
        );
        fireEvent.click(groupButton);
        expect(props.onToggleResourceGroup).toHaveBeenCalledWith([usersShow, usersCreate]);
    });

    it('exibe ação de grupo completa quando todos os itens do recurso estão na página', () => {
        renderSelector({
            meta: { page: 1, limit: 25, total: 2, totalPages: 1 },
            resources: [{ resource: 'users', total: 2 }],
            selectedPermissionIds: [usersShow.id],
            selectedPermissions: [usersShow],
        });

        expect(screen.getByRole('button', { name: 'Selecionar grupo' })).toBeInTheDocument();
    });

    it('mostra todas as permissões selecionadas, inclusive as ausentes da página atual, na visão Somente selecionadas', () => {
        const { props } = renderSelector();

        fireEvent.click(screen.getByRole('button', { name: 'Somente selecionadas' }));

        expect(
            screen.getByText(
                /Exibindo todas as permissões já selecionadas, inclusive as que não estão na página/,
            ),
        ).toBeInTheDocument();
        expect(screen.getByText('financial:show')).toBeInTheDocument();
        expect(screen.getByText('users:show')).toBeInTheDocument();
        expect(screen.queryByText('users:create')).not.toBeInTheDocument();
        expect(screen.queryByText('Página 1 de 8')).not.toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('Vincular permissão financial:show'));
        expect(props.onTogglePermission).toHaveBeenCalledWith(financialShow.id);

        fireEvent.click(screen.getAllByRole('button', { name: 'Desmarcar grupo' })[0]);
        expect(props.onToggleResourceGroup).toHaveBeenCalledWith([financialShow]);

        fireEvent.click(screen.getByRole('button', { name: 'Mostrando selecionadas' }));
        expect(screen.getByRole('button', { name: 'Somente selecionadas' })).toBeInTheDocument();
        expect(screen.getByText('Página 1 de 8')).toBeInTheDocument();
    });

    it('exibe estado vazio na visão de selecionadas quando nada está selecionado', () => {
        renderSelector({
            selectedPermissionIds: [],
            selectedPermissions: [],
        });

        fireEvent.click(screen.getByRole('button', { name: 'Somente selecionadas' }));
        expect(
            screen.getByText('Nenhuma permissão selecionada neste departamento.'),
        ).toBeInTheDocument();
    });

    it('exibe estados de carregamento, erro com retry, vazio por filtro e bloqueio sem permissions:show', () => {
        const onRetry = vi.fn();
        const { rerender } = renderSelector({ isLoading: true });
        expect(screen.getByText('Carregando permissões...')).toBeInTheDocument();

        rerender(
            <DepartmentPermissionsSelector
                canViewPermissions
                can={() => true}
                searchInput=""
                onSearchChange={vi.fn()}
                optionPermissions={[]}
                meta={{ page: 1, limit: 25, total: 0, totalPages: 1 }}
                resources={[]}
                resourceFilter="all"
                onResourceFilterChange={vi.fn()}
                onPageChange={vi.fn()}
                isLoading={false}
                isFetching={false}
                isError
                errorMessage="Falha ao listar catálogo."
                onRetry={onRetry}
                selectedPermissionIds={[]}
                selectedPermissions={[]}
                onTogglePermission={vi.fn()}
                onToggleResourceGroup={vi.fn()}
            />,
        );
        expect(screen.getByText('Falha ao listar catálogo.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        expect(onRetry).toHaveBeenCalledOnce();

        rerender(
            <DepartmentPermissionsSelector
                canViewPermissions
                can={() => true}
                searchInput="inexistente"
                onSearchChange={vi.fn()}
                optionPermissions={[]}
                meta={{ page: 1, limit: 25, total: 0, totalPages: 1 }}
                resources={[]}
                resourceFilter="all"
                onResourceFilterChange={vi.fn()}
                onPageChange={vi.fn()}
                isLoading={false}
                isFetching={false}
                isError={false}
                onRetry={vi.fn()}
                selectedPermissionIds={[]}
                selectedPermissions={[]}
                onTogglePermission={vi.fn()}
                onToggleResourceGroup={vi.fn()}
            />,
        );
        expect(
            screen.getByText('Nenhuma permissão corresponde aos filtros informados.'),
        ).toBeInTheDocument();

        rerender(
            <DepartmentPermissionsSelector
                canViewPermissions={false}
                can={() => true}
                searchInput=""
                onSearchChange={vi.fn()}
                optionPermissions={[]}
                resources={[]}
                resourceFilter="all"
                onResourceFilterChange={vi.fn()}
                onPageChange={vi.fn()}
                isLoading={false}
                isFetching={false}
                selectedPermissionIds={[]}
                selectedPermissions={[]}
                onTogglePermission={vi.fn()}
                onToggleResourceGroup={vi.fn()}
            />,
        );
        expect(screen.getByText('permissions:show')).toBeInTheDocument();
        expect(document.body).toHaveTextContent(
            'Você não possui a permissão permissions:show para listar o catálogo.',
        );
    });
});
