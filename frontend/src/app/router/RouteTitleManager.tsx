import { getBreadcrumbs } from '@/app/layout/dashboardNav';
import { useDocumentTitle } from '@/shared/hooks/useDocumentTitle';
import { useLocation } from 'react-router';

const PUBLIC_ROUTE_TITLES: readonly {
    match: (pathname: string) => boolean;
    title: string;
}[] = [
    { match: (p) => p === '/login', title: 'Entrar' },
    { match: (p) => p === '/esqueci-senha' || p === '/forgot-password', title: 'Recuperar senha' },
    { match: (p) => p === '/redefinir-senha' || p === '/reset-password', title: 'Redefinir senha' },
    { match: (p) => p === '/confirmar-email' || p === '/verify-email', title: 'Confirmar e-mail' },
    { match: (p) => p === '/consentimentos', title: 'Termos e consentimentos' },
];

function resolvePageTitle(pathname: string): string {
    const publicMatch = PUBLIC_ROUTE_TITLES.find((rule) => rule.match(pathname));
    if (publicMatch) {
        return publicMatch.title;
    }

    if (pathname === '/app' || pathname.startsWith('/app/')) {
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
