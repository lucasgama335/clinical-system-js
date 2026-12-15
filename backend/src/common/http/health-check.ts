import { Request, Response } from 'express';

export interface HealthCheckDeps {
    checkDatabase: () => Promise<void>;
    checkRedis: () => Promise<string>;
    cacheTtlMs?: number;
    /** Quando false (produção), omite uptime e estado granular de dependências na resposta HTTP pública */
    exposeDetails?: boolean;
}

interface DetailedHealthCheckPayload {
    status: 'ok' | 'degraded' | 'error';
    uptime: number;
    timestamp: string;
    services: {
        database: 'up' | 'down';
        redis: 'up' | 'down';
    };
}

interface MinimalHealthCheckPayload {
    status: 'ok' | 'error';
    timestamp: string;
}

interface HealthCheckSnapshot {
    httpStatus: number;
    payload: DetailedHealthCheckPayload | MinimalHealthCheckPayload;
    expiresAt: number;
}

const DEFAULT_CACHE_TTL_MS = 5_000;

export function createHealthCheckHandler({ checkDatabase, checkRedis, cacheTtlMs = DEFAULT_CACHE_TTL_MS, exposeDetails = true }: HealthCheckDeps) {
    let cachedSnapshot: HealthCheckSnapshot | null = null;
    let inFlightCheck: Promise<HealthCheckSnapshot> | null = null;

    const runChecks = async (): Promise<HealthCheckSnapshot> => {
        const [dbResult, redisResult] = await Promise.allSettled([checkDatabase(), checkRedis()]);

        const databaseStatus = dbResult.status === 'fulfilled' ? 'up' : 'down';
        const redisStatus = redisResult.status === 'fulfilled' ? 'up' : 'down';

        const httpStatus = databaseStatus === 'down' ? 503 : 200;
        const timestamp = new Date().toISOString();

        const payload: DetailedHealthCheckPayload | MinimalHealthCheckPayload = exposeDetails
            ? {
                  status: databaseStatus === 'down' ? 'error' : redisStatus === 'down' ? 'degraded' : 'ok',
                  uptime: Math.floor(process.uptime()),
                  timestamp,
                  services: {
                      database: databaseStatus,
                      redis: redisStatus,
                  },
              }
            : {
                  status: databaseStatus === 'down' ? 'error' : 'ok',
                  timestamp,
              };

        const snapshot: HealthCheckSnapshot = {
            httpStatus,
            payload,
            expiresAt: Date.now() + cacheTtlMs,
        };

        cachedSnapshot = snapshot;
        return snapshot;
    };

    return async (_req: Request, res: Response): Promise<Response> => {
        if (cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
            return res.status(cachedSnapshot.httpStatus).json(
                exposeDetails
                    ? {
                          ...cachedSnapshot.payload,
                          uptime: Math.floor(process.uptime()),
                      }
                    : cachedSnapshot.payload,
            );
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
