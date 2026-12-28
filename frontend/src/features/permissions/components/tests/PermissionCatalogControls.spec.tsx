import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PermissionCatalogPagination } from '../PermissionCatalogPagination';
import { PermissionResourceChips } from '../PermissionResourceChips';

describe('[UNIT TEST]: Controles do catálogo de permissões', () => {
    describe('PermissionResourceChips', () => {
        const resources = [
            { resource: 'financial', total: 5 },
            { resource: 'users', total: 10 },
        ];

        it('exibe total geral, contadores por recurso e seleção por recurso', () => {
            render(
                <PermissionResourceChips
                    resources={resources}
                    activeResource="all"
                    onResourceChange={vi.fn()}
                    selectedCountByResource={{ users: 3 }}
                />,
            );

            expect(screen.getByRole('button', { name: 'Todos (15)' })).toHaveAttribute(
                'aria-pressed',
                'true',
            );
            expect(screen.getByRole('button', { name: 'financial 5' })).toHaveAttribute(
                'aria-pressed',
                'false',
            );
            expect(screen.getByRole('button', { name: 'users 3/10' })).toBeInTheDocument();
        });

        it('seleciona um recurso e volta para todos ao clicar no recurso ativo', () => {
            const onResourceChange = vi.fn();
            const { rerender } = render(
                <PermissionResourceChips
                    resources={resources}
                    activeResource="all"
                    onResourceChange={onResourceChange}
                />,
            );

            fireEvent.click(screen.getByRole('button', { name: 'users 10' }));
            expect(onResourceChange).toHaveBeenCalledWith('users');

            rerender(
                <PermissionResourceChips
                    resources={resources}
                    activeResource="users"
                    onResourceChange={onResourceChange}
                />,
            );
            const activeChip = screen.getByRole('button', { name: 'users 10' });
            expect(activeChip).toHaveAttribute('aria-pressed', 'true');
            fireEvent.click(activeChip);
            expect(onResourceChange).toHaveBeenLastCalledWith('all');
        });

        it('mantém visível o recurso ativo mesmo quando ele não aparece nas contagens atuais', () => {
            render(
                <PermissionResourceChips
                    resources={[{ resource: 'users', total: 2 }]}
                    activeResource="reports"
                    onResourceChange={vi.fn()}
                />,
            );

            expect(screen.getByRole('button', { name: 'reports 0' })).toHaveAttribute(
                'aria-pressed',
                'true',
            );
            expect(screen.getByRole('button', { name: 'Todos (2)' })).toBeInTheDocument();
        });

        it('oculta os chips quando há somente um recurso e o filtro está em Todos', () => {
            const { container } = render(
                <PermissionResourceChips
                    resources={[{ resource: 'users', total: 2 }]}
                    activeResource="all"
                    onResourceChange={vi.fn()}
                />,
            );

            expect(container).toBeEmptyDOMElement();
        });
    });

    describe('PermissionCatalogPagination', () => {
        it('exibe intervalo, total e navegação entre páginas', () => {
            const onPageChange = vi.fn();
            render(
                <PermissionCatalogPagination
                    page={2}
                    limit={25}
                    total={73}
                    totalPages={3}
                    onPageChange={onPageChange}
                />,
            );

            expect(screen.getByText(/Mostrando/)).toHaveTextContent(
                'Mostrando 26–50 de 73 permissões',
            );
            expect(screen.getByText('Página 2 de 3')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
            expect(onPageChange).toHaveBeenCalledWith(1);
            fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
            expect(onPageChange).toHaveBeenCalledWith(3);
        });

        it('desabilita navegação nos limites ou durante carregamento', () => {
            const { rerender } = render(
                <PermissionCatalogPagination
                    page={1}
                    limit={25}
                    total={73}
                    totalPages={3}
                    onPageChange={vi.fn()}
                />,
            );
            expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeEnabled();

            rerender(
                <PermissionCatalogPagination
                    page={3}
                    limit={25}
                    total={73}
                    totalPages={3}
                    onPageChange={vi.fn()}
                />,
            );
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();

            rerender(
                <PermissionCatalogPagination
                    page={2}
                    limit={25}
                    total={73}
                    totalPages={3}
                    onPageChange={vi.fn()}
                    disabled
                />,
            );
            expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
        });

        it('oculta botões quando há apenas uma página e não renderiza com total zero', () => {
            const { rerender, container } = render(
                <PermissionCatalogPagination
                    page={1}
                    limit={25}
                    total={3}
                    totalPages={1}
                    onPageChange={vi.fn()}
                />,
            );
            expect(container).toHaveTextContent('Mostrando 1–3 de 3 permissões');
            expect(screen.queryByRole('button', { name: 'Próxima' })).not.toBeInTheDocument();

            rerender(
                <PermissionCatalogPagination
                    page={1}
                    limit={25}
                    total={0}
                    totalPages={1}
                    onPageChange={vi.fn()}
                />,
            );
            expect(container).toBeEmptyDOMElement();
        });
    });
});
