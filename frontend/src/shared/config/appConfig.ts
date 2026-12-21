const DEFAULT_APP_NAME = 'Vértice';
const DEFAULT_ROUTE_ROOT = '/app';
const DEFAULT_CLINIC_ADDRESS = 'Endereço da clínica não configurado';

function readEnvValue(value: string | undefined, fallback: string): string {
    const trimmed = value?.trim();
    return trimmed ? trimmed : fallback;
}

export function normalizeRouteRoot(value: string | undefined): string {
    const trimmed = value?.trim();
    if (!trimmed) return DEFAULT_ROUTE_ROOT;
    const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    const withoutTrailingSlashes = withLeadingSlash.replace(/\/+$/, '');
    return withoutTrailingSlashes || DEFAULT_ROUTE_ROOT;
}

export const APP_NAME = readEnvValue(import.meta.env.APP_NAME, DEFAULT_APP_NAME);
export const APP_NAME_INITIAL = APP_NAME.charAt(0).toUpperCase() || 'V';
export const APP_ROUTE_ROOT = normalizeRouteRoot(import.meta.env.APP_ROUTE_ROOT);
export const CLINIC_NAME = readEnvValue(import.meta.env.CLINIC_NAME, APP_NAME);
export const CLINIC_ADDRESS = readEnvValue(import.meta.env.CLINIC_ADDRESS, DEFAULT_CLINIC_ADDRESS);
