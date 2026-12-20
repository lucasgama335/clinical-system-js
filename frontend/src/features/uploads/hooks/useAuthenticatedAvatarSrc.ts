import { useAuthStore } from '@/shared/stores/authStore';
import { useEffect, useState } from 'react';
import { resolveAvatarObjectUrl } from '../api/uploadsApi';
import { getCachedAvatarObjectUrl, isProtectedUploadUrl } from '../utils/avatarObjectUrlCache';

export function useAuthenticatedAvatarSrc(src: string | null | undefined): string | null {
    const authStatus = useAuthStore((s) => s.status);
    const trimmedSrc = src?.trim() || '';
    const isProtected = isProtectedUploadUrl(trimmedSrc);
    const [resolved, setResolved] = useState<{
        sourceUrl: string;
        objectUrl: string | null;
    } | null>(null);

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
            if (active) {
                setResolved({ sourceUrl: trimmedSrc, objectUrl });
            }
        });

        return () => {
            active = false;
        };
    }, [trimmedSrc, isProtected, authStatus]);

    if (!trimmedSrc) return null;
    if (!isProtected) return trimmedSrc;
    if (authStatus !== 'authenticated') return null;
    if (syncCachedUrl) return syncCachedUrl;
    if (resolved?.sourceUrl === trimmedSrc) return resolved.objectUrl;
    return null;
}
