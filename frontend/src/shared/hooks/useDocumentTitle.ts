import { APP_NAME } from '@/shared/config/appConfig';
import { useEffect } from 'react';

export const APP_TITLE = APP_NAME;

export function formatDocumentTitle(pageTitle?: string | null): string {
    const trimmed = pageTitle?.trim();
    return trimmed ? `${trimmed} | ${APP_TITLE}` : APP_TITLE;
}

export function useDocumentTitle(pageTitle?: string | null) {
    useEffect(() => {
        document.title = formatDocumentTitle(pageTitle);
    }, [pageTitle]);
}
