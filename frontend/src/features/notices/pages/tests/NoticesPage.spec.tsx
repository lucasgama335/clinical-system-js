import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiNotice, NoticesListParams } from '../../types';
import { NoticesPage } from '../NoticesPage';

const mocks = vi.hoisted(() => ({
    useMyPermissions: vi.fn(),
    useNoticesList: vi.fn(),
    deleteNotice: vi.fn(),
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: mocks.useMyPermissions,
}));

vi.mock('../../api/noticesQueries', () => ({
    useNoticesList: mocks.useNoticesList,
    useDeleteNotice: () => ({ mutateAsync: mocks.deleteNotice, isPending: false }),
}));

const NOTICES: ApiNotice[] = [
    {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Manutenção programada',
        message: 'O sistema ficará indisponível das 22h às 23h.',
        audienceType: 'departments',
        isBlocking: true,
        isActive: true,
        expiresAt: null,
        createdById: 'u-admin',
        updatedById: null,
        createdAt: '2026-12-29T12:00:00.000Z',
        updatedAt: '2026-12-29T12:00:00.000Z',
        audience: {
            departments: [{ id: 'd1', name: 'Recepção' }],
            users: [],
        },
        viewsCount: 3,
    },
    {
        id: '22222222-2222-4222-8222-222222222222',
        title: 'Aviso inativo',
        message: 'Conteúdo antigo.',
        audienceType: 'all',
        isBlocking: false,
        isActive: false,
        expiresAt: null,
        createdById: 'u-admin',
        updatedById: null,
        createdAt: '2026-12-20T12:00:00.000Z',
        updatedAt: '2026-12-20T12:00:00.000Z',
        audience: { departments: [], users: [] },
        viewsCount: 0,
    },
];

function setPermissions(permissions: string[]) {
    mocks.useMyPermissions.mockReturnValue({
        isLoading: false,
        can: (code: string) => permissions.includes(code) || permissions.includes('*'),
    });
}

function setListState(overrides: Record<string, unknown> = {}) {
    mocks.useNoticesList.mockReturnValue({
        data: {
            notices: NOTICES,
            meta: { page: 1, limit: 20, total: NOTICES.length, totalPages: 1 },
        },
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    });
}

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/app/avisos']}>
            <NoticesPage />
        </MemoryRouter>,
    );
}

describe('[INTEGRATION TEST]: NoticesPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setPermissions(['notices:show', 'notices:manage']);
        setListState();
        mocks.deleteNotice.mockResolvedValue(undefined);
    });

    it('lista avisos com público, visualizações, status e badges', () => {
        renderPage();

        expect(screen.getByRole('heading', { name: 'Avisos' })).toBeInTheDocument();
        expect(screen.getAllByText('Manutenção programada').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Aviso inativo').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Recepção').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Todos os usuários').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Bloqueante').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Ativo').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('Inativo').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1);
    });

    it('envia filtros de busca, situação e tipo para a listagem', () => {
        const { rerender } = renderPage();
        const lastParams = () =>
            mocks.useNoticesList.mock.calls.at(-1)?.[0] as NoticesListParams | undefined;

        fireEvent.change(screen.getByLabelText('Buscar avisos por título ou mensagem'), {
            target: { value: 'manutenção' },
        });
        rerender(
            <MemoryRouter initialEntries={['/app/avisos']}>
                <NoticesPage />
            </MemoryRouter>,
        );

        fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'inactive' } });
        expect(lastParams()).toMatchObject({ isActive: false, page: 1 });

        fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'blocking' } });
        expect(lastParams()).toMatchObject({ isBlocking: true, page: 1 });
    });

    it('confirma e executa a exclusão do aviso', async () => {
        renderPage();

        fireEvent.click(
            screen.getAllByRole('button', { name: 'Excluir aviso Manutenção programada' })[0]!,
        );
        expect(screen.getByText('Excluir aviso')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Confirmar exclusão' }));
        await waitFor(() =>
            expect(mocks.deleteNotice).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111'),
        );
    });

    it('oculta ações de gerenciamento e botão de novo aviso sem notices:manage', () => {
        setPermissions(['notices:show']);
        renderPage();

        expect(screen.queryByRole('button', { name: 'Novo aviso' })).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Editar aviso Manutenção programada' }),
        ).not.toBeInTheDocument();
        expect(screen.getByText(/2 avisos/)).toBeInTheDocument();
    });

    it('exibe acesso restrito sem notices:show', () => {
        setPermissions([]);
        renderPage();

        expect(screen.getByText('Acesso restrito')).toBeInTheDocument();
        expect(
            screen.getByText(
                'Você não possui a permissão notices:show necessária para visualizar os avisos.',
            ),
        ).toBeInTheDocument();
    });
});
