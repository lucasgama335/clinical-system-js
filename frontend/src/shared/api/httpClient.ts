import { clearAvatarObjectUrlCache } from '@/features/uploads/utils/avatarObjectUrlCache';
import { useAuthStore } from '@/shared/stores/authStore';
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { z } from 'zod';

const refreshTokenResponseSchema = z.object({
    accessToken: z.string().min(1),
});

const baseURL = import.meta.env.API_URL || '/api';

const PUBLIC_401_ROUTES = [
    '/auth/login',
    '/auth/refresh',
    '/auth/2fa/verify',
    '/auth/reset-password',
    '/users/confirm-email',
] as const;

const defaultHeaders = { 'X-Requested-With': 'XMLHttpRequest' } as const;

const CONSENTS_COMPLIANCE_REQUIRED_CODE = 'CONSENTS_COMPLIANCE_REQUIRED';
export const CONSENTS_COMPLIANCE_REQUIRED_EVENT = 'vertice:consents-compliance-required';
const BLOCKING_NOTICE_PENDING_CODE = 'BLOCKING_NOTICE_PENDING';
export const BLOCKING_NOTICE_PENDING_EVENT = 'vertice:blocking-notice-pending';

export const apiClient = axios.create({
    baseURL,
    timeout: 10000,
    withCredentials: true,
    headers: defaultHeaders,
});

const refreshClient = axios.create({
    baseURL,
    timeout: 10000,
    withCredentials: true,
    headers: defaultHeaders,
});

type AuthBroadcastMessage =
    { type: 'TOKEN_REFRESHED'; accessToken: string; userId?: string } | { type: 'LOGOUT' };

const authChannel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vertice-auth') : null;

let refreshPromise: Promise<string> | null = null;
let authEpoch = 0;
let sessionCacheResetHandler: (() => void) | null = null;

export function registerSessionCacheReset(handler: () => void): void {
    sessionCacheResetHandler = handler;
}

function extractJwtSubject(token: string | null): string | null {
    if (!token) return null;
    try {
        const parts = token.split('.');
        if (parts.length < 2) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const payload = JSON.parse(atob(padded)) as { sub?: unknown };
        return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
    } catch {
        return null;
    }
}

export function clearAllSessionCaches(): void {
    clearAvatarObjectUrlCache();
    sessionCacheResetHandler?.();
}

function shouldClearCacheForIncomingToken(nextToken: string, incomingUserId?: string): boolean {
    const prevToken = useAuthStore.getState().accessToken;
    const prevSub = extractJwtSubject(prevToken);
    const nextSub = incomingUserId ?? extractJwtSubject(nextToken);
    return Boolean(prevSub && nextSub && prevSub !== nextSub);
}

if (authChannel) {
    authChannel.onmessage = (event: MessageEvent<AuthBroadcastMessage>) => {
        if (event.data.type === 'LOGOUT') {
            authEpoch += 1;
            refreshPromise = null;
            clearAllSessionCaches();
            useAuthStore.getState().clearAccessToken();
            return;
        }

        if (event.data.type === 'TOKEN_REFRESHED') {
            if (shouldClearCacheForIncomingToken(event.data.accessToken, event.data.userId)) {
                authEpoch += 1;
                refreshPromise = null;
                clearAllSessionCaches();
            }
            useAuthStore.getState().setAccessToken(event.data.accessToken);
        }
    };
}

function isPublicAuthRoute(url?: string): boolean {
    if (!url) return false;
    const normalizedPath = url.split('?')[0].replace(/\/+$/, '');
    return PUBLIC_401_ROUTES.some(
        (route) => normalizedPath === route || normalizedPath.endsWith(route),
    );
}

export function isDefinitiveAuthRejection(error: unknown): boolean {
    if (!axios.isAxiosError(error)) return false;
    const status = error.response?.status;
    return status === 401 || status === 403;
}

export function invalidateLocalSession(broadcast = true): void {
    authEpoch += 1;
    refreshPromise = null;
    clearAllSessionCaches();
    useAuthStore.getState().clearAccessToken();

    if (broadcast) {
        authChannel?.postMessage({ type: 'LOGOUT' } satisfies AuthBroadcastMessage);
    }
}

export function syncAccessToken(accessToken: string, broadcast = true, userId?: string): void {
    if (shouldClearCacheForIncomingToken(accessToken, userId)) {
        authEpoch += 1;
        refreshPromise = null;
        clearAllSessionCaches();
    }
    useAuthStore.getState().setAccessToken(accessToken);

    if (broadcast) {
        const resolvedUserId = userId ?? extractJwtSubject(accessToken) ?? undefined;
        authChannel?.postMessage({
            type: 'TOKEN_REFRESHED',
            accessToken,
            ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        } satisfies AuthBroadcastMessage);
    }
}

const LAST_REFRESH_TS_KEY = 'vertice:auth:last-refresh-ts';

function readLastRefreshTimestamp(): number {
    try {
        const raw = window.localStorage.getItem(LAST_REFRESH_TS_KEY);
        const parsed = raw ? Number(raw) : 0;
        return Number.isFinite(parsed) ? parsed : 0;
    } catch {
        return 0;
    }
}

function writeLastRefreshTimestamp(ts: number): void {
    try {
        window.localStorage.setItem(LAST_REFRESH_TS_KEY, String(ts));
    } catch {
        // Storage pode estar indisponível (modo privado/restrito).
    }
}

async function waitForBroadcastToken(
    previousToken: string | null,
    requestEpoch: number,
    timeoutMs = 150,
): Promise<string | null> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (requestEpoch !== authEpoch) return null;
        const token = useAuthStore.getState().accessToken;
        if (token && token !== previousToken) return token;
        await new Promise((resolve) => window.setTimeout(resolve, 15));
    }
    const finalToken = useAuthStore.getState().accessToken;
    return finalToken && finalToken !== previousToken ? finalToken : null;
}

async function runCrossTabSafeRefresh(requestEpoch: number): Promise<string> {
    const tokenBeforeLock = useAuthStore.getState().accessToken;
    const lockRequestedAt = Date.now();

    const executeRefresh = async (): Promise<string> => {
        if (requestEpoch !== authEpoch) {
            throw new Error('Sessão encerrada durante a renovação do token.');
        }

        const currentToken = useAuthStore.getState().accessToken;
        if (currentToken && currentToken !== tokenBeforeLock) {
            return currentToken;
        }

        if (readLastRefreshTimestamp() >= lockRequestedAt) {
            const received = await waitForBroadcastToken(tokenBeforeLock, requestEpoch);
            if (received) {
                return received;
            }
        }

        const { data } = await refreshClient.post<unknown>('/auth/refresh');
        const parsed = refreshTokenResponseSchema.parse(data);

        if (requestEpoch !== authEpoch) {
            throw new Error('Sessão encerrada durante a renovação do token.');
        }

        syncAccessToken(parsed.accessToken);
        writeLastRefreshTimestamp(Date.now());

        return parsed.accessToken;
    };

    if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks) {
        return navigator.locks.request('vertice-auth-refresh', executeRefresh);
    }

    return executeRefresh();
}

export function refreshAccessToken(): Promise<string> {
    if (!refreshPromise) {
        const requestEpoch = authEpoch;
        const promise = runCrossTabSafeRefresh(requestEpoch).finally(() => {
            if (refreshPromise === promise) {
                refreshPromise = null;
            }
        });
        refreshPromise = promise;
    }
    return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
    const token = useAuthStore.getState().accessToken;
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

apiClient.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
        const original = error.config as RetriableConfig | undefined;

        if (
            error.response?.status === 403 &&
            getApiErrorCode(error) === CONSENTS_COMPLIANCE_REQUIRED_CODE
        ) {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event(CONSENTS_COMPLIANCE_REQUIRED_EVENT));
            }
            return Promise.reject(error);
        }

        if (
            error.response?.status === 403 &&
            getApiErrorCode(error) === BLOCKING_NOTICE_PENDING_CODE
        ) {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event(BLOCKING_NOTICE_PENDING_EVENT));
            }
            return Promise.reject(error);
        }

        if (
            error.response?.status === 401 &&
            original?._retry &&
            !isPublicAuthRoute(original.url)
        ) {
            invalidateLocalSession(true);
            return Promise.reject(error);
        }

        if (
            error.response?.status !== 401 ||
            !original ||
            original._retry ||
            isPublicAuthRoute(original.url)
        ) {
            return Promise.reject(error);
        }

        original._retry = true;
        try {
            const token = await refreshAccessToken();
            original.headers.Authorization = `Bearer ${token}`;
            return apiClient(original);
        } catch (refreshError) {
            // Apenas encerrar a sessão em todas as abas perante rejeição definitiva (401/403).
            // Falhas transitórias (queda de rede, timeout, 5xx ou 429) não deslogam o usuário.
            if (isDefinitiveAuthRejection(refreshError)) {
                invalidateLocalSession(true);
            }
            return Promise.reject(refreshError);
        }
    },
);

export interface ApiValidationErrorItem {
    field?: string;
    message?: string;
}

interface ApiErrorPayload {
    message?: string;
    code?: string;
    errors?: ApiValidationErrorItem[];
}

export function getApiErrorCode(error: unknown): string | undefined {
    if (axios.isAxiosError<ApiErrorPayload>(error)) {
        return typeof error.response?.data?.code === 'string'
            ? error.response.data.code
            : undefined;
    }
    return undefined;
}

export function getApiErrorStatus(error: unknown): number | undefined {
    if (axios.isAxiosError(error)) {
        return error.response?.status;
    }
    return undefined;
}

export function isApiErrorStatus(error: unknown, status: number): boolean {
    return getApiErrorStatus(error) === status;
}

export function getApiValidationErrors(error: unknown): ApiValidationErrorItem[] {
    if (!axios.isAxiosError<ApiErrorPayload>(error)) {
        return [];
    }
    const errors = error.response?.data?.errors;
    return Array.isArray(errors) ? errors : [];
}

export function getApiErrorMessage(
    error: unknown,
    fallback = 'Não foi possível concluir a operação. Tente novamente.',
): string {
    if (axios.isAxiosError<ApiErrorPayload>(error)) {
        if (error.response?.data?.message) {
            return error.response.data.message;
        }
        if (error.response?.status === 429) {
            const retryAfter = error.response.headers?.['retry-after'];
            return retryAfter
                ? `Muitas requisições. Aguarde ${retryAfter}s antes de tentar novamente.`
                : 'Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.';
        }
        if (!error.response) {
            return 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.';
        }
    }
    return fallback;
}
