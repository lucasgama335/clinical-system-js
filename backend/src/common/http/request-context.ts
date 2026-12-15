import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextData {
    requestId: string;
    ipAddress: string | null;
    userAgent: string | null;
    actorId?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContextData>();

export function getRequestContext(): RequestContextData | undefined {
    return requestContextStorage.getStore();
}

export function setRequestContextActor(actorId: string): void {
    const store = requestContextStorage.getStore();
    if (store) {
        store.actorId = actorId;
    }
}

export function runWithRequestContext<T>(context: RequestContextData, fn: () => T): T {
    return requestContextStorage.run(context, fn);
}
