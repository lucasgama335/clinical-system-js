export interface AvatarFetchErrorMeta {
    status?: number;
    retryAfterMs?: number;
}

const MAX_CACHED_AVATARS = 150;
const NEGATIVE_TTL_PERMANENT_MS = 60_000;
const NEGATIVE_TTL_TRANSIENT_MS = 10_000;
const DEFAULT_REVOKE_DELAY_MS = 10_000;

const objectUrlCache = new Map<string, string>();
const failureCache = new Map<string, number>();
const inflightRequests = new Map<string, Promise<string | null>>();
const pendingRevokeTimers = new Map<string, ReturnType<typeof setTimeout>>();

let cacheEpoch = 0;

function cancelPendingRevoke(objectUrl: string): void {
    const timer = pendingRevokeTimers.get(objectUrl);
    if (timer !== undefined) {
        clearTimeout(timer);
        pendingRevokeTimers.delete(objectUrl);
    }
}

function scheduleRevokeObjectUrl(objectUrl: string, delayMs = DEFAULT_REVOKE_DELAY_MS): void {
    cancelPendingRevoke(objectUrl);
    if (delayMs <= 0) {
        URL.revokeObjectURL(objectUrl);
        return;
    }
    const timer = setTimeout(() => {
        pendingRevokeTimers.delete(objectUrl);
        URL.revokeObjectURL(objectUrl);
    }, delayMs);
    pendingRevokeTimers.set(objectUrl, timer);
}

export function isProtectedUploadUrl(src: string | null | undefined): boolean {
    if (!src) return false;
    const trimmed = src.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return false;
    if (trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/uploads/')) {
        return true;
    }
    return false;
}

export function getCachedAvatarObjectUrl(src: string): string | null {
    const existing = objectUrlCache.get(src);
    if (!existing) return null;
    objectUrlCache.delete(src);
    objectUrlCache.set(src, existing);
    return existing;
}

function isInNegativeCache(src: string): boolean {
    const expiresAt = failureCache.get(src);
    if (expiresAt === undefined) return false;
    if (Date.now() >= expiresAt) {
        failureCache.delete(src);
        return false;
    }
    return true;
}

function storeObjectUrl(src: string, objectUrl: string): void {
    const previous = objectUrlCache.get(src);
    if (previous && previous !== objectUrl) {
        scheduleRevokeObjectUrl(previous);
    }
    objectUrlCache.delete(src);
    objectUrlCache.set(src, objectUrl);

    while (objectUrlCache.size > MAX_CACHED_AVATARS) {
        const oldestKey = objectUrlCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldestUrl = objectUrlCache.get(oldestKey);
        objectUrlCache.delete(oldestKey);
        if (oldestUrl) {
            scheduleRevokeObjectUrl(oldestUrl);
        }
    }
}

export function getOrFetchAvatarObjectUrl(
    src: string,
    fetcher: (url: string) => Promise<Blob>,
    classifyError?: (error: unknown) => AvatarFetchErrorMeta,
): Promise<string | null> {
    const cached = getCachedAvatarObjectUrl(src);
    if (cached) {
        return Promise.resolve(cached);
    }

    if (isInNegativeCache(src)) {
        return Promise.resolve(null);
    }

    const existingPromise = inflightRequests.get(src);
    if (existingPromise) {
        return existingPromise;
    }

    const requestEpoch = cacheEpoch;

    const promise = fetcher(src)
        .then((blob) => {
            if (requestEpoch !== cacheEpoch) {
                return null;
            }
            if (!(blob instanceof Blob) || blob.size <= 0) {
                failureCache.set(src, Date.now() + NEGATIVE_TTL_TRANSIENT_MS);
                return null;
            }
            if (blob.type && !blob.type.startsWith('image/')) {
                failureCache.set(src, Date.now() + NEGATIVE_TTL_TRANSIENT_MS);
                return null;
            }
            failureCache.delete(src);
            const objectUrl = URL.createObjectURL(blob);
            storeObjectUrl(src, objectUrl);
            return objectUrl;
        })
        .catch((error: unknown) => {
            if (requestEpoch !== cacheEpoch) {
                return null;
            }
            const meta = classifyError?.(error);
            if (meta?.status === 401) {
                return null;
            }
            const ttlMs =
                meta?.status === 403 || meta?.status === 404
                    ? NEGATIVE_TTL_PERMANENT_MS
                    : (meta?.retryAfterMs ?? NEGATIVE_TTL_TRANSIENT_MS);
            failureCache.set(src, Date.now() + ttlMs);
            return null;
        })
        .finally(() => {
            if (inflightRequests.get(src) === promise) {
                inflightRequests.delete(src);
            }
        });

    inflightRequests.set(src, promise);
    return promise;
}

export function evictAvatarObjectUrl(src: string | null | undefined, delayed = true): void {
    if (!src) return;
    failureCache.delete(src);
    const existing = objectUrlCache.get(src);
    if (!existing) return;
    objectUrlCache.delete(src);
    scheduleRevokeObjectUrl(existing, delayed ? DEFAULT_REVOKE_DELAY_MS : 0);
}

export function clearAvatarObjectUrlCache(): void {
    cacheEpoch += 1;
    inflightRequests.clear();
    failureCache.clear();

    for (const objectUrl of objectUrlCache.values()) {
        cancelPendingRevoke(objectUrl);
        URL.revokeObjectURL(objectUrl);
    }
    objectUrlCache.clear();

    for (const [objectUrl, timer] of pendingRevokeTimers.entries()) {
        clearTimeout(timer);
        URL.revokeObjectURL(objectUrl);
    }
    pendingRevokeTimers.clear();
}
