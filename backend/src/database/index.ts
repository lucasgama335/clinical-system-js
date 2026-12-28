import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import * as Sentry from '@sentry/node';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const useDatabaseSsl = env.DATABASE_SSL ? env.DATABASE_SSL === 'true' : env.NODE_ENV === 'production';
const databaseSslCa = env.DATABASE_SSL_CA ? env.DATABASE_SSL_CA.replace(/\\n/g, '\n') : undefined;

// Cria o pool de conexões com o banco
const pool = new Pool({
    connectionString: env.DATABASE_URL,
    ssl: useDatabaseSsl
        ? {
              rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true',
              ...(databaseSslCa ? { ca: databaseSslCa } : {}),
          }
        : false,
    max: env.DATABASE_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    query_timeout: 20_000,
    idle_in_transaction_session_timeout: 30_000,
});

let lastReportedAt = 0;
const REPORT_INTERVAL_MS = 60_000;

pool.on('error', (err) => {
    logger.error({ err }, 'Erro inesperado em conexão ociosa do PostgreSQL');

    const now = Date.now();
    if (now - lastReportedAt > REPORT_INTERVAL_MS) {
        lastReportedAt = now;
        Sentry.captureException(err, { tags: { component: 'postgres-pool' } });
    }
});

export const databaseInstance = drizzle(pool, { schema });

export type DatabaseType = typeof databaseInstance;
export type TransactionClient = Parameters<Parameters<DatabaseType['transaction']>[0]>[0];

export const testDatabaseConnection = async (): Promise<void> => {
    await pool.query('SELECT 1');
};

export const closeDatabaseConnection = async (): Promise<void> => {
    await pool.end();
};

export interface AdvisoryLockHandle {
    release(): Promise<void>;
}

/**
 * Adquire um advisory lock de sessão em uma conexão dedicada do pool.
 * Retorna null se outra instância já detém o lock. O lock é liberado ao chamar `release()` ou ao fechar a conexão.
 */
export const acquireAdvisoryLock = async (lockName: string, options?: { onLost?: (error: Error) => void }): Promise<AdvisoryLockHandle | null> => {
    const client = await pool.connect();
    try {
        const result = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [lockName]);
        if (!result.rows[0]?.locked) {
            client.release();
            return null;
        }
    } catch (error) {
        client.release();
        throw error;
    }
    let released = false;
    let connectionBroken = false;
    const onError = (error: Error) => {
        connectionBroken = true;
        options?.onLost?.(error);
    };
    client.on('error', onError);
    return {
        async release(): Promise<void> {
            if (released) {
                return;
            }
            released = true;
            client.removeListener('error', onError);
            try {
                if (!connectionBroken) {
                    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockName]);
                }
            } catch {
                connectionBroken = true;
            } finally {
                client.release(connectionBroken ? true : undefined);
            }
        },
    };
};
