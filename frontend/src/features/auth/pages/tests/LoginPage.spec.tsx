import { useAppStore } from '@/shared/stores/appStore';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogin } from '../../api/authQueries';
import { LoginPage } from '../LoginPage';

vi.mock('../../api/authQueries', () => ({
    useLogin: vi.fn(),
}));

vi.mock('@/shared/components/layout/AuthLayout', () => ({
    AuthLayout: ({ title, children }: { title: string; children: ReactNode }) => (
        <main>
            <h1>{title}</h1>
            {children}
        </main>
    ),
}));

const mockedUseLogin = vi.mocked(useLogin);

function TwoFactorTarget() {
    const location = useLocation();
    const state = location.state as { challengeToken?: string; email?: string } | null;
    return (
        <div>
            <p>desafio dois fatores</p>
            <p>{state?.challengeToken}</p>
            <p>{state?.email}</p>
        </div>
    );
}

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/login']}>
            <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/autenticacao-dois-fatores" element={<TwoFactorTarget />} />
            </Routes>
        </MemoryRouter>,
    );
}

function mockLoginMutation(options: { isPending?: boolean; mutateAsync: () => Promise<unknown> }) {
    mockedUseLogin.mockReturnValue({
        mutateAsync: options.mutateAsync,
        isPending: options.isPending ?? false,
    } as unknown as ReturnType<typeof useLogin>);
}

describe('[INTEGRATION TEST]: página de login', () => {
    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
        mockLoginMutation({ mutateAsync: vi.fn() });
    });

    it('exibe erros de validação sem chamar a mutação', async () => {
        const mutateAsync = vi.fn();
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(await screen.findByText('Informe seu e-mail corporativo.')).toBeInTheDocument();
        expect(await screen.findByText('Informe sua senha de acesso.')).toBeInTheDocument();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    it('valida formato de e-mail e tamanho de senha', async () => {
        const mutateAsync = vi.fn();
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'email-invalido');
        await user.type(screen.getByLabelText(/^Senha/), '123');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(await screen.findByText('Digite um endereço de e-mail válido.')).toBeInTheDocument();
        expect(
            await screen.findByText('A senha deve conter no mínimo 6 caracteres.'),
        ).toBeInTheDocument();
        expect(mutateAsync).not.toHaveBeenCalled();
    });

    it('envia credenciais e adiciona toast de sucesso para usuário confirmado', async () => {
        const mutateAsync = vi.fn().mockResolvedValue({
            requiresTwoFactor: false,
            accessToken: 'token',
            user: { firstName: 'Ana', isEmailConfirmed: true },
        });
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'ana@clinica.com');
        await user.type(screen.getByLabelText(/^Senha/), 'segredo123');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(mutateAsync).toHaveBeenCalledWith({
            email: 'ana@clinica.com',
            password: 'segredo123',
            rememberMe: true,
        });
        expect(useAppStore.getState().toasts).toEqual([
            expect.objectContaining({
                variant: 'success',
                title: 'Bem-vindo, Ana!',
                description: 'Sessão iniciada com sucesso.',
            }),
        ]);
    });

    it('informa confirmação pendente de e-mail com toast neutro', async () => {
        const mutateAsync = vi.fn().mockResolvedValue({
            requiresTwoFactor: false,
            accessToken: 'token',
            user: { firstName: 'Ana', isEmailConfirmed: false },
        });
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'ana@clinica.com');
        await user.type(screen.getByLabelText(/^Senha/), 'segredo123');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'info',
            title: 'Confirme seu e-mail para continuar',
        });
    });

    it('navega para o desafio de dois fatores quando exigido', async () => {
        const mutateAsync = vi.fn().mockResolvedValue({
            requiresTwoFactor: true,
            challengeToken: 'desafio-123',
        });
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'ana@clinica.com');
        await user.type(screen.getByLabelText(/^Senha/), 'segredo123');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(await screen.findByText('desafio dois fatores')).toBeInTheDocument();
        expect(screen.getByText('desafio-123')).toBeInTheDocument();
        expect(screen.getByText('ana@clinica.com')).toBeInTheDocument();
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });

    it('exibe toast de erro quando o login falha', async () => {
        const mutateAsync = vi.fn().mockRejectedValue(new Error('Credenciais inválidas.'));
        mockLoginMutation({ mutateAsync });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'ana@clinica.com');
        await user.type(screen.getByLabelText(/^Senha/), 'senha-errada');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'error',
            title: 'Falha ao entrar',
            description: 'Verifique seu e-mail e senha.',
        });
    });

    it('exibe a mensagem de erro da API quando disponível', async () => {
        const apiError = {
            isAxiosError: true,
            response: {
                status: 401,
                data: { message: 'Credenciais inválidas.' },
                headers: {},
            },
        };
        mockLoginMutation({ mutateAsync: vi.fn().mockRejectedValue(apiError) });
        const user = userEvent.setup();
        renderPage();

        await user.type(screen.getByLabelText(/E-mail/), 'ana@clinica.com');
        await user.type(screen.getByLabelText(/^Senha/), 'senha-errada');
        await user.click(screen.getByRole('button', { name: 'Entrar no painel' }));

        expect(useAppStore.getState().toasts[0]).toMatchObject({
            variant: 'error',
            description: 'Credenciais inválidas.',
        });
    });

    it('desabilita o botão enquanto a mutação está pendente', () => {
        mockLoginMutation({ isPending: true, mutateAsync: vi.fn() });
        renderPage();

        expect(screen.getByRole('button', { name: 'Entrar no painel' })).toBeDisabled();
    });
});
