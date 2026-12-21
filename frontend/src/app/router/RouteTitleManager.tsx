import { getBreadcrumbs } from '@/app/layout/dashboardNav';
import { APP_ROUTES, PUBLIC_ROUTE_TITLES } from '@/app/router/routeMeta';
import { useDocumentTitle } from '@/shared/hooks/useDocumentTitle';
import { useLocation } from 'react-router';

function resolvePageTitle(pathname: string): string {
    const publicMatch = PUBLIC_ROUTE_TITLES.find((rule) => rule.match(pathname));
    if (publicMatch) {
        return publicMatch.title;
    }

    if (pathname === APP_ROUTES.home || pathname.startsWith(`${APP_ROUTES.home}/`)) {
        const segments = getBreadcrumbs(pathname).map((item) => item.label);
        // Coloca o segmento mais específico primeiro para facilitar leitura em abas estreitas
        // Ex.: ["Pacientes", "Prontuário", "Perfil clínico"] -> "Perfil clínico · Prontuário"
        if (segments.length >= 2) {
            return `${segments[segments.length - 1]} · ${segments[segments.length - 2]}`;
        }
        return segments[0] ?? 'Página Inicial';
    }

    return '';
}

export function RouteTitleManager() {
    const { pathname } = useLocation();
    useDocumentTitle(resolvePageTitle(pathname));
    return null;
}
