import { DashboardLayout } from '@/app/layout/DashboardLayout';
import { SessionCrossTabRedirector } from '@/app/providers/SessionSynchronizer';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { SeasonalEffects } from '@/features/seasonal/components/SeasonalEffects';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { ToastViewport } from '@/shared/components/feedback/ToastViewport';
import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Outlet, RouterProvider, useLocation } from 'react-router';
import { GuestRoute } from './GuestRoute';
import { PermissionRoute } from './PermissionRoute';
import { ProtectedRoute } from './ProtectedRoute';
import { RootEntry } from './RootEntry';
import { RouteTitleManager } from './RouteTitleManager';

const ConfirmEmailPage = lazy(() =>
    import('@/features/auth/pages/ConfirmEmailPage').then((m) => ({ default: m.ConfirmEmailPage })),
);
const ForgotPasswordPage = lazy(() =>
    import('@/features/auth/pages/ForgotPasswordPage').then((m) => ({
        default: m.ForgotPasswordPage,
    })),
);
const TwoFactorPage = lazy(() =>
    import('@/features/auth/pages/TwoFactorPage').then((m) => ({ default: m.TwoFactorPage })),
);
const AcceptConsentsPage = lazy(() =>
    import('@/features/consents/pages/AcceptConsentsPage').then((m) => ({
        default: m.AcceptConsentsPage,
    })),
);
const HomePage = lazy(() =>
    import('@/features/dashboard/pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const ProfilePage = lazy(() =>
    import('@/features/profile/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const DepartmentsPage = lazy(() =>
    import('@/features/departments/pages/DepartmentsPage').then((m) => ({
        default: m.DepartmentsPage,
    })),
);
const DepartmentFormPage = lazy(() =>
    import('@/features/departments/pages/DepartmentFormPage').then((m) => ({
        default: m.DepartmentFormPage,
    })),
);
const PermissionsPage = lazy(() =>
    import('@/features/permissions/pages/PermissionsPage').then((m) => ({
        default: m.PermissionsPage,
    })),
);
const UsersPage = lazy(() =>
    import('@/features/users/pages/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const UserFormPage = lazy(() =>
    import('@/features/users/pages/UserFormPage').then((m) => ({ default: m.UserFormPage })),
);
const AuditLogsPage = lazy(() =>
    import('@/features/audit-logs/pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const PatientsPage = lazy(() =>
    import('@/features/patients/pages/PatientsPage').then((m) => ({ default: m.PatientsPage })),
);
const PatientFormPage = lazy(() =>
    import('@/features/patients/pages/PatientFormPage').then((m) => ({
        default: m.PatientFormPage,
    })),
);
const PatientRecordLayout = lazy(() =>
    import('@/features/patients/pages/PatientRecordLayout').then((m) => ({
        default: m.PatientRecordLayout,
    })),
);
const PatientTimelineTab = lazy(() =>
    import('@/features/patients/pages/PatientTimelineTab').then((m) => ({
        default: m.PatientTimelineTab,
    })),
);
const PatientRegistrationTab = lazy(() =>
    import('@/features/patients/pages/PatientRegistrationTab').then((m) => ({
        default: m.PatientRegistrationTab,
    })),
);
const PatientClinicalProfileTab = lazy(() =>
    import('@/features/patients/pages/PatientClinicalProfileTab').then((m) => ({
        default: m.PatientClinicalProfileTab,
    })),
);
const PatientClinicalEvolutionsTab = lazy(() =>
    import('@/features/patients/pages/PatientClinicalEvolutionsTab').then((m) => ({
        default: m.PatientClinicalEvolutionsTab,
    })),
);

function RouteErrorBoundary({ children }: { children: ReactNode }) {
    const location = useLocation();
    return (
        <ErrorBoundary resetKey={location.pathname} fallback={<ErrorPage code="500" />}>
            {children}
        </ErrorBoundary>
    );
}

function RootLayout() {
    return (
        <>
            <SessionCrossTabRedirector />
            <RouteTitleManager />
            <RouteErrorBoundary>
                <Suspense fallback={<FullScreenSpinner />}>
                    <Outlet />
                </Suspense>
            </RouteErrorBoundary>
            <SeasonalEffects />
            <ToastViewport />
        </>
    );
}

const appRouter = createBrowserRouter([
    {
        element: <RootLayout />,
        errorElement: <ErrorPage code="500" />,
        children: [
            { path: '/', element: <RootEntry /> },
            {
                element: <GuestRoute />,
                children: [
                    { path: '/login', element: <LoginPage /> },
                    { path: '/autenticacao-dois-fatores', element: <TwoFactorPage /> },
                ],
            },
            { path: '/recuperar-senha', element: <ForgotPasswordPage /> },
            { path: '/confirmar-email', element: <ConfirmEmailPage /> },
            { path: '/aceitar-termos', element: <AcceptConsentsPage /> },
            {
                path: '/app',
                element: (
                    <ProtectedRoute>
                        <DashboardLayout />
                    </ProtectedRoute>
                ),
                children: [
                    { index: true, element: <HomePage /> },
                    {
                        path: 'patients',
                        element: (
                            <PermissionRoute requiredPermissions={['patients:show']}>
                                <PatientsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'patients/novo',
                        element: (
                            <PermissionRoute requiredPermissions={['patients:create']}>
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'patients/:patientId/editar',
                        element: (
                            <PermissionRoute
                                requiredPermissions={['patients:show', 'patients:update']}
                            >
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'patients/:patientId/prontuario',
                        element: (
                            <PermissionRoute requiredPermissions={['patients:show']}>
                                <PatientRecordLayout />
                            </PermissionRoute>
                        ),
                        children: [
                            { index: true, element: <PatientTimelineTab /> },
                            { path: 'cadastro', element: <PatientRegistrationTab /> },
                            {
                                path: 'perfil-clinico',
                                element: (
                                    <PermissionRoute requiredPermissions={['medical-records:show']}>
                                        <PatientClinicalProfileTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'evolucoes',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[
                                            'clinical-evolutions:show',
                                            'clinical-evolutions:show-department',
                                            'clinical-evolutions:show-all',
                                            'clinical-evolutions:grants-manage',
                                        ]}
                                        mode="any"
                                    >
                                        <PatientClinicalEvolutionsTab />
                                    </PermissionRoute>
                                ),
                            },
                        ],
                    },
                    {
                        path: 'departamentos',
                        element: (
                            <PermissionRoute requiredPermissions={['departments:show']}>
                                <DepartmentsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'departamentos/novo',
                        element: (
                            <PermissionRoute requiredPermissions={['departments:create']}>
                                <DepartmentFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'departamentos/:departmentId/editar',
                        element: (
                            <PermissionRoute
                                requiredPermissions={['departments:show', 'departments:update']}
                            >
                                <DepartmentFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'permissoes',
                        element: (
                            <PermissionRoute requiredPermissions={['permissions:show']}>
                                <PermissionsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios',
                        element: (
                            <PermissionRoute requiredPermissions={['users:show']}>
                                <UsersPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios/novo',
                        element: (
                            <PermissionRoute requiredPermissions={['users:create']}>
                                <UserFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios/:userId/editar',
                        element: (
                            <PermissionRoute requiredPermissions={['users:show']}>
                                <PermissionRoute
                                    requiredPermissions={['users:update', 'user-access:show']}
                                    mode="any"
                                >
                                    <UserFormPage />
                                </PermissionRoute>
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'auditoria',
                        element: (
                            <PermissionRoute requiredPermissions={['audit-logs:show']}>
                                <AuditLogsPage />
                            </PermissionRoute>
                        ),
                    },
                    { path: 'perfil', element: <ProfilePage /> },
                ],
            },
            { path: '/erro/401', element: <ErrorPage code="401" /> },
            { path: '/erro/403', element: <ErrorPage code="403" /> },
            { path: '/erro/404', element: <ErrorPage code="404" /> },
            { path: '/erro/500', element: <ErrorPage code="500" /> },
            { path: '/erro/503', element: <ErrorPage code="503" /> },
            { path: '*', element: <ErrorPage code="404" /> },
        ],
    },
]);

export function AppRoutes() {
    return <RouterProvider router={appRouter} />;
}
