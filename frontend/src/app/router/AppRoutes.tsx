import { DashboardLayout } from '@/app/layout/DashboardLayout';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router';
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

function RouteErrorBoundary({ children }: { children: ReactNode }) {
    const location = useLocation();

    return (
        <ErrorBoundary resetKey={location.pathname} fallback={<ErrorPage code="500" />}>
            {children}
        </ErrorBoundary>
    );
}

export function AppRoutes() {
    return (
        <RouteErrorBoundary>
            <Suspense fallback={<FullScreenSpinner />}>
                <RouteTitleManager />
                <Routes>
                    <Route path="/" element={<RootEntry />} />

                    {/* Rotas exclusivas para visitantes (não autenticados) */}
                    <Route element={<GuestRoute />}>
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/autenticacao-dois-fatores" element={<TwoFactorPage />} />
                    </Route>

                    {/* Links de e-mail (?token=...) e fluxos intermediários de conformidade */}
                    <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
                    <Route path="/confirmar-email" element={<ConfirmEmailPage />} />
                    <Route path="/aceitar-termos" element={<AcceptConsentsPage />} />

                    {/* Área autenticada */}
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
                        <Route
                            path="patients"
                            element={
                                <PermissionRoute requiredPermissions={['patients:show']}>
                                    <PatientsPage />
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="patients/novo"
                            element={
                                <PermissionRoute requiredPermissions={['patients:create']}>
                                    <PatientFormPage />
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="patients/:patientId/editar"
                            element={
                                <PermissionRoute
                                    requiredPermissions={['patients:show', 'patients:update']}
                                >
                                    <PatientFormPage />
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="patients/:patientId/prontuario"
                            element={
                                <PermissionRoute requiredPermissions={['patients:show']}>
                                    <PatientRecordLayout />
                                </PermissionRoute>
                            }
                        >
                            <Route index element={<PatientTimelineTab />} />
                            <Route path="cadastro" element={<PatientRegistrationTab />} />
                            <Route
                                path="perfil-clinico"
                                element={
                                    <PermissionRoute requiredPermissions={['medical-records:show']}>
                                        <PatientClinicalProfileTab />
                                    </PermissionRoute>
                                }
                            />
                        </Route>

                        {/* Departamentos */}
                        <Route
                            path="departamentos"
                            element={
                                <PermissionRoute requiredPermissions={['departments:show']}>
                                    <DepartmentsPage />
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="departamentos/novo"
                            element={
                                <PermissionRoute requiredPermissions={['departments:create']}>
                                    <DepartmentFormPage />
                                </PermissionRoute>
                            }
                        />
                        <Route
                            path="departamentos/:departmentId/editar"
                            element={
                                <PermissionRoute
                                    requiredPermissions={['departments:show', 'departments:update']}
                                >
                                    <DepartmentFormPage />
                                </PermissionRoute>
                            }
                        />

                        {/* Permissões */}
                        <Route
                            path="permissoes"
                            element={
                                <PermissionRoute requiredPermissions={['permissions:show']}>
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
                                        requiredPermissions={['users:update', 'user-access:show']}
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
                                <PermissionRoute requiredPermissions={['audit-logs:show']}>
                                    <AuditLogsPage />
                                </PermissionRoute>
                            }
                        />

                        {/* Perfil */}
                        <Route path="perfil" element={<ProfilePage />} />
                    </Route>

                    {/* Páginas de erro */}
                    <Route path="/erro/401" element={<ErrorPage code="401" />} />
                    <Route path="/erro/403" element={<ErrorPage code="403" />} />
                    <Route path="/erro/404" element={<ErrorPage code="404" />} />
                    <Route path="/erro/500" element={<ErrorPage code="500" />} />
                    <Route path="/erro/503" element={<ErrorPage code="503" />} />
                    <Route path="*" element={<ErrorPage code="404" />} />
                </Routes>
            </Suspense>
        </RouteErrorBoundary>
    );
}
