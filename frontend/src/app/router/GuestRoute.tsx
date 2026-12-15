import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import { Navigate, Outlet, useLocation, type Location } from 'react-router';

export function GuestRoute() {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();

    if (status === 'loading') return <FullScreenSpinner />;

    if (status === 'authenticated') {
        const fromPathname = (location.state as { from?: Location } | null)?.from?.pathname;
        // Garante redirecionamento seguro apenas para rotas internas da área autenticada
        const redirectTo =
            fromPathname && fromPathname.startsWith('/app') ? fromPathname : '/app';
        return <Navigate to={redirectTo} replace />;
    }

    return <Outlet />;
}