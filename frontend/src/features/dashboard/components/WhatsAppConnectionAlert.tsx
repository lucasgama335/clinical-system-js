import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useWhatsAppConnectionStatus } from '@/features/whatsapp/api/whatsappApi';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';

export function WhatsAppConnectionAlert() {
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const canViewDashboard = !loadingPermissions && can(PERMISSIONS.DASHBOARD_ADMIN);
    const canManageSession = !loadingPermissions && can(PERMISSIONS.WHATSAPP_SESSION_MANAGE);
    const statusQuery = useWhatsAppConnectionStatus(canViewDashboard);

    if (
        loadingPermissions ||
        !canViewDashboard ||
        statusQuery.isLoading ||
        statusQuery.isError ||
        !statusQuery.data ||
        statusQuery.data.connected
    ) {
        return null;
    }

    return (
        <section
            role="alert"
            aria-live="polite"
            className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-amber-800 dark:bg-amber-950/40"
        >
            <div className="flex min-w-0 items-start gap-3">
                <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-500/30"
                    aria-hidden="true"
                >
                    <AlertTriangle className="h-5 w-5" />
                </span>
                <div className="min-w-0 space-y-1">
                    <h2 className="font-display text-base font-semibold text-amber-950 dark:text-amber-100">
                        Nenhum número de WhatsApp conectado
                    </h2>
                    <p className="text-sm leading-relaxed text-amber-900/90 dark:text-amber-100/80">
                        As mensagens automáticas, confirmações e lembretes aos pacientes não serão
                        enviados enquanto o número exclusivo da clínica não estiver conectado.
                    </p>
                </div>
            </div>
            {canManageSession && (
                <Link
                    to={APP_ROUTES.whatsapp}
                    className={buttonVariants({
                        variant: 'primary',
                        size: 'sm',
                        className: 'self-start sm:self-auto shrink-0',
                    })}
                >
                    Conectar WhatsApp
                </Link>
            )}
        </section>
    );
}
