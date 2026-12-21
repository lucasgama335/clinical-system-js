import {
    tvPairingRequestSchema,
    tvPairingStatusSchema,
    tvPanelSnapshotSchema,
} from '../schemas/queuePanelSchemas';
import type { TvPairingRequestResult, TvPairingStatusResult, TvPanelSnapshot } from '../types';

const tvApiBase = import.meta.env.API_URL || '/api';

function buildTvPanelUrl(path: string): string {
    return `${tvApiBase.replace(/\/$/, '')}/tv-panel${path}`;
}

export class TvPanelApiError extends Error {
    readonly status: number;
    readonly code?: string;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = 'TvPanelApiError';
        this.status = status;
        this.code = code;
    }
}

async function tvFetchJson(path: string, init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
        response = await fetch(buildTvPanelUrl(path), {
            ...init,
            credentials: 'include',
            headers: {
                'X-Requested-With': 'XMLHttpRequest',
                ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
                ...(init?.headers ?? {}),
            },
        });
    } catch {
        throw new TvPanelApiError('Não foi possível conectar ao servidor.', 0, 'NETWORK_ERROR');
    }
    if (!response.ok) {
        let message = 'Falha na comunicação com o servidor.';
        let code: string | undefined;
        try {
            const body = (await response.json()) as { message?: string; code?: string };
            if (typeof body.message === 'string' && body.message.trim()) {
                message = body.message;
            }
            if (typeof body.code === 'string') {
                code = body.code;
            }
        } catch {
            // corpo não JSON
        }
        throw new TvPanelApiError(message, response.status, code);
    }
    return response.json();
}

export async function requestTvPairing(): Promise<TvPairingRequestResult> {
    const data = await tvFetchJson('/pairing/request', { method: 'POST' });
    return tvPairingRequestSchema.parse(data);
}

export async function getTvPairingStatus(pairingId: string): Promise<TvPairingStatusResult> {
    const data = await tvFetchJson(`/pairing/${pairingId}/status`);
    return tvPairingStatusSchema.parse(data);
}

export async function fetchTvPanelSnapshot(): Promise<TvPanelSnapshot> {
    const data = await tvFetchJson('/snapshot');
    return tvPanelSnapshotSchema.parse(data);
}

export function buildTvPanelStreamUrl(): string {
    return buildTvPanelUrl('/stream');
}

export function isTvDeviceUnauthorizedError(error: unknown): boolean {
    return (
        error instanceof TvPanelApiError &&
        (error.status === 401 || error.code === 'TV_DEVICE_UNAUTHORIZED')
    );
}
