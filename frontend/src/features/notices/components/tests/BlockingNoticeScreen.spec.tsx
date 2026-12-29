import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiUserNotice } from '../../types';
import { BlockingNoticeScreen } from '../BlockingNoticeScreen';

const mocks = vi.hoisted(() => ({
    markViewed: vi.fn(),
    logout: vi.fn(),
}));

vi.mock('../../api/noticesQueries', () => ({
    useMarkNoticeViewed: () => ({
        mutateAsync: mocks.markViewed,
        isPending: false,
    }),
}));

vi.mock('@/features/auth/hooks/useLogout', () => ({
    useLogout: () => ({
        logout: mocks.logout,
        isLoggingOut: false,
    }),
}));

const NOTICE: ApiUserNotice = {
    id: 'notice-1',
    title: 'Manutenção obrigatória',
    message: 'O sistema ficará indisponível das 22h às 23h.\nPlaneje seu atendimento.',
    isBlocking: true,
    expiresAt: null,
    createdAt: '2026-12-29T12:00:00.000Z',
    viewedAt: null,
};

describe('[INTEGRATION TEST]: BlockingNoticeScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.markViewed.mockResolvedValue({ ...NOTICE, viewedAt: '2026-12-29T12:05:00.000Z' });
        mocks.logout.mockResolvedValue(undefined);
    });

    it('exibe o aviso em tela cheia com alerta acessível e foco inicial na confirmação', () => {
        render(<BlockingNoticeScreen notice={NOTICE} />);

        const dialog = screen.getByRole('alertdialog');
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveTextContent('Aviso bloqueante');
        expect(dialog).toHaveTextContent('Manutenção obrigatória');
        expect(dialog).toHaveTextContent('O sistema ficará indisponível das 22h às 23h.');
        expect(screen.getByRole('button', { name: 'Estou ciente' })).toHaveFocus();
    });

    it('confirma a leitura do aviso e permite sair da conta', async () => {
        render(<BlockingNoticeScreen notice={NOTICE} />);

        fireEvent.click(screen.getByRole('button', { name: 'Estou ciente' }));
        await waitFor(() => expect(mocks.markViewed).toHaveBeenCalledWith('notice-1'));

        fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
        await waitFor(() => expect(mocks.logout).toHaveBeenCalledWith({ showToast: true }));
    });
});
