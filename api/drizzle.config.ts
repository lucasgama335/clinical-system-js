import { env } from '@/env';
import { defineConfig } from 'drizzle-kit';

function buildMigrationDbCredentials() {
    const useDatabaseSsl = env.DATABASE_SSL ? env.DATABASE_SSL === 'true' : env.NODE_ENV === 'production';
    if (!useDatabaseSsl) {
        return { url: env.DATABASE_URL };
    }

    const databaseSslCa = env.DATABASE_SSL_CA ? env.DATABASE_SSL_CA.replace(/\\n/g, '\n') : undefined;
    const url = new URL(env.DATABASE_URL);

    // Quando há CA privada em PEM (DATABASE_SSL_CA), passa o objeto `ssl` completo em vez de apenas `sslmode`
    if (databaseSslCa) {
        return {
            host: url.hostname,
            port: url.port ? Number(url.port) : 5432,
            user: url.username ? decodeURIComponent(url.username) : undefined,
            password: url.password ? decodeURIComponent(url.password) : undefined,
            database: decodeURIComponent(url.pathname.replace(/^\//, '')),
            ssl: {
                rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true',
                ca: databaseSslCa,
            },
        };
    }

    if (!url.searchParams.has('sslmode')) {
        url.searchParams.set('sslmode', env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false' ? 'no-verify' : 'verify-full');
    }

    return { url: url.toString() };
}

export default defineConfig({
    schema: './src/database/schema.ts',
    out: './drizzle', // Pasta onde os arquivos SQL das migrações serão gerados
    dialect: 'postgresql',
    dbCredentials: buildMigrationDbCredentials(),
});
