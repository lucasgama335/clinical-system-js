import { useAppStore } from '@/shared/stores/appStore';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DisableTwoFactorModal } from '../DisableTwoFactorModal';

const mutationState = vi.hoisted(() => ({
    isPending: false,
    mutateAsync: vi.fn(),
}));

vi.mock('../../../api/profileQueries', () => ({
    useDisableTwoFactor: () => ({
        mutateAsync: mutationState.mutateAsync,
        isPending: mutationState.isPending,
    }),
}));

function renderModal(overrides: Partial<{ open: boolean; onClose: () => void }> = {}) {
    const props = {
        open: true,
        onClose: vi.fn(),
        ...overrides,
    };
    const result = render(<DisableTwoFactorModal {...props} />);
    return { ...result, props };
}

describe('[INTEGRATION TEST]: DisableTwoFactorModal', () => {
    beforeEach(() => {
        mutationState.isPending = false;
        mutationState.mutateAsync.mockReset();
        mutationState.mutateAsync.mockResolvedValue(undefined);
        useAppStore.setState({ toasts: [] });
    });

    it('exibe aviso de logout/revogação de sessões e descrição do modal', () => {
        renderModal();

        expect(
            screen.getByRole('heading', { name: 'Desativar autenticação em dois fatores' }),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                'Sua conta ficará protegida apenas por senha, os dispositivos confiáveis serão revogados e todas as sessões ativas serão encerradas.',
            ),
        ).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Por segurança, ao confirmar você será desconectado imediatamente desta e de outras sessões e precisará entrar novamente.',
        );
    });

    it('valida senha e código TOTP obrigatórios antes de chamar a API', async () => {
        const user = userEvent.setup();
        renderModal();

        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        expect(await screen.findByText('Informe sua senha atual.')).toBeInTheDocument();
        expect(
            await screen.findByText(
                'Digite os 6 dígitos numéricos do seu aplicativo autenticador.',
            ),
        ).toBeInTheDocument();
        expect(mutationState.mutateAsync).not.toHaveBeenCalled();
    });

    it('envia senha + código TOTP, fecha o modal e adiciona toast informando que as sessões foram encerradas', async () => {
        const user = userEvent.setup();
        const { props } = renderModal();

        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        await user.type(screen.getByLabelText(/Código de verificação/), '123456');
        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        await waitFor(() => {
            expect(mutationState.mutateAsync).toHaveBeenCalledWith({
                password: 'Password@123',
                code: '123456',
            });
        });
        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'info',
                title: '2FA desativado',
                description:
                    'Os códigos de recuperação e dispositivos confiáveis foram removidos. Todas as sessões foram encerradas — entre novamente.',
            }),
        ]);
    });

    it('permite desativar com código de recuperação, normaliza para maiúsculas e envia o payload correto', async () => {
        const user = userEvent.setup();
        renderModal();

        await user.click(screen.getByRole('tab', { name: 'Recuperação' }));
        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        await user.type(
            screen.getByLabelText(/Código de recuperação de uso único/),
            'abcd-efgh-23',
        );
        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        await waitFor(() => {
            expect(mutationState.mutateAsync).toHaveBeenCalledWith({
                password: 'Password@123',
                recoveryCode: 'ABCD-EFGH-23',
            });
        });
    });

    it('mapeia erro de senha para o campo de senha e não fecha o modal nem adiciona toast', async () => {
        const user = userEvent.setup();
        mutationState.mutateAsync.mockRejectedValueOnce({
            isAxiosError: true,
            response: {
                status: 400,
                statusText: 'Bad Request',
                headers: {},
                data: { message: 'A senha atual está errada.' },
            },
        });
        const { props } = renderModal();

        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'wrong-pass');
        await user.type(screen.getByLabelText(/Código de verificação/), '123456');
        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        expect(await screen.findByText('A senha atual está errada.')).toBeInTheDocument();
        expect(props.onClose).not.toHaveBeenCalled();
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });

    it('mapeia erro da API de recovery code para o campo de recuperação', async () => {
        const user = userEvent.setup();
        mutationState.mutateAsync.mockRejectedValueOnce({
            isAxiosError: true,
            response: {
                status: 400,
                statusText: 'Bad Request',
                headers: {},
                data: { message: 'Código de recuperação inválido ou já utilizado.' },
            },
        });
        renderModal();

        await user.click(screen.getByRole('tab', { name: 'Recuperação' }));
        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        await user.type(
            screen.getByLabelText(/Código de recuperação de uso único/),
            'abcd-efgh-23',
        );
        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        expect(
            await screen.findByText('Código de recuperação inválido ou já utilizado.'),
        ).toBeInTheDocument();
    });

    it('exibe erro genérico de validação da API no campo de código TOTP', async () => {
        const user = userEvent.setup();
        mutationState.mutateAsync.mockRejectedValueOnce({
            isAxiosError: true,
            response: {
                status: 400,
                statusText: 'Bad Request',
                headers: {},
                data: { message: 'Código de verificação inválido.' },
            },
        });
        renderModal();

        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        await user.type(screen.getByLabelText(/Código de verificação/), '654321');
        await user.click(screen.getByRole('button', { name: 'Desativar 2FA' }));

        expect(await screen.findByText('Código de verificação inválido.')).toBeInTheDocument();
    });

    it('desabilita cancelar e fechar por Escape enquanto a mutação está pendente', () => {
        mutationState.isPending = true;
        renderModal();

        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Desativar 2FA' })).toBeDisabled();
    });
});
