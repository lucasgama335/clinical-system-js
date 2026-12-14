import { QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import { MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import {
    BrowserRouter,
    Navigate,
    Outlet,
    Route,
    Routes,
    useLocation,
    useNavigate,
    type Location,
} from 'react-router';
import { SeasonalEffects } from './components/seasonal/SeasonalEffects';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { FullScreenSpinner } from './components/ui/FullScreenSpinner';
import { ToastViewport } from './components/ui/ToastViewport';
import { useCurrentUser, useMyPermissions } from './hooks/useAuthQueries';
import { useMyConsents } from './hooks/useConsentsQueries';
import { queryClient } from './lib/queryClient';
import { LoginPage } from './pages/auth/LoginPage';
import { CalendarPage } from './pages/dashboard/CalendarPage';
import { CashierPage } from './pages/dashboard/CashierPage';
import { PatientsPage } from './pages/dashboard/PatientsPage';
import { ErrorPage } from './pages/errors/ErrorPage';
import { useAppStore } from './store/useAppStore';
import { useAuthStore } from './store/useAuthStore';
import { applyPrimaryColorToDocument, DEFAULT_PRIMARY_COLOR } from './utils/themeColor';

// Importação sob demanda (chunks separados no build do Vite)
const DashboardLayout = lazy(() =>
    import('./components/layout/DashboardLayout').then((m) => ({ default: m.DashboardLayout })),
);
const ConfirmEmailPage = lazy(() =>
    import('./pages/auth/ConfirmEmailPage').then((m) => ({ default: m.ConfirmEmailPage })),
);
const ForgotPasswordPage = lazy(() =>
    import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const TwoFactorPage = lazy(() =>
    import('./pages/auth/TwoFactorPage').then((m) => ({ default: m.TwoFactorPage })),
);
const HomePage = lazy(() =>
    import('./pages/dashboard/HomePage').then((m) => ({ default: m.HomePage })),
);
const DepartmentsPage = lazy(() =>
    import('./pages/dashboard/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })),
);
const DepartmentFormPage = lazy(() =>
    import('./pages/dashboard/DepartmentFormPage').then((m) => ({ default: m.DepartmentFormPage })),
);
const PermissionsPage = lazy(() =>
    import('./pages/dashboard/PermissionsPage').then((m) => ({ default: m.PermissionsPage })),
);
const UsersPage = lazy(() =>
    import('./pages/dashboard/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const UserFormPage = lazy(() =>
    import('./pages/dashboard/UserFormPage').then((m) => ({ default: m.UserFormPage })),
);
const ProfilePage = lazy(() =>
    import('./pages/dashboard/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const AuditLogsPage = lazy(() =>
    import('./pages/dashboard/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const AcceptConsentsPage = lazy(() =>
    import('./pages/auth/AcceptConsentsPage').then((m) => ({ default: m.AcceptConsentsPage })),
);

function ThemeSynchronizer() {
    const theme = useAppStore((s) => s.theme);
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;

    useEffect(() => {
        const root = document.documentElement;
        const apply = () => {
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            const shouldBeDark = theme === 'dark' || (theme === 'system' && prefersDark);
            root.classList.toggle('dark', shouldBeDark);
        };

        apply();

        if (theme === 'system') {
            const media = window.matchMedia('(prefers-color-scheme: dark)');
            media.addEventListener('change', apply);
            return () => media.removeEventListener('change', apply);
        }
    }, [theme]);

    useEffect(() => {
        applyPrimaryColorToDocument(primaryColor);
    }, [primaryColor]);

    return null;
}

function SessionCacheSynchronizer() {
    const status = useAuthStore((s) => s.status);

    useEffect(() => {
        if (status === 'unauthenticated') {
            queryClient.clear();
        }
    }, [status]);

    return null;
}

function SessionCrossTabRedirector() {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();
    const navigate = useNavigate();
    const prevStatusRef = useRef(status);

    useEffect(() => {
        const wasAuthenticated = prevStatusRef.current === 'authenticated';
        prevStatusRef.current = status;

        if (wasAuthenticated && status === 'unauthenticated') {
            const isInsideApp = location.pathname.startsWith('/app');
            if (isInsideApp) {
                navigate('/login', { replace: true, state: { from: location } });
            }
        }
    }, [status, location, navigate]);

    return null;
}

function RootEntry() {
    const status = useAuthStore((s) => s.status);

    if (status === 'loading') return <FullScreenSpinner />;

    return <Navigate to={status === 'authenticated' ? '/app' : '/login'} replace />;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();
    const { data: currentUser, isLoading, isError, error } = useCurrentUser();
    const {
        data: myConsents,
        isLoading: isLoadingConsents,
        isError: isConsentsError,
        error: consentsError,
    } = useMyConsents(Boolean(currentUser?.isEmailConfirmed));

    if (status === 'loading') return <FullScreenSpinner />;
    if (status === 'unauthenticated') {
        return <Navigate to="/login" replace state={{ from: location }} />;
    }
    if (isLoading) return <FullScreenSpinner />;
    if (isError || !currentUser) {
        const httpStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (httpStatus === 401) {
            return <Navigate to="/login" replace state={{ from: location }} />;
        }
        return <Navigate to="/erro/503" replace />;
    }
    if (!currentUser.isEmailConfirmed) {
        return <Navigate to="/confirmar-email" replace />;
    }
    if (isLoadingConsents) return <FullScreenSpinner />;
    if (isConsentsError || !myConsents) {
        const httpStatus = axios.isAxiosError(consentsError)
            ? consentsError.response?.status
            : undefined;
        if (httpStatus === 401) {
            return <Navigate to="/login" replace state={{ from: location }} />;
        }
        return <Navigate to="/erro/503" replace />;
    }
    if (!myConsents.isCompliant) {
        return <Navigate to="/aceitar-termos" replace />;
    }

    return <>{children}</>;
}

interface PermissionRouteProps {
    requiredPermissions: string[];
    mode?: 'all' | 'any';
    redirectTo?: string;
    children: ReactNode;
}

export function PermissionRoute({
    requiredPermissions,
    mode = 'all',
    redirectTo = '/erro/403',
    children,
}: PermissionRouteProps) {
    const { isLoading, isError, error, can } = useMyPermissions();

    if (isLoading) return <FullScreenSpinner />;

    if (isError) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (status === 403) {
            return <Navigate to={redirectTo} replace />;
        }
        if (status === 401) {
            return <Navigate to="/login" replace />;
        }
        return <Navigate to="/erro/503" replace />;
    }

    const hasAccess =
        mode === 'any'
            ? requiredPermissions.some((perm) => can(perm))
            : requiredPermissions.every((perm) => can(perm));

    if (!hasAccess) {
        return <Navigate to={redirectTo} replace />;
    }

    return <>{children}</>;
}

function GuestRoute() {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();

    if (status === 'loading') return <FullScreenSpinner />;

    if (status === 'authenticated') {
        const redirectTo = (location.state as { from?: Location } | null)?.from?.pathname || '/app';
        return <Navigate to={redirectTo} replace />;
    }

    return <Outlet />;
}

function RouteErrorBoundary({ children }: { children: ReactNode }) {
    const location = useLocation();

    return (
        <ErrorBoundary resetKey={location.pathname} fallback={<ErrorPage code="500" />}>
            {children}
        </ErrorBoundary>
    );
}

export default function App() {
    const reducedMotion = useAppStore((s) => s.reducedMotion);

    return (
        <QueryClientProvider client={queryClient}>
            <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
                <ThemeSynchronizer />
                <SessionCacheSynchronizer />
                <BrowserRouter>
                    <SessionCrossTabRedirector />
                    <RouteErrorBoundary>
                        <Suspense fallback={<FullScreenSpinner />}>
                            <Routes>
                                {/* Segmento: Autenticação */}
                                <Route path="/" element={<RootEntry />} />

                                {/* Rotas exclusivas para quem NÃO está logado */}
                                <Route element={<GuestRoute />}>
                                    <Route path="/login" element={<LoginPage />} />
                                    <Route
                                        path="/autenticacao-dois-fatores"
                                        element={<TwoFactorPage />}
                                    />
                                </Route>

                                {/* Abertas para links vindos do e-mail (?token=...), mesmo se houver sessão ativa */}
                                <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
                                <Route path="/confirmar-email" element={<ConfirmEmailPage />} />
                                <Route path="/aceitar-termos" element={<AcceptConsentsPage />} />

                                {/* Segmento: App */}
                                <Route
                                    path="/app"
                                    element={
                                        <ProtectedRoute>
                                            <DashboardLayout />
                                        </ProtectedRoute>
                                    }
                                >
                                    <Route index element={<HomePage />} />

                                    {/* Pacientes */}
                                    <Route path="patients" element={<PatientsPage />} />

                                    {/* Calendar */}
                                    <Route path="calendar" element={<CalendarPage />} />

                                    {/* Cashier */}
                                    <Route path="cashier" element={<CashierPage />} />

                                    {/* Departamentos */}
                                    <Route
                                        path="departamentos"
                                        element={
                                            <PermissionRoute
                                                requiredPermissions={['departments:show']}
                                            >
                                                <DepartmentsPage />
                                            </PermissionRoute>
                                        }
                                    />
                                    <Route
                                        path="departamentos/novo"
                                        element={
                                            <PermissionRoute
                                                requiredPermissions={['departments:create']}
                                            >
                                                <DepartmentFormPage />
                                            </PermissionRoute>
                                        }
                                    />
                                    <Route
                                        path="departamentos/:departmentId/editar"
                                        element={
                                            <PermissionRoute
                                                requiredPermissions={[
                                                    'departments:show',
                                                    'departments:update',
                                                ]}
                                            >
                                                <DepartmentFormPage />
                                            </PermissionRoute>
                                        }
                                    />

                                    {/* Permissões */}
                                    <Route
                                        path="permissoes"
                                        element={
                                            <PermissionRoute
                                                requiredPermissions={['permissions:show']}
                                            >
                                                <PermissionsPage />
                                            </PermissionRoute>
                                        }
                                    />

                                    {/* Usuários */}
                                    <Route
                                        path="usuarios"
                                        element={
                                            <PermissionRoute requiredPermissions={['users:show']}>
                                                <UsersPage />
                                            </PermissionRoute>
                                        }
                                    />
                                    <Route
                                        path="usuarios/novo"
                                        element={
                                            <PermissionRoute requiredPermissions={['users:create']}>
                                                <UserFormPage />
                                            </PermissionRoute>
                                        }
                                    />
                                    <Route
                                        path="usuarios/:userId/editar"
                                        element={
                                            <PermissionRoute requiredPermissions={['users:show']}>
                                                <PermissionRoute
                                                    requiredPermissions={[
                                                        'users:update',
                                                        'user-access:show',
                                                    ]}
                                                    mode="any"
                                                >
                                                    <UserFormPage />
                                                </PermissionRoute>
                                            </PermissionRoute>
                                        }
                                    />

                                    {/* Auditoria */}
                                    <Route
                                        path="auditoria"
                                        element={
                                            <PermissionRoute
                                                requiredPermissions={['audit-logs:show']}
                                            >
                                                <AuditLogsPage />
                                            </PermissionRoute>
                                        }
                                    />

                                    {/* Perfil (acessível a qualquer usuário autenticado) */}
                                    <Route path="perfil" element={<ProfilePage />} />
                                </Route>

                                {/* Segmento: Páginas de Erro */}
                                <Route path="/erro/401" element={<ErrorPage code="401" />} />
                                <Route path="/erro/403" element={<ErrorPage code="403" />} />
                                <Route path="/erro/404" element={<ErrorPage code="404" />} />
                                <Route path="/erro/500" element={<ErrorPage code="500" />} />
                                <Route path="/erro/503" element={<ErrorPage code="503" />} />

                                <Route path="*" element={<ErrorPage code="404" />} />
                            </Routes>
                        </Suspense>
                    </RouteErrorBoundary>
                    <SeasonalEffects />
                    <ToastViewport />
                </BrowserRouter>
            </MotionConfig>
        </QueryClientProvider>
    );
}
