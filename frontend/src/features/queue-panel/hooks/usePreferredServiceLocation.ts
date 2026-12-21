import { useCallback, useReducer } from 'react';

function getStorageKey(userId: string): string {
    return `vertice:queue-panel:preferred-location:${userId}`;
}

function readPreferredLocation(userId: string | null | undefined): string | null {
    if (!userId || typeof window === 'undefined') return null;
    try {
        return window.localStorage.getItem(getStorageKey(userId));
    } catch {
        return null;
    }
}

export function usePreferredServiceLocation(userId: string | null | undefined) {
    const [, forceRender] = useReducer((value: number) => value + 1, 0);
    const locationId = readPreferredLocation(userId);

    const setLocationId = useCallback(
        (nextLocationId: string | null) => {
            if (!userId || typeof window === 'undefined') return;
            try {
                if (nextLocationId) {
                    window.localStorage.setItem(getStorageKey(userId), nextLocationId);
                } else {
                    window.localStorage.removeItem(getStorageKey(userId));
                }
            } catch {
                // preferência apenas local; falha de storage é silenciosa
            }
            forceRender();
        },
        [userId],
    );

    return [locationId, setLocationId] as const;
}
