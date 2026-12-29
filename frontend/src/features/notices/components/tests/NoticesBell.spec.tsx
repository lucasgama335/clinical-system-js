import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiUserNotice } from '../../types';
import { NoticesBell } from '../NoticesBell';

const mocks = vi.hoisted(() => ({
    useMyNotices: vi.fn(),
    markViewed: vi.fn(),
}));

vi.mock('../../api/noticesQueries', () => ({
    useMyNotices: mocks.useMyNotices,
    useMarkNoticeViewed: () => ({
        mutate: mocks.markViewed,
        isPending: false,
    }),
}));

const NOTICES: ApiUserNotice[] = [
    {
        id: 'unread-1',
        title: 'Reunião geral',
        message: 'Amanhã às 9h no auditório.',
        isBlocking: false,
        expiresAt: null,
        createdAt: '2026-12-29T12:00:00.000Z',
        viewedAt: null,
    },
    {
        id: 'viewed-1',
        title: 'Novo sistema',
        message: 'Bem-vindo ao novo sistema.',
        isBlocking: false,
        expiresAt: null,
        createdAt: '2026-12-28T12:00:00.000Z',
        viewedAt: '2026-12-28T13:00:00.000Z',
    },
    {
        id: 'blocking-unread',
        title: 'Aviso bloqueante não confirmado',
        message: 'Não deve aparecer no sino.',
        isBlocking: true,
        expiresAt: null,
        createdAt: '2026-12-29T13:00:00.000Z',
        viewedAt: null,
    },
    {
        id: 'blocking-viewed',
        title: 'Aviso bloqueante confirmado',
        message: 'Já confirmado pelo usuário.',
        isBlocking: true,
        expiresAt: null,
        createdAt: '2026-12-27T12:00:00.000Z',
        viewedAt: '2026-12-27T12:30:00.000Z',
    },
];

function setNoticesState(overrides: Record<string, unknown> = {}) {
    mocks.useMyNotices.mockReturnValue({
        data: NOTICES,
        isLoading: false,
        isFetching: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    });
}

function renderBell() {
    return render(
        <MemoryRouter>
            <NoticesBell />
        </MemoryRouter>,
    );
}

describe('[INTEGRATION TEST]: NoticesBell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setNoticesState();
    });

    it('mostra badge de não visualizados e separa lidos e não lidos no dropdown', () => {
        renderBell();

        const trigger = screen.getByRole('button', { name: 'Avisos, 1 não visualizados' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(screen.getByText('1')).toBeInTheDocument();

        fireEvent.click(trigger);

        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        const menu = screen.getByRole('menu', { name: 'Avisos' });
        expect(menu).toHaveTextContent('Não visualizados');
        expect(menu).toHaveTextContent('Visualizados');
        expect(screen.getByText('Reunião geral')).toBeInTheDocument();
        expect(screen.getByText('Novo sistema')).toBeInTheDocument();
        expect(screen.getByText('Aviso bloqueante confirmado')).toBeInTheDocument();
        expect(screen.queryByText('Aviso bloqueante não confirmado')).not.toBeInTheDocument();
    });

    it('abre o detalhe e marca o aviso não lido como visualizado ao clicar', () => {
        renderBell();

        fireEvent.click(screen.getByRole('button', { name: 'Avisos, 1 não visualizados' }));
        fireEvent.click(screen.getByRole('menuitem', { name: /Reunião geral/ }));

        expect(mocks.markViewed).toHaveBeenCalledWith('unread-1', expect.any(Object));
        expect(screen.getByRole('dialog')).toHaveTextContent('Amanhã às 9h no auditório.');
    });

    it('não marca novamente um aviso já visualizado', () => {
        renderBell();

        fireEvent.click(screen.getByRole('button', { name: 'Avisos, 1 não visualizados' }));
        fireEvent.click(screen.getByRole('menuitem', { name: /Novo sistema/ }));

        expect(mocks.markViewed).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toHaveTextContent('Bem-vindo ao novo sistema.');
    });

    it('exibe estado vazio quando não há avisos e fecha com Escape', async () => {
        setNoticesState({ data: [] });
        renderBell();

        const trigger = screen.getByRole('button', { name: 'Avisos' });
        fireEvent.click(trigger);
        expect(screen.getByText('Nenhum aviso disponível')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await waitFor(() =>
            expect(screen.queryByRole('menu', { name: 'Avisos' })).not.toBeInTheDocument(),
        );
        expect(trigger).toHaveFocus();
    });

    it('exibe erro com opção de tentar novamente', () => {
        const refetch = vi.fn();
        setNoticesState({ data: undefined, isError: true, error: new Error('Falha'), refetch });
        renderBell();

        fireEvent.click(screen.getByRole('button', { name: 'Avisos' }));
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
        expect(refetch).toHaveBeenCalled();
    });
});
