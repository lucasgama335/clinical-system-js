export function resolveApiClientPath(apiUrl: string, baseUrl?: string): string {
    if (!baseUrl) {
        return apiUrl;
    }

    const normalizedBase = baseUrl.replace(/\/+$/, '');
    if (normalizedBase.endsWith('/api') && apiUrl.startsWith('/api/')) {
        return apiUrl.slice('/api'.length);
    }

    return apiUrl;
}
