import { APP_ROUTES } from '@/app/router/routeMeta';
import { useAppointmentAccess } from '@/features/appointments/api/appointmentsApi';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientAccess } from '@/features/patients/api/patientAccessGrantsApi';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { CalendarDays, HeartPulse, LayoutDashboard, Menu, Wallet } from 'lucide-react';
import { NavLink, useLocation } from 'react-router';

interface MobileBottomNavProps {
    mobileSidebarOpen: boolean;
    onOpenMobileSidebar: () => void;
}

interface MobileNavItem {
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
}

export function MobileBottomNav({
    mobileSidebarOpen,
    onOpenMobileSidebar,
}: MobileBottomNavProps) {
    const location = useLocation();
    const { data: myPermissionsData, isLoading: loadingMyPermissions, canAny } = useMyPermissions();

    const hasExplicitAppointmentPerms = canAny([
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_SHOW_ALL,
        PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE,
    ]);
    const hasExplicitPatientPerms = canAny([
        PERMISSIONS.PATIENTS_SHOW,
        PERMISSIONS.PATIENTS_SHOW_ALL,
        PERMISSIONS.PATIENTS_GRANTS_MANAGE,
        PERMISSIONS.PATIENTS_CREATE,
    ]);
    const canViewFinancial = canAny([
        PERMISSIONS.FINANCIAL_SHOW,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
    ]);

    const { data: appointmentAccess } = useAppointmentAccess(
        Boolean(myPermissionsData) && !loadingMyPermissions && !hasExplicitAppointmentPerms,
    );
    const { data: patientAccess } = usePatientAccess(
        Boolean(myPermissionsData) && !loadingMyPermissions && !hasExplicitPatientPerms,
    );

    const canViewAgenda = hasExplicitAppointmentPerms || Boolean(appointmentAccess?.canAccess);
    const canViewPatients = hasExplicitPatientPerms || Boolean(patientAccess?.canAccess);

    const items: MobileNavItem[] = [
        { to: APP_ROUTES.home, label: 'Início', icon: LayoutDashboard, end: true },
        ...(canViewAgenda
            ? [{ to: APP_ROUTES.appointments, label: 'Agenda', icon: CalendarDays, end: false }]
            : []),
        ...(canViewPatients
            ? [{ to: APP_ROUTES.patients, label: 'Pacientes', icon: HeartPulse, end: false }]
            : []),
        ...(canViewFinancial
            ? [{ to: APP_ROUTES.financial, label: 'Financeiro', icon: Wallet, end: false }]
            : []),
    ];

    return (
        <nav
            aria-label="Atalhos principais no celular"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
        >
            <div
                className="grid"
                style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}
            >
                {items.map((item) => {
                    const Icon = item.icon;
                    const isHomeAlias =
                        item.to === APP_ROUTES.home &&
                        (location.pathname === APP_ROUTES.dashboardAdmin ||
                            location.pathname === APP_ROUTES.dashboardProfessional);

                    return (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            className={({ isActive }) => {
                                const active = isActive || isHomeAlias;
                                return cn(
                                    'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors',
                                    active
                                        ? 'text-brand-700 font-semibold dark:text-brand-300'
                                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                );
                            }}
                        >
                            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{item.label}</span>
                        </NavLink>
                    );
                })}
                <button
                    type="button"
                    onClick={onOpenMobileSidebar}
                    aria-expanded={mobileSidebarOpen}
                    aria-controls="mobile-navigation-drawer"
                    aria-label="Mais opções — abrir menu completo"
                    className={cn(
                        'flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors',
                        mobileSidebarOpen
                            ? 'text-brand-700 font-semibold dark:text-brand-300'
                            : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                    )}
                >
                    <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Mais</span>
                </button>
            </div>
        </nav>
    );
}
