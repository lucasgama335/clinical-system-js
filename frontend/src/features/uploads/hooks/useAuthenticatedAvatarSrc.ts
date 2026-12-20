import { useAuthStore } from '@/shared/stores/authStore';
import { useEffect, useState } from 'react';
import { resolveAvatarObjectUrl } from '../api/uploadsApi';
import { getCachedAvatarObjectUrl, isProtectedUploadUrl } from '../utils/avatarObjectUrlCache';

export function useAuthenticatedAvatarSrc(src: string | null | undefined): string | null {
    const authStatus = useAuthStore((s) => s.status);
    const trimmedSrc = src?.trim() || '';
    const isProtected = isProtectedUploadUrl(trimmedSrc);
    const [, setFetchVersion] = useState(0);

    const syncCachedUrl =
        isProtected && authStatus === 'authenticated' ? getCachedAvatarObjectUrl(trimmedSrc) : null;

    useEffect(() => {
        if (!trimmedSrc || !isProtected || authStatus !== 'authenticated') {
            return;
        }
        if (getCachedAvatarObjectUrl(trimmedSrc)) {
            return;
        }

        let active = true;
        void resolveAvatarObjectUrl(trimmedSrc).then((objectUrl) => {
            if (active && objectUrl) {
                setFetchVersion((v) => v + 1);
            }
        });

        return () => {
            active = false;
        };
    }, [trimmedSrc, isProtected, authStatus]);

    if (!trimmedSrc || !isProtected) return trimmedSrc || null;
    if (authStatus !== 'authenticated') return null;
    return syncCachedUrl;
}
