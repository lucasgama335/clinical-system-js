import { useAuthStore } from '@/shared/stores/authStore';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestRoute } from '../GuestRoute';
import { PermissionRoute } from '../PermissionRoute';
import { ProtectedRoute } from '../ProtectedRoute';
import { RootEntry } from '../RootEntry';

const mocks = vi.hoisted(() => ({
    useCurrentUser: vi.fn(),
    useMyConsents: vi.fn(),
    useMyPermissions: vi.fn(),
    useMyNotices: vi.fn(),
    useMarkNoticeViewed: vi.fn(),
    useLogout: vi.fn(),
}));

vi.mock('@/features/auth/api/authQueries', () => ({
    useCurrentUser: mocks.useCurrentUser,
}));

vi.mock('@/features/consents/api/consentsQueries', () => ({
    useMyConsents: mocks.useMyConsents,
}));

vi.mock('@/features/auth/hooks/useMyPermissions', () => ({
    useMyPermissions: mocks.useMyPermissions,
}));

vi.mock('@/features/notices/api/noticesQueries', () => ({
    useMyNotices: mocks.useMyNotices,
    useMarkNoticeViewed: mocks.useMarkNoticeViewed,
}));

vi.mock('@/features/auth/hooks/useLogout', () => ({
    useLogout: mocks.useLogout,
}));

interface QueryMockInput {
    data?: unknown;
    isLoading?: boolean;
    isError?: boolean;
    error?: unknown;
}

function setNoticesMocks(notices: QueryMockInput = {}): void {
    mocks.useMyNotices.mockReturnValue({
        data: 'data' in notices ? notices.data : [],
        isLoading: notices.isLoading ?? false,
        isError: notices.isError ?? false,
        error: notices.error ?? null,
        refetch: vi.fn(),
    });
}

function setProtectedMocks(
    currentUser: QueryMockInput = {},
    consents: QueryMockInput = {},
    notices: QueryMockInput = {},
): void {
    mocks.useCurrentUser.mockReturnValue({
        data: 'data' in currentUser ? currentUser.data : { isEmailConfirmed: true },
        isLoading: currentUser.isLoading ?? false,
        isError: currentUser.isError ?? false,
        error: currentUser.error ?? null,
    });
    mocks.useMyConsents.mockReturnValue({
        data: 'data' in consents ? consents.data : { isCompliant: true },
        isLoading: consents.isLoading ?? false,
        isError: consents.isError ?? false,
        error: consents.error ?? null,
        refetch: vi.fn(),
    });
    setNoticesMocks(notices);
}

function setPermissionsMocks(overrides: QueryMockInput & { can?: (code: string) => boolean } = {}) {
    mocks.useMyPermissions.mockReturnValue({
        data: 'data' in overrides ? overrides.data : undefined,
        isLoading: overrides.isLoading ?? false,
        isError: overrides.isError ?? false,
        error: overrides.error ?? null,
        can: overrides.can ?? (() => false),
    });
}

function axiosError(status: number) {
    return { isAxiosError: true, response: { status } };
}

interface GuardRouteOptions {
    path?: string;
    initialEntry?: string | { pathname: string; state?: { from?: { pathname: string } } };
    extraRoutes?: ReactNode;
}

function renderGuard(element: ReactNode, options: GuardRouteOptions = {}) {
    const { path = '/protegida', initialEntry = path, extraRoutes } = options;
    return render(
        <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
                <Route path={path} element={element} />
                {extraRoutes}
                <Route path="/app" element={<div>area app</div>} />
                <Route path="/app/agenda" element={<div>agenda interna</div>} />
                <Route path="/app/pacientes" element={<div>lista de pacientes</div>} />
                <Route path="/login" element={<div>tela login</div>} />
                <Route path="/confirmar-email" element={<div>confirmar email</div>} />
                <Route path="/aceitar-termos" element={<div>aceitar termos</div>} />
                <Route path="/erro/503" element={<div>erro 503</div>} />
                <Route path="/erro/403" element={<div>erro 403</div>} />
            </Routes>
        </MemoryRouter>,
    );
}

function renderGuestRoute(initialEntry: string | { pathname: string; state?: unknown }) {
    return render(
        <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
                <Route path="/login" element={<GuestRoute />}>
                    <Route index element={<div>formulario de login</div>} />
                </Route>
                <Route path="/app" element={<div>area app</div>} />
                <Route path="/app/agenda" element={<div>agenda interna</div>} />
            </Routes>
        </MemoryRouter>,
    );
}

function expectSpinner() {
    expect(screen.getByRole('status')).toHaveTextContent('Carregando sessão');
}

describe('[INTEGRATION TEST]: guardas de rota', () => {
    beforeEach(() => {
        useAuthStore.setState({ accessToken: null, status: 'loading' });
        setProtectedMocks();
        setPermissionsMocks();
        mocks.useMarkNoticeViewed.mockReturnValue({
            mutateAsync: vi.fn().mockResolvedValue(undefined),
            isPending: false,
        });
        mocks.useLogout.mockReturnValue({ logout: vi.fn(), isLoggingOut: false });
    });

    describe('ProtectedRoute', () => {
        const element = (
            <ProtectedRoute>
                <div>conteudo protegido</div>
            </ProtectedRoute>
        );

        it('exibe carregamento enquanto a sessão é inicializada', () => {
            renderGuard(element);
            expectSpinner();
        });

        it('redireciona usuário não autenticado para o login', () => {
            useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
            renderGuard(element);
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });

        it('exibe carregamento enquanto busca o usuário atual', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ isLoading: true });
            renderGuard(element);
            expectSpinner();
        });

        it('redireciona para o login quando o usuário atual retorna 401', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ isError: true, error: axiosError(401) });
            renderGuard(element);
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });

        it('redireciona para indisponibilidade em outros erros do usuário sem dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ data: null, isError: true, error: axiosError(500) });
            renderGuard(element);
            expect(screen.getByText('erro 503')).toBeInTheDocument();
        });

        it('mantém o conteúdo quando a atualização do usuário falha com dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ isError: true, error: axiosError(500) });
            renderGuard(element);
            expect(screen.getByText('conteudo protegido')).toBeInTheDocument();
        });

        it('redireciona para indisponibilidade quando não há usuário', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ data: null });
            renderGuard(element);
            expect(screen.getByText('erro 503')).toBeInTheDocument();
        });

        it('redireciona para confirmação de e-mail quando pendente', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({ data: { isEmailConfirmed: false } });
            renderGuard(element);
            expect(screen.getByText('confirmar email')).toBeInTheDocument();
        });

        it('exibe carregamento enquanto busca consentimentos', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, { isLoading: true });
            renderGuard(element);
            expectSpinner();
        });

        it('redireciona para o login quando consentimentos retornam 401', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, { isError: true, error: axiosError(401) });
            renderGuard(element);
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });

        it('redireciona para indisponibilidade em outros erros de consentimentos sem dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, { data: null, isError: true, error: axiosError(403) });
            renderGuard(element);
            expect(screen.getByText('erro 503')).toBeInTheDocument();
        });

        it('mantém o conteúdo quando a atualização de consentimentos falha com dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, { isError: true, error: axiosError(500) });
            renderGuard(element);
            expect(screen.getByText('conteudo protegido')).toBeInTheDocument();
        });

        it('redireciona para aceite de termos quando não está em conformidade', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, { data: { isCompliant: false } });
            renderGuard(element);
            expect(screen.getByText('aceitar termos')).toBeInTheDocument();
        });

        it('renderiza o conteúdo quando a sessão está completa', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            renderGuard(element);
            expect(screen.getByText('conteudo protegido')).toBeInTheDocument();
        });

        it('exibe carregamento enquanto busca os avisos do usuário', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, {}, { isLoading: true });
            renderGuard(element);
            expectSpinner();
        });

        it('redireciona para o login quando os avisos retornam 401', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, {}, { isError: true, error: axiosError(401) });
            renderGuard(element);
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });

        it('redireciona para indisponibilidade em erro de avisos sem dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, {}, { data: null, isError: true, error: axiosError(500) });
            renderGuard(element);
            expect(screen.getByText('erro 503')).toBeInTheDocument();
        });

        it('mantém o conteúdo quando a atualização de avisos falha com dados em cache', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks({}, {}, { isError: true, error: axiosError(500) });
            renderGuard(element);
            expect(screen.getByText('conteudo protegido')).toBeInTheDocument();
        });

        it('bloqueia todo o conteúdo quando existe aviso bloqueante pendente', async () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            const mutateAsync = vi.fn().mockResolvedValue(undefined);
            mocks.useMarkNoticeViewed.mockReturnValue({ mutateAsync, isPending: false });
            setProtectedMocks(
                {},
                {},
                {
                    data: [
                        {
                            id: 'notice-blocking',
                            title: 'Manutenção obrigatória',
                            message: 'Leia antes de continuar.',
                            isBlocking: true,
                            expiresAt: null,
                            createdAt: '2026-12-29T12:00:00.000Z',
                            viewedAt: null,
                        },
                    ],
                },
            );
            renderGuard(element);

            expect(screen.queryByText('conteudo protegido')).not.toBeInTheDocument();
            const dialog = screen.getByRole('alertdialog');
            expect(dialog).toHaveTextContent('Manutenção obrigatória');
            expect(dialog).toHaveTextContent('Leia antes de continuar.');

            fireEvent.click(screen.getByRole('button', { name: 'Estou ciente' }));
            await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('notice-blocking'));
        });

        it('libera o conteúdo quando o aviso bloqueante já foi visualizado', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            setProtectedMocks(
                {},
                {},
                {
                    data: [
                        {
                            id: 'notice-blocking',
                            title: 'Manutenção obrigatória',
                            message: 'Leia antes de continuar.',
                            isBlocking: true,
                            expiresAt: null,
                            createdAt: '2026-12-29T12:00:00.000Z',
                            viewedAt: '2026-12-29T12:05:00.000Z',
                        },
                    ],
                },
            );
            renderGuard(element);

            expect(screen.getByText('conteudo protegido')).toBeInTheDocument();
            expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        });
    });

    describe('GuestRoute', () => {
        it('exibe carregamento enquanto a sessão é inicializada', () => {
            renderGuestRoute('/login');
            expectSpinner();
        });

        it('renderiza o formulário para usuário não autenticado', () => {
            useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
            renderGuestRoute('/login');
            expect(screen.getByText('formulario de login')).toBeInTheDocument();
        });

        it('redireciona usuário autenticado para a área interna', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            renderGuestRoute('/login');
            expect(screen.getByText('area app')).toBeInTheDocument();
        });

        it('preserva o destino interno original', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            renderGuestRoute({
                pathname: '/login',
                state: { from: { pathname: '/app/agenda' } },
            });
            expect(screen.getByText('agenda interna')).toBeInTheDocument();
        });

        it('ignora destinos externos e redireciona para a área interna', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            renderGuestRoute({
                pathname: '/login',
                state: { from: { pathname: 'https://exemplo.com/app' } },
            });
            expect(screen.getByText('area app')).toBeInTheDocument();
        });
    });

    describe('RootEntry', () => {
        it('exibe carregamento enquanto a sessão é inicializada', () => {
            renderGuard(<RootEntry />, { path: '/', initialEntry: '/' });
            expectSpinner();
        });

        it('redireciona autenticado para a área interna', () => {
            useAuthStore.setState({ accessToken: 't', status: 'authenticated' });
            renderGuard(<RootEntry />, { path: '/', initialEntry: '/' });
            expect(screen.getByText('area app')).toBeInTheDocument();
        });

        it('redireciona não autenticado para o login', () => {
            useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
            renderGuard(<RootEntry />, { path: '/', initialEntry: '/' });
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });
    });

    describe('PermissionRoute', () => {
        it('exibe carregamento enquanto verifica permissões', () => {
            setPermissionsMocks({ isLoading: true });
            renderGuard(
                <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}>
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expectSpinner();
        });

        it('redireciona para o destino padrão em erro 403', () => {
            setPermissionsMocks({ isError: true, error: axiosError(403) });
            renderGuard(
                <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}>
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('erro 403')).toBeInTheDocument();
        });

        it('respeita destino customizado em erro 403', () => {
            setPermissionsMocks({ isError: true, error: axiosError(403) });
            renderGuard(
                <PermissionRoute
                    requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}
                    redirectTo="/app/pacientes"
                >
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('lista de pacientes')).toBeInTheDocument();
        });

        it('redireciona para o login em erro 401', () => {
            setPermissionsMocks({ isError: true, error: axiosError(401) });
            renderGuard(
                <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}>
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('tela login')).toBeInTheDocument();
        });

        it('redireciona para indisponibilidade em erro inesperado', () => {
            setPermissionsMocks({ isError: true, error: axiosError(500) });
            renderGuard(
                <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}>
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('erro 503')).toBeInTheDocument();
        });

        it('usa permissões em cache quando uma atualização falha com erro transitório', () => {
            setPermissionsMocks({
                data: { isSuperUser: false, permissions: [PERMISSIONS.PATIENTS_SHOW] },
                isError: true,
                error: axiosError(500),
                can: (code) => code === PERMISSIONS.PATIENTS_SHOW,
            });
            renderGuard(
                <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_SHOW]}>
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('permitido')).toBeInTheDocument();
        });

        it('exige todas as permissões no modo padrão', () => {
            setPermissionsMocks({ can: (code) => code === PERMISSIONS.PATIENTS_SHOW });
            renderGuard(
                <PermissionRoute
                    requiredPermissions={[PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.USERS_SHOW]}
                >
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('erro 403')).toBeInTheDocument();

            setPermissionsMocks({
                can: (code) =>
                    code === PERMISSIONS.PATIENTS_SHOW || code === PERMISSIONS.USERS_SHOW,
            });
            renderGuard(
                <PermissionRoute
                    requiredPermissions={[PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.USERS_SHOW]}
                >
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('permitido')).toBeInTheDocument();
        });

        it('aceita qualquer permissão no modo any', () => {
            setPermissionsMocks({ can: (code) => code === PERMISSIONS.PATIENTS_SHOW });
            renderGuard(
                <PermissionRoute
                    mode="any"
                    requiredPermissions={[PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.USERS_SHOW]}
                >
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('permitido')).toBeInTheDocument();

            setPermissionsMocks({ can: () => false });
            renderGuard(
                <PermissionRoute
                    mode="any"
                    requiredPermissions={[PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.USERS_SHOW]}
                >
                    <div>permitido</div>
                </PermissionRoute>,
            );
            expect(screen.getByText('erro 403')).toBeInTheDocument();
        });
    });
});
