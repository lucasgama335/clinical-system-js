import { logger } from '@/common/utils/logger';

export type MetricsVersionDomain = 'appointments' | 'financial' | 'patients';

export interface IMetricsCacheRedis {
    get(key: string): Promise<string | null>;
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    incr(key: string): Promise<number>;
}

export interface IMetricsVersionInvalidator {
    invalidateAppointments(): void;
    invalidateFinancial(): void;
    invalidatePatients(): void;
}

export const noopMetricsVersionInvalidator: IMetricsVersionInvalidator = {
    invalidateAppointments: () => undefined,
    invalidateFinancial: () => undefined,
    invalidatePatients: () => undefined,
};

const VERSION_KEY_PREFIX = 'metrics:ver:';

export class MetricsCacheService implements IMetricsVersionInvalidator {
    constructor(private readonly redis: IMetricsCacheRedis) {}

    private versionKey(domain: MetricsVersionDomain): string {
        return `${VERSION_KEY_PREFIX}${domain}`;
    }

    async getVersion(domain: MetricsVersionDomain): Promise<string> {
        try {
            const value = await this.redis.get(this.versionKey(domain));
            return value ?? '0';
        } catch {
            return '0';
        }
    }

    invalidate(domain: MetricsVersionDomain): void {
        try {
            void this.redis.incr(this.versionKey(domain)).catch((err: unknown) => {
                logger.warn({ err, domain }, '[Metrics] Falha ao incrementar versão de cache (fail-open)');
            });
        } catch (err) {
            logger.warn({ err, domain }, '[Metrics] Falha ao agendar incremento de versão de cache');
        }
    }

    invalidateAppointments(): void {
        this.invalidate('appointments');
    }

    invalidateFinancial(): void {
        this.invalidate('financial');
    }

    invalidatePatients(): void {
        this.invalidate('patients');
    }

    async readJson<T>(key: string): Promise<T | null> {
        try {
            const raw = await this.redis.get(key);
            if (raw === null) return null;
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    async writeJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
        try {
            await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
        } catch {
            // Fail-open: Redis indisponível não deve interromper a resposta de métricas
        }
    }
}
