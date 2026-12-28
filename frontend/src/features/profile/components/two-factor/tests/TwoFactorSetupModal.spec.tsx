import { useAppStore } from '@/shared/stores/appStore';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TwoFactorSetupModal } from '../TwoFactorSetupModal';

const mutationState = vi.hoisted(() => ({
    isPending: false,
    mutateAsync: vi.fn(),
}));

vi.mock('../../../api/profileQueries', () => ({
    useConfirmTwoFactor: () => ({
        mutateAsync: mutationState.mutateAsync,
        isPending: mutationState.isPending,
    }),
}));

const setupData = {
    otpauthUrl: 'otpauth://totp/Clinica:ana@clinica.com?secret=ABCDEF123456',
    manualEntryKey: 'ABCDEF123456',
    expiresInSeconds: 300,
};

function renderModal() {
    const onClose = vi.fn();
    const onActivated = vi.fn();
    render(
        <TwoFactorSetupModal
            open
            setupData={setupData}
            onClose={onClose}
            onActivated={onActivated}
        />,
    );
    return { onClose, onActivated };
}

describe('[INTEGRATION TEST]: TwoFactorSetupModal', () => {
    beforeEach(() => {
        mutationState.isPending = false;
        mutationState.mutateAsync.mockReset();
        mutationState.mutateAsync.mockResolvedValue({ backupCodes: ['CODE-1'] });
        useAppStore.setState({ toasts: [] });
    });

    it('usa 6 campos de dígito no código de verificação e envia o código completo', async () => {
        const user = userEvent.setup();
        const { onActivated } = renderModal();

        expect(screen.getByText('Código de verificação (6 dígitos)')).toBeInTheDocument();
        const inputs = screen.getAllByLabelText(/Dígito \d de 6/);
        expect(inputs).toHaveLength(6);

        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        for (let index = 0; index < 6; index += 1) {
            await user.type(inputs[index]!, String(index + 1));
        }
        await user.click(screen.getByRole('button', { name: 'Confirmar e ativar' }));

        await waitFor(() => {
            expect(mutationState.mutateAsync).toHaveBeenCalledWith({
                code: '123456',
                password: 'Password@123',
            });
        });
        expect(onActivated).toHaveBeenCalledWith(['CODE-1']);
    });

    it('valida código incompleto sem chamar a API', async () => {
        const user = userEvent.setup();
        renderModal();

        await user.type(screen.getByLabelText(/Confirme sua senha atual/), 'Password@123');
        const inputs = screen.getAllByLabelText(/Dígito \d de 6/);
        await user.type(inputs[0]!, '1');
        await user.type(inputs[1]!, '2');
        await user.type(inputs[2]!, '3');
        await user.click(screen.getByRole('button', { name: 'Confirmar e ativar' }));

        expect(
            await screen.findByText('Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
        ).toBeInTheDocument();
        expect(mutationState.mutateAsync).not.toHaveBeenCalled();
    });
});
