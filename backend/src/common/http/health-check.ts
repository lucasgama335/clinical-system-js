import { Request, Response } from 'express';

export interface HealthCheckDeps {
    checkDatabase: () => Promise<void>;
    checkRedis: () => Promise<string>;
    cacheTtlMs?: number;
}

interface HealthCheckSnapshot {
    httpStatus: number;
    payload: {
        status: 'ok' | 'degraded' | 'error';
        uptime: number;
        timestamp: string;
        services: {
            database: 'up' | 'down';
            redis: 'up' | 'down';
        };
    };
    expiresAt: number;
}

const DEFAULT_CACHE_TTL_MS = 5_000;

export function createHealthCheckHandler({ checkDatabase, checkRedis, cacheTtlMs = DEFAULT_CACHE_TTL_MS }: HealthCheckDeps) {
    let cachedSnapshot: HealthCheckSnapshot | null = null;
    let inFlightCheck: Promise<HealthCheckSnapshot> | null = null;

    const runChecks = async (): Promise<HealthCheckSnapshot> => {
        const [dbResult, redisResult] = await Promise.allSettled([checkDatabase(), checkRedis()]);

        const databaseStatus = dbResult.status === 'fulfilled' ? 'up' : 'down';
        const redisStatus = redisResult.status === 'fulfilled' ? 'up' : 'down';

        const status = databaseStatus === 'down' ? 'error' : redisStatus === 'down' ? 'degraded' : 'ok';
        const httpStatus = databaseStatus === 'down' ? 503 : 200;

        const snapshot: HealthCheckSnapshot = {
            httpStatus,
            payload: {
                status,
                uptime: Math.floor(process.uptime()),
                timestamp: new Date().toISOString(),
                services: {
                    database: databaseStatus,
                    redis: redisStatus,
                },
            },
            expiresAt: Date.now() + cacheTtlMs,
        };

        cachedSnapshot = snapshot;
        return snapshot;
    };

    return async (_req: Request, res: Response): Promise<Response> => {
        if (cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
            return res.status(cachedSnapshot.httpStatus).json({
                ...cachedSnapshot.payload,
                uptime: Math.floor(process.uptime()),
            });
        }

        if (!inFlightCheck) {
            inFlightCheck = runChecks().finally(() => {
                inFlightCheck = null;
            });
        }

        const snapshot = await inFlightCheck;
        return res.status(snapshot.httpStatus).json(snapshot.payload);
    };
}
