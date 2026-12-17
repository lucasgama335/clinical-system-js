import { DashboardLayout } from '@/app/layout/DashboardLayout';
import { SessionCrossTabRedirector } from '@/app/providers/SessionSynchronizer';
import { APP_ROUTES } from '@/app/router/routeMeta';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { SeasonalEffects } from '@/features/seasonal/components/SeasonalEffects';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { ToastViewport } from '@/shared/components/feedback/ToastViewport';
import { PERMISSIONS } from '@/shared/constants/permissions';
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
const SchedulePage = lazy(() =>
    import('@/features/appointments/pages/SchedulePage').then((m) => ({
        default: m.SchedulePage,
    })),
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
const PatientDocumentsTab = lazy(() =>
    import('@/features/patients/pages/PatientDocumentsTab').then((m) => ({
        default: m.PatientDocumentsTab,
    })),
);
const PatientOdontogramTab = lazy(() =>
    import('@/features/patients/pages/PatientOdontogramTab').then((m) => ({
        default: m.PatientOdontogramTab,
    })),
);
const PatientAnthropometryTab = lazy(() =>
    import('@/features/patients/pages/PatientAnthropometryTab').then((m) => ({
        default: m.PatientAnthropometryTab,
    })),
);
const FinancialLayout = lazy(() =>
    import('@/features/financial/pages/FinancialLayout').then((m) => ({
        default: m.FinancialLayout,
    })),
);
const FinancialCashierPage = lazy(() =>
    import('@/features/financial/pages/FinancialCashierPage').then((m) => ({
        default: m.FinancialCashierPage,
    })),
);
const FinancialPayoutsPage = lazy(() =>
    import('@/features/financial/pages/FinancialPayoutsPage').then((m) => ({
        default: m.FinancialPayoutsPage,
    })),
);
const FinancialSettingsPage = lazy(() =>
    import('@/features/financial/pages/FinancialSettingsPage').then((m) => ({
        default: m.FinancialSettingsPage,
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
                    { path: APP_ROUTES.login, element: <LoginPage /> },
                    { path: APP_ROUTES.twoFactor, element: <TwoFactorPage /> },
                ],
            },
            { path: APP_ROUTES.forgotPassword, element: <ForgotPasswordPage /> },
            { path: APP_ROUTES.confirmEmail, element: <ConfirmEmailPage /> },
            { path: APP_ROUTES.acceptConsents, element: <AcceptConsentsPage /> },
            {
                path: APP_ROUTES.home,
                element: (
                    <ProtectedRoute>
                        <DashboardLayout />
                    </ProtectedRoute>
                ),
                children: [
                    { index: true, element: <HomePage /> },
                    {
                        path: 'agendamentos',
                        element: <SchedulePage />,
                    },
                    {
                        path: 'financeiro',
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.FINANCIAL_SHOW,
                                    PERMISSIONS.FINANCIAL_SHOW_ALL,
                                    PERMISSIONS.FINANCIAL_CREATE,
                                    PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
                                    PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
                                    PERMISSIONS.SERVICES_SHOW,
                                    PERMISSIONS.SERVICES_MANAGE,
                                ]}
                            >
                                <FinancialLayout />
                            </PermissionRoute>
                        ),
                        children: [
                            {
                                index: true,
                                element: <FinancialCashierPage />,
                            },
                            { path: 'repasses', element: <FinancialPayoutsPage /> },
                            { path: 'configuracoes', element: <FinancialSettingsPage /> },
                        ],
                    },
                    {
                        path: 'patients',
                        element: <PatientsPage />,
                    },
                    {
                        path: 'patients/novo',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_CREATE]}>
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'patients/:patientId/editar',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_UPDATE]}>
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'patients/:patientId/prontuario',
                        element: <PatientRecordLayout />,
                        children: [
                            { index: true, element: <PatientTimelineTab /> },
                            { path: 'cadastro', element: <PatientRegistrationTab /> },
                            {
                                path: 'perfil-clinico',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientClinicalProfileTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'evolucoes',
                                element: <PatientClinicalEvolutionsTab />,
                            },
                            {
                                path: 'documentos',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientDocumentsTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'documentos/:documentSlug',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientDocumentsTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'ferramentas',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientOdontogramTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'ferramentas/odontograma',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientOdontogramTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: 'ferramentas/antropometria',
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientAnthropometryTab />
                                    </PermissionRoute>
                                ),
                            },
                        ],
                    },
                    {
                        path: 'departamentos',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.DEPARTMENTS_SHOW]}>
                                <DepartmentsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'departamentos/novo',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.DEPARTMENTS_CREATE]}>
                                <DepartmentFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'departamentos/:departmentId/editar',
                        element: (
                            <PermissionRoute
                                requiredPermissions={[
                                    PERMISSIONS.DEPARTMENTS_SHOW,
                                    PERMISSIONS.DEPARTMENTS_UPDATE,
                                ]}
                            >
                                <DepartmentFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'permissoes',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PERMISSIONS_SHOW]}>
                                <PermissionsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.USERS_SHOW]}>
                                <UsersPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios/novo',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.USERS_CREATE]}>
                                <UserFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: 'usuarios/:userId/editar',
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.USERS_SHOW]}>
                                <PermissionRoute
                                    requiredPermissions={[
                                        PERMISSIONS.USERS_UPDATE,
                                        PERMISSIONS.USER_ACCESS_SHOW,
                                    ]}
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
                            <PermissionRoute requiredPermissions={[PERMISSIONS.AUDIT_LOGS_SHOW]}>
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
