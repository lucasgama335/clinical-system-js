import { SessionCrossTabRedirector } from '@/app/providers/SessionSynchronizer';
import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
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
const DashboardLayout = lazy(() =>
    import('@/app/layout/DashboardLayout').then((m) => ({ default: m.DashboardLayout })),
);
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
const AppointmentConfirmationPage = lazy(() =>
    import('@/features/appointments/pages/AppointmentConfirmationPage').then((m) => ({
        default: m.AppointmentConfirmationPage,
    })),
);
const DashboardEntryPage = lazy(() =>
    import('@/features/dashboard/pages/DashboardEntryPage').then((m) => ({
        default: m.DashboardEntryPage,
    })),
);
const ProfessionalDashboardPage = lazy(() =>
    import('@/features/dashboard/pages/ProfessionalDashboardPage').then((m) => ({
        default: m.ProfessionalDashboardPage,
    })),
);
const AdminDashboardPage = lazy(() =>
    import('@/features/dashboard/pages/AdminDashboardPage').then((m) => ({
        default: m.AdminDashboardPage,
    })),
);
const SchedulePage = lazy(() =>
    import('@/features/appointments/pages/SchedulePage').then((m) => ({
        default: m.SchedulePage,
    })),
);
const DentalFollowUpPage = lazy(() =>
    import('@/features/dental-followups/pages/DentalFollowUpPage').then((m) => ({
        default: m.DentalFollowUpPage,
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
const NoticesPage = lazy(() =>
    import('@/features/notices/pages/NoticesPage').then((m) => ({
        default: m.NoticesPage,
    })),
);
const NoticeFormPage = lazy(() =>
    import('@/features/notices/pages/NoticeFormPage').then((m) => ({
        default: m.NoticeFormPage,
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
const MetricsPage = lazy(() =>
    import('@/features/metrics/pages/MetricsPage').then((m) => ({ default: m.MetricsPage })),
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
const PatientBudgetsTab = lazy(() =>
    import('@/features/patients/pages/PatientBudgetsTab').then((m) => ({
        default: m.PatientBudgetsTab,
    })),
);
const PatientBudgetDetailPage = lazy(() =>
    import('@/features/patients/pages/PatientBudgetDetailPage').then((m) => ({
        default: m.PatientBudgetDetailPage,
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
const PatientTomographiesTab = lazy(() =>
    import('@/features/patients/pages/PatientTomographiesTab').then((m) => ({
        default: m.PatientTomographiesTab,
    })),
);
const PatientTomographyViewerPage = lazy(() =>
    import('@/features/patients/pages/PatientTomographyViewerPage').then((m) => ({
        default: m.PatientTomographyViewerPage,
    })),
);
const PatientFilesTab = lazy(() =>
    import('@/features/patients/pages/PatientFilesTab').then((m) => ({
        default: m.PatientFilesTab,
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
const FinancialExpensesPage = lazy(() =>
    import('@/features/financial/expenses/pages/FinancialExpensesPage').then((m) => ({
        default: m.FinancialExpensesPage,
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
const QueuePanelPage = lazy(() =>
    import('@/features/queue-panel/pages/QueuePanelPage').then((m) => ({
        default: m.QueuePanelPage,
    })),
);
const TvPanelPage = lazy(() =>
    import('@/features/queue-panel/pages/TvPanelPage').then((m) => ({
        default: m.TvPanelPage,
    })),
);
const WhatsAppConnectionPage = lazy(() =>
    import('@/features/whatsapp/pages/WhatsAppConnectionPage').then((m) => ({
        default: m.WhatsAppConnectionPage,
    })),
);
const WhatsAppAutomationsPage = lazy(() =>
    import('@/features/whatsapp/pages/WhatsAppAutomationsPage').then((m) => ({
        default: m.WhatsAppAutomationsPage,
    })),
);
const WhatsAppTemplatesPage = lazy(() =>
    import('@/features/whatsapp/pages/WhatsAppTemplatesPage').then((m) => ({
        default: m.WhatsAppTemplatesPage,
    })),
);
const WhatsAppCampaignsPage = lazy(() =>
    import('@/features/whatsapp/pages/WhatsAppCampaignsPage').then((m) => ({
        default: m.WhatsAppCampaignsPage,
    })),
);
const WhatsAppMessagesPage = lazy(() =>
    import('@/features/whatsapp/pages/WhatsAppMessagesPage').then((m) => ({
        default: m.WhatsAppMessagesPage,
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
            { path: APP_ROUTES.confirmAppointment, element: <AppointmentConfirmationPage /> },
            {
                path: APP_ROUTES.home,
                element: (
                    <ProtectedRoute>
                        <DashboardLayout />
                    </ProtectedRoute>
                ),
                children: [
                    { index: true, element: <DashboardEntryPage /> },
                    {
                        path: APP_ROUTES.dashboardProfessional,
                        element: <ProfessionalDashboardPage />,
                    },
                    {
                        path: APP_ROUTES.dashboardAdmin,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[PERMISSIONS.DASHBOARD_ADMIN]}
                                redirectTo={APP_ROUTES.home}
                            >
                                <AdminDashboardPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.appointments,
                        element: <SchedulePage />,
                    },
                    {
                        path: APP_ROUTES.dentalFollowUp,
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.DENTAL_FOLLOWUPS_SHOW,
                                    PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE,
                                ]}
                            >
                                <DentalFollowUpPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.queuePanel,
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.QUEUE_SHOW,
                                    PERMISSIONS.QUEUE_MANAGE,
                                    PERMISSIONS.TV_DISPLAYS_MANAGE,
                                ]}
                            >
                                <QueuePanelPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.whatsapp,
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.WHATSAPP_SESSION_MANAGE,
                                    PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE,
                                    PERMISSIONS.WHATSAPP_RULES_MANAGE,
                                    PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE,
                                    PERMISSIONS.WHATSAPP_MESSAGES_SHOW,
                                    PERMISSIONS.WHATSAPP_MESSAGES_SEND,
                                ]}
                            >
                                <WhatsAppConnectionPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.whatsappAutomations,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[PERMISSIONS.WHATSAPP_RULES_MANAGE]}
                            >
                                <WhatsAppAutomationsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.whatsappTemplates,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE]}
                            >
                                <WhatsAppTemplatesPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.whatsappCampaigns,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE]}
                            >
                                <WhatsAppCampaignsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.whatsappMessages,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[PERMISSIONS.WHATSAPP_MESSAGES_SHOW]}
                            >
                                <WhatsAppMessagesPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.metrics,
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.METRICS_SHOW,
                                    PERMISSIONS.METRICS_PATIENTS_INACTIVE,
                                ]}
                            >
                                <MetricsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.financial,
                        element: (
                            <PermissionRoute
                                mode="any"
                                requiredPermissions={[
                                    PERMISSIONS.FINANCIAL_SHOW,
                                    PERMISSIONS.FINANCIAL_SHOW_ALL,
                                    PERMISSIONS.FINANCIAL_CREATE,
                                    PERMISSIONS.FINANCIAL_EXPENSES_SHOW,
                                    PERMISSIONS.FINANCIAL_EXPENSES_MANAGE,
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
                            {
                                path: APP_ROUTES.financialExpenses,
                                element: (
                                    <PermissionRoute
                                        mode="any"
                                        requiredPermissions={[
                                            PERMISSIONS.FINANCIAL_EXPENSES_SHOW,
                                            PERMISSIONS.FINANCIAL_EXPENSES_MANAGE,
                                        ]}
                                    >
                                        <FinancialExpensesPage />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.financialPayouts,
                                element: <FinancialPayoutsPage />,
                            },
                            {
                                path: APP_ROUTES.financialSettings,
                                element: <FinancialSettingsPage />,
                            },
                        ],
                    },
                    {
                        path: APP_ROUTES.patients,
                        element: <PatientsPage />,
                    },
                    {
                        path: APP_ROUTES.patientsNew,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_CREATE]}>
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.patientEdit,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PATIENTS_UPDATE]}>
                                <PatientFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.patientRecord,
                        element: <PatientRecordLayout />,
                        children: [
                            { index: true, element: <PatientTimelineTab /> },
                            {
                                path: APP_ROUTES.patientRecordRegistration,
                                element: <PatientRegistrationTab />,
                            },
                            {
                                path: APP_ROUTES.patientRecordClinicalProfile,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientClinicalProfileTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordEvolutions,
                                element: <PatientClinicalEvolutionsTab />,
                            },
                            {
                                path: APP_ROUTES.patientRecordTomographies,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.TOMOGRAPHIES_SHOW]}
                                    >
                                        <PatientTomographiesTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordTomography,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.TOMOGRAPHIES_SHOW]}
                                    >
                                        <PatientTomographyViewerPage />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordFiles,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.PATIENT_FILES_SHOW]}
                                    >
                                        <PatientFilesTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordBudgets,
                                element: (
                                    <PermissionRoute
                                        mode="any"
                                        requiredPermissions={[
                                            PERMISSIONS.BUDGETS_SHOW,
                                            PERMISSIONS.BUDGETS_MANAGE,
                                            PERMISSIONS.BUDGETS_MANAGE_ALL,
                                        ]}
                                    >
                                        <PatientBudgetsTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordBudgetDetail,
                                element: (
                                    <PermissionRoute
                                        mode="any"
                                        requiredPermissions={[
                                            PERMISSIONS.BUDGETS_SHOW,
                                            PERMISSIONS.BUDGETS_MANAGE,
                                            PERMISSIONS.BUDGETS_MANAGE_ALL,
                                        ]}
                                    >
                                        <PatientBudgetDetailPage />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordDocumentsBase,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientDocumentsTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordDocuments,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientDocumentsTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordToolsBase,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientOdontogramTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordOdontogram,
                                element: (
                                    <PermissionRoute
                                        requiredPermissions={[PERMISSIONS.MEDICAL_RECORDS_SHOW]}
                                    >
                                        <PatientOdontogramTab />
                                    </PermissionRoute>
                                ),
                            },
                            {
                                path: APP_ROUTES.patientRecordAnthropometry,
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
                        path: APP_ROUTES.departments,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.DEPARTMENTS_SHOW]}>
                                <DepartmentsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.departmentsNew,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.DEPARTMENTS_CREATE]}>
                                <DepartmentFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.departmentEdit,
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
                        path: APP_ROUTES.notices,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.NOTICES_SHOW]}>
                                <NoticesPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.noticesNew,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[
                                    PERMISSIONS.NOTICES_SHOW,
                                    PERMISSIONS.NOTICES_MANAGE,
                                ]}
                            >
                                <NoticeFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.noticeEdit,
                        element: (
                            <PermissionRoute
                                requiredPermissions={[
                                    PERMISSIONS.NOTICES_SHOW,
                                    PERMISSIONS.NOTICES_MANAGE,
                                ]}
                            >
                                <NoticeFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.permissions,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.PERMISSIONS_SHOW]}>
                                <PermissionsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.users,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.USERS_SHOW]}>
                                <UsersPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.usersNew,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.USERS_CREATE]}>
                                <UserFormPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.userEdit,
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
                        path: APP_ROUTES.auditLogs,
                        element: (
                            <PermissionRoute requiredPermissions={[PERMISSIONS.AUDIT_LOGS_SHOW]}>
                                <AuditLogsPage />
                            </PermissionRoute>
                        ),
                    },
                    {
                        path: APP_ROUTES.profile,
                        element: <ProfilePage />,
                    },
                ],
            },
            { path: buildRoute('errorPage', { code: '401' }), element: <ErrorPage code="401" /> },
            { path: buildRoute('errorPage', { code: '403' }), element: <ErrorPage code="403" /> },
            { path: buildRoute('errorPage', { code: '404' }), element: <ErrorPage code="404" /> },
            { path: buildRoute('errorPage', { code: '500' }), element: <ErrorPage code="500" /> },
            { path: buildRoute('errorPage', { code: '503' }), element: <ErrorPage code="503" /> },
            { path: '*', element: <ErrorPage code="404" /> },
        ],
    },
    {
        path: APP_ROUTES.tvPanel,
        errorElement: <ErrorPage code="500" />,
        element: (
            <RouteErrorBoundary>
                <Suspense fallback={<FullScreenSpinner />}>
                    <TvPanelPage />
                </Suspense>
            </RouteErrorBoundary>
        ),
    },
]);
export function AppRoutes() {
    return <RouterProvider router={appRouter} />;
}
