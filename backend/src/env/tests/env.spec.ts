import { describe, expect, it } from 'vitest';
import { envSchema } from '../index';

const VALID_ARGON2_HASH = '$argon2id$v=19$m=19456,t=2,p=1$ov2rVR+AcpuDLmUn6skwHg$trsz7jJNUnKjVWSAz862t7wFWgcT1Z19LgXgITvZH7c';

const baseDevEnv = {
    NODE_ENV: 'development',
    FRONTEND_URL: 'http://localhost:3000',
    AUTH_ROUTE_PREFIX: '/api/auth',
    DATABASE_URL: 'postgresql://postgres:root@localhost:5432/boilerplate_api',
    JWT_SECRET: 'dev-secret-com-16-caracteres',
    TWO_FACTOR_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef',
    MAIL_OUTBOX_ENCRYPTION_KEY: 'fedcba9876543210fedcba9876543210',
};

const baseProdEnv = {
    NODE_ENV: 'production',
    TRUST_PROXY_HOPS: '1',
    FRONTEND_URL: 'https://app.vertice.com.br',
    LOG_LEVEL: 'info',
    LOG_TO_FILE: 'false',
    AUTH_ROUTE_PREFIX: '/api/auth',
    DUMMY_HASH: VALID_ARGON2_HASH,
    DATABASE_URL: 'postgresql://app:strongpass@db.internal:5432/vertice',
    DATABASE_SSL: 'true',
    DATABASE_SSL_REJECT_UNAUTHORIZED: 'true',
    JWT_SECRET: '9f8e7d6c5b4a3210fedcba9876543210',
    TWO_FACTOR_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef',
    MAIL_OUTBOX_ENCRYPTION_KEY: 'fedcba9876543210fedcba9876543210',
    REDIS_HOST: 'redis.internal',
    REDIS_PASSWORD: 'strong-redis-password',
    SMTP_HOST: 'smtp.resend.com',
    SMTP_USER: 'resend',
    SMTP_PASS: 're_live_123456789',
    SMTP_FROM: 'noreply@vertice.com.br',
};

describe('[UNIT TEST]: Env Schema (Validação e Hardening de Produção)', () => {
    it('deve aceitar DUMMY_HASH no formato Argon2 válido e aplicar default seguro quando vier vazio ("") ou omitido', () => {
        const withValidHash = envSchema.safeParse({ ...baseDevEnv, DUMMY_HASH: VALID_ARGON2_HASH });
        expect(withValidHash.success).toBe(true);

        const withEmptyHash = envSchema.safeParse({ ...baseDevEnv, DUMMY_HASH: '' });
        expect(withEmptyHash.success).toBe(true);
        if (withEmptyHash.success) {
            expect(withEmptyHash.data.DUMMY_HASH).toBe(VALID_ARGON2_HASH);
        }
    });

    it.each(['GENERATE_A_HASH_WITH_ARGON2_AND_PUT_HERE', 'plain-text-secret', '$2b$10$abcdefghijklmnopqrstuv1234567890123456789012345678901', '$argon2id$malformado'])(
        'SEGURANÇA: deve rejeitar DUMMY_HASH inválido (%s) para evitar erro 500 e user enumeration no login',
        (invalidHash) => {
            const result = envSchema.safeParse({ ...baseDevEnv, DUMMY_HASH: invalidHash });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues.some((issue) => issue.path.includes('DUMMY_HASH'))).toBe(true);
            }
        },
    );

    it('deve normalizar FRONTEND_URL para origin (sem barra final) e validar formato de AUTH_ROUTE_PREFIX', () => {
        const normalized = envSchema.safeParse({
            ...baseDevEnv,
            FRONTEND_URL: 'https://app.vertice.com.br/login?foo=1',
            AUTH_ROUTE_PREFIX: '/api/auth',
        });
        expect(normalized.success).toBe(true);
        if (normalized.success) {
            expect(normalized.data.FRONTEND_URL).toBe('https://app.vertice.com.br');
            expect(normalized.data.AUTH_ROUTE_PREFIX).toBe('/api/auth');
        }

        expect(envSchema.safeParse({ ...baseDevEnv, AUTH_ROUTE_PREFIX: '/auth' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, AUTH_ROUTE_PREFIX: '/api/auth/' }).success).toBe(false);
    });

    it('deve aplicar [] como padrão em CORS_EXTRA_ORIGINS quando omitido/vazio e normalizar/deduplicar múltiplas URLs válidas', () => {
        const omitted = envSchema.safeParse(baseDevEnv);
        expect(omitted.success).toBe(true);
        if (omitted.success) {
            expect(omitted.data.CORS_EXTRA_ORIGINS).toEqual([]);
        }

        const empty = envSchema.safeParse({ ...baseDevEnv, CORS_EXTRA_ORIGINS: '  ,  ' });
        expect(empty.success).toBe(true);
        if (empty.success) {
            expect(empty.data.CORS_EXTRA_ORIGINS).toEqual([]);
        }

        const multiple = envSchema.safeParse({
            ...baseDevEnv,
            CORS_EXTRA_ORIGINS: ' http://192.168.18.10:3000/login?next=/app , https://preview.vertice.com.br/ , http://192.168.18.10:3000 ',
        });
        expect(multiple.success).toBe(true);
        if (multiple.success) {
            expect(multiple.data.CORS_EXTRA_ORIGINS).toEqual(['http://192.168.18.10:3000', 'https://preview.vertice.com.br']);
        }
    });

    it.each(['*', 'nao-e-url', 'ftp://192.168.18.10:3000', 'javascript:alert(1)', 'http://192.168.18.10:3000, *'])(
        'SEGURANÇA: deve rejeitar entradas inválidas ou protocolos não-HTTP(S) em CORS_EXTRA_ORIGINS (%s)',
        (invalidOrigins) => {
            const result = envSchema.safeParse({ ...baseDevEnv, CORS_EXTRA_ORIGINS: invalidOrigins });

            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error.issues.some((issue) => issue.path.includes('CORS_EXTRA_ORIGINS'))).toBe(true);
            }
        },
    );

    it('SEGURANÇA: deve rejeitar FRONTEND_URL com protocolo diferente de http:// ou https://', () => {
        const ftpResult = envSchema.safeParse({ ...baseDevEnv, FRONTEND_URL: 'ftp://app.vertice.com.br' });
        expect(ftpResult.success).toBe(false);
        if (!ftpResult.success) {
            expect(ftpResult.error.issues.some((issue) => issue.path.includes('FRONTEND_URL'))).toBe(true);
        }
    });

    it('SEGURANÇA: em produção deve aceitar CORS_EXTRA_ORIGINS exclusivamente HTTPS e bloquear qualquer origem HTTP', () => {
        const validProdOrigins = envSchema.safeParse({
            ...baseProdEnv,
            CORS_EXTRA_ORIGINS: 'https://admin.vertice.com.br, https://portal.vertice.com.br/login',
        });
        expect(validProdOrigins.success).toBe(true);
        if (validProdOrigins.success) {
            expect(validProdOrigins.data.CORS_EXTRA_ORIGINS).toEqual(['https://admin.vertice.com.br', 'https://portal.vertice.com.br']);
        }

        const insecureProdOrigins = envSchema.safeParse({
            ...baseProdEnv,
            CORS_EXTRA_ORIGINS: 'https://admin.vertice.com.br, http://192.168.18.10:3000',
        });
        expect(insecureProdOrigins.success).toBe(false);
        if (!insecureProdOrigins.success) {
            expect(insecureProdOrigins.error.issues.some((issue) => issue.path.includes('CORS_EXTRA_ORIGINS'))).toBe(true);
        }
    });

    it('deve aplicar default 20 em DATABASE_POOL_MAX e validar intervalo 1..100', () => {
        const withEmpty = envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '' });
        expect(withEmpty.success).toBe(true);
        if (withEmpty.success) {
            expect(withEmpty.data.DATABASE_POOL_MAX).toBe(20);
        }

        expect(envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '1' }).success).toBe(true);
        expect(envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '100' }).success).toBe(true);
        expect(envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '0' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '101' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, DATABASE_POOL_MAX: '10.5' }).success).toBe(false);
    });

    it.each([
        'postgresql://postgres:root@db.internal:5432/vertice',
        'postgresql://admin:admin123@db.internal:5432/vertice',
        'postgresql://postgres:postgres@db.internal:5432/vertice',
        'postgresql://app:12345678@db.internal:5432/vertice',
        'postgresql://app:curta12@db.internal:5432/vertice',
        'postgresql://app@db.internal:5432/vertice',
    ])('SEGURANÇA: em produção deve rejeitar DATABASE_URL com senha fraca, curta ou ausente (%s)', (weakDbUrl) => {
        const result = envSchema.safeParse({ ...baseProdEnv, DATABASE_URL: weakDbUrl });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues.some((issue) => issue.path.includes('DATABASE_URL'))).toBe(true);
        }
    });

    it('deve normalizar LOG_TO_FILE vazio ("") para "false" e aceitar "true"/"false"', () => {
        const emptyResult = envSchema.safeParse({ ...baseDevEnv, LOG_TO_FILE: '' });
        expect(emptyResult.success).toBe(true);
        if (emptyResult.success) {
            expect(emptyResult.data.LOG_TO_FILE).toBe('false');
        }

        const trueResult = envSchema.safeParse({ ...baseDevEnv, LOG_TO_FILE: 'true' });
        expect(trueResult.success).toBe(true);
        if (trueResult.success) {
            expect(trueResult.data.LOG_TO_FILE).toBe('true');
        }
    });

    it('deve aceitar configuração completa e endurecida em NODE_ENV=production', () => {
        const result = envSchema.safeParse(baseProdEnv);
        expect(result.success).toBe(true);
    });

    it('SEGURANÇA: deve bloquear boot em produção com segredos fracos/placeholder, rejectUnauthorized=false, sem senha no Redis ou TRUST_PROXY_HOPS < 1', () => {
        const unsafeProd = envSchema.safeParse({
            ...baseProdEnv,
            JWT_SECRET: 'curto-demais-16c',
            TWO_FACTOR_ENCRYPTION_KEY: 'YOUR_2FA_ENCRYPTION_KEY_MIN_32_CHARS',
            DATABASE_SSL_REJECT_UNAUTHORIZED: 'false',
            REDIS_PASSWORD: '',
            TRUST_PROXY_HOPS: '0',
        });

        expect(unsafeProd.success).toBe(false);
        if (!unsafeProd.success) {
            const failedPaths = new Set(unsafeProd.error.issues.map((issue) => issue.path[0]));
            expect(failedPaths).toEqual(
                new Set([
                    'JWT_SECRET',
                    'TWO_FACTOR_ENCRYPTION_KEY',
                    'DATABASE_SSL_REJECT_UNAUTHORIZED',
                    'REDIS_PASSWORD',
                    'TRUST_PROXY_HOPS',
                ]),
            );
        }
    });

    it('deve permitir FRONTEND_URL com http:// em produção e normalizar para origin', () => {
        const result = envSchema.safeParse({
            ...baseProdEnv,
            FRONTEND_URL: 'http://158.23.60.134/login?next=/app',
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.FRONTEND_URL).toBe('http://158.23.60.134');
        }
    });

    it('deve permitir DATABASE_SSL=false em produção', () => {
        const result = envSchema.safeParse({
            ...baseProdEnv,
            DATABASE_SSL: 'false',
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.DATABASE_SSL).toBe('false');
        }
    });

    it('deve permitir valores placeholder nas variáveis SMTP em produção', () => {
        const result = envSchema.safeParse({
            ...baseProdEnv,
            SMTP_HOST: 'smtp.example.com',
            SMTP_USER: 'user@example.com',
            SMTP_PASS: 'password',
            SMTP_FROM: 'noreply@example.com',
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.SMTP_HOST).toBe('smtp.example.com');
            expect(result.data.SMTP_USER).toBe('user@example.com');
            expect(result.data.SMTP_PASS).toBe('password');
            expect(result.data.SMTP_FROM).toBe('noreply@example.com');
        }
    });

    it('deve aplicar padrão 365 para AUDIT_LOG_RETENTION_DAYS e rejeitar valores menores que 30', () => {
        const valid = envSchema.safeParse({ ...baseDevEnv, AUDIT_LOG_RETENTION_DAYS: '' });
        expect(valid.success).toBe(true);
        if (valid.success) {
            expect(valid.data.AUDIT_LOG_RETENTION_DAYS).toBe(365);
        }

        const tooShort = envSchema.safeParse({ ...baseDevEnv, AUDIT_LOG_RETENTION_DAYS: '15' });
        expect(tooShort.success).toBe(false);
    });

    it('deve aplicar defaults das variáveis MAIL_WORKER_* quando omitidas ou vazias ("") e aceitar valores customizados válidos', () => {
        const withEmpty = envSchema.safeParse({
            ...baseDevEnv,
            MAIL_WORKER_EMBEDDED: '',
            MAIL_WORKER_POLL_INTERVAL_MS: '',
            MAIL_WORKER_BATCH_SIZE: '',
        });

        expect(withEmpty.success).toBe(true);
        if (withEmpty.success) {
            expect(withEmpty.data.MAIL_WORKER_EMBEDDED).toBe('true');
            expect(withEmpty.data.MAIL_WORKER_POLL_INTERVAL_MS).toBe(10_000);
            expect(withEmpty.data.MAIL_WORKER_BATCH_SIZE).toBe(10);
        }

        const withCustom = envSchema.safeParse({
            ...baseDevEnv,
            MAIL_WORKER_EMBEDDED: 'false',
            MAIL_WORKER_POLL_INTERVAL_MS: '500',
            MAIL_WORKER_BATCH_SIZE: '50',
        });

        expect(withCustom.success).toBe(true);
        if (withCustom.success) {
            expect(withCustom.data.MAIL_WORKER_EMBEDDED).toBe('false');
            expect(withCustom.data.MAIL_WORKER_POLL_INTERVAL_MS).toBe(500);
            expect(withCustom.data.MAIL_WORKER_BATCH_SIZE).toBe(50);
        }
    });

    it.each([
        { MAIL_WORKER_EMBEDDED: 'yes' },
        { MAIL_WORKER_POLL_INTERVAL_MS: '499' },
        { MAIL_WORKER_POLL_INTERVAL_MS: '60001' },
        { MAIL_WORKER_POLL_INTERVAL_MS: '1500.5' },
        { MAIL_WORKER_BATCH_SIZE: '0' },
        { MAIL_WORKER_BATCH_SIZE: '51' },
        { MAIL_WORKER_BATCH_SIZE: '5.5' },
    ])('deve rejeitar valores inválidos ou fora dos limites para MAIL_WORKER_* (%o)', (override) => {
        const result = envSchema.safeParse({ ...baseDevEnv, ...override });
        expect(result.success).toBe(false);
    });

    it('SEGURANÇA: deve exigir MAIL_OUTBOX_ENCRYPTION_KEY com 32+ chars, impedir reuso da chave de 2FA em produção e suportar chaves anteriores opcionais para rotação', () => {
        const tooShort = envSchema.safeParse({
            ...baseDevEnv,
            MAIL_OUTBOX_ENCRYPTION_KEY: 'chave-curta',
        });
        expect(tooShort.success).toBe(false);

        const reusedInProd = envSchema.safeParse({
            ...baseProdEnv,
            MAIL_OUTBOX_ENCRYPTION_KEY: baseProdEnv.TWO_FACTOR_ENCRYPTION_KEY,
        });
        expect(reusedInProd.success).toBe(false);
        if (!reusedInProd.success) {
            expect(reusedInProd.error.issues.some((issue) => issue.path.includes('MAIL_OUTBOX_ENCRYPTION_KEY'))).toBe(true);
        }

        const withRotationKeys = envSchema.safeParse({
            ...baseProdEnv,
            MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY: 'abcdef0123456789abcdef0123456789',
            TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY: '99998888777766665555444433332222',
        });
        expect(withRotationKeys.success).toBe(true);

        const placeholderTwoFactorPrev = envSchema.safeParse({
            ...baseProdEnv,
            TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY: 'YOUR_2FA_ENCRYPTION_KEY_MIN_32_CHARS',
        });
        expect(placeholderTwoFactorPrev.success).toBe(false);

        const withEmptyPrevious = envSchema.safeParse({
            ...baseProdEnv,
            MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY: '',
            TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY: '',
        });
        expect(withEmptyPrevious.success).toBe(true);
        if (withEmptyPrevious.success) {
            expect(withEmptyPrevious.data.MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY).toBeUndefined();
            expect(withEmptyPrevious.data.TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY).toBeUndefined();
        }
    });

    it('SEGURANÇA (TLS): deve aceitar DATABASE_SSL_CA e REDIS_TLS e bloquear SMTP_REQUIRE_TLS=false com SMTP_SECURE=false em produção', () => {
        const validTlsProd = envSchema.safeParse({
            ...baseProdEnv,
            DATABASE_SSL_CA: '-----BEGIN CERTIFICATE-----\\nMIIB...\\n-----END CERTIFICATE-----',
            REDIS_TLS: 'true',
            SMTP_SECURE: 'false',
            SMTP_REQUIRE_TLS: 'true',
        });
        expect(validTlsProd.success).toBe(true);
        if (validTlsProd.success) {
            expect(validTlsProd.data.REDIS_TLS).toBe('true');
            expect(validTlsProd.data.SMTP_REQUIRE_TLS).toBe('true');
        }

        const insecureStartTlsProd = envSchema.safeParse({
            ...baseProdEnv,
            SMTP_SECURE: 'false',
            SMTP_REQUIRE_TLS: 'false',
        });
        expect(insecureStartTlsProd.success).toBe(false);
        if (!insecureStartTlsProd.success) {
            expect(insecureStartTlsProd.error.issues.some((issue) => issue.path.includes('SMTP_REQUIRE_TLS'))).toBe(true);
        }

        // Em SMTPS (porta 465 / SMTP_SECURE=true), SMTP_REQUIRE_TLS=false não bloqueia
        const smtpsProd = envSchema.safeParse({
            ...baseProdEnv,
            SMTP_SECURE: 'true',
            SMTP_REQUIRE_TLS: 'false',
        });
        expect(smtpsProd.success).toBe(true);
    });

    it('deve aplicar defaults seguros para Argon2, timeouts do Redis, JWT_ISSUER/AUDIENCE, limites de sessões/dispositivos e MAIL_WORKER_CONCURRENCY', () => {
        const parsed = envSchema.safeParse({
            ...baseDevEnv,
            ARGON2_MAX_CONCURRENT: '',
            ARGON2_MAX_QUEUE_SIZE: '',
            REDIS_COMMAND_TIMEOUT_MS: '',
            REDIS_CONNECT_TIMEOUT_MS: '',
            JWT_ISSUER: '',
            JWT_AUDIENCE: '',
            MAX_ACTIVE_SESSIONS_PER_USER: '',
            MAX_TRUSTED_DEVICES_PER_USER: '',
            MAIL_WORKER_CONCURRENCY: '',
        });

        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(parsed.data.ARGON2_MAX_CONCURRENT).toBe(2);
            expect(parsed.data.ARGON2_MAX_QUEUE_SIZE).toBe(20);
            expect(parsed.data.REDIS_COMMAND_TIMEOUT_MS).toBe(1_500);
            expect(parsed.data.REDIS_CONNECT_TIMEOUT_MS).toBe(3_000);
            expect(parsed.data.JWT_ISSUER).toBe('vertice-api');
            expect(parsed.data.JWT_AUDIENCE).toBe('vertice-client');
            expect(parsed.data.MAX_ACTIVE_SESSIONS_PER_USER).toBe(10);
            expect(parsed.data.MAX_TRUSTED_DEVICES_PER_USER).toBe(10);
            expect(parsed.data.MAIL_WORKER_CONCURRENCY).toBe(5);
        }

        expect(envSchema.safeParse({ ...baseDevEnv, ARGON2_MAX_CONCURRENT: '0' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, ARGON2_MAX_CONCURRENT: '17' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, REDIS_COMMAND_TIMEOUT_MS: '100' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, REDIS_CONNECT_TIMEOUT_MS: '20000' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, MAX_ACTIVE_SESSIONS_PER_USER: '0' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, MAX_TRUSTED_DEVICES_PER_USER: '101' }).success).toBe(false);
        expect(envSchema.safeParse({ ...baseDevEnv, MAIL_WORKER_CONCURRENCY: '21' }).success).toBe(false);
    });

    it('deve aplicar defaults de armazenamento/uploads quando omitidos ou vazios ("")', () => {
        const parsed = envSchema.safeParse({
            ...baseDevEnv,
            STORAGE_DRIVER: '',
            STORAGE_LOCAL_DIR: '',
            S3_FORCE_PATH_STYLE: '',
            S3_PRESIGN_EXPIRES_SECONDS: '',
            UPLOAD_PENDING_TTL_MINUTES: '',
        });

        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(parsed.data.STORAGE_DRIVER).toBe('local');
            expect(parsed.data.STORAGE_LOCAL_DIR).toBe('./uploads');
            expect(parsed.data.S3_FORCE_PATH_STYLE).toBe('false');
            expect(parsed.data.S3_PRESIGN_EXPIRES_SECONDS).toBe(300);
            expect(parsed.data.UPLOAD_PENDING_TTL_MINUTES).toBe(30);
        }
    });

    it.each([
        { STORAGE_DRIVER: 'gcs' },
        { STORAGE_LOCAL_DIR: '   ' },
        { S3_FORCE_PATH_STYLE: 'yes' },
        { S3_PRESIGN_EXPIRES_SECONDS: '29' },
        { S3_PRESIGN_EXPIRES_SECONDS: '3601' },
        { S3_PRESIGN_EXPIRES_SECONDS: '60.5' },
        { UPLOAD_PENDING_TTL_MINUTES: '0' },
        { UPLOAD_PENDING_TTL_MINUTES: '1441' },
        { UPLOAD_PENDING_TTL_MINUTES: '10.5' },
        { S3_ENDPOINT: 'nao-e-url' },
        { S3_ENDPOINT: 'ftp://storage.internal' },
    ])('deve rejeitar configuração inválida de storage/uploads (%o)', (override) => {
        const result = envSchema.safeParse({ ...baseDevEnv, ...override });
        expect(result.success).toBe(false);
    });

    it('SEGURANÇA: deve exigir S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY quando STORAGE_DRIVER=s3', () => {
        const missing = envSchema.safeParse({ ...baseDevEnv, STORAGE_DRIVER: 's3' });
        expect(missing.success).toBe(false);
        if (!missing.success) {
            const paths = new Set(missing.error.issues.map((issue) => issue.path[0]));
            expect(paths).toEqual(new Set(['S3_BUCKET', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']));
        }

        const validS3 = envSchema.safeParse({
            ...baseDevEnv,
            STORAGE_DRIVER: 's3',
            S3_BUCKET: 'vertice-uploads',
            S3_REGION: 'sa-east-1',
            S3_ACCESS_KEY_ID: 'AKIAEXAMPLE',
            S3_SECRET_ACCESS_KEY: 'super-secret-key',
            S3_ENDPOINT: 'https://s3.sa-east-1.amazonaws.com',
            S3_FORCE_PATH_STYLE: 'true',
            S3_PRESIGN_EXPIRES_SECONDS: '600',
        });
        expect(validS3.success).toBe(true);
        if (validS3.success) {
            expect(validS3.data.S3_FORCE_PATH_STYLE).toBe('true');
            expect(validS3.data.S3_PRESIGN_EXPIRES_SECONDS).toBe(600);
        }
    });

    it('deve permitir variáveis S3 vazias (inclusive apenas espaços) em produção com armazenamento local', () => {
        const result = envSchema.safeParse({
            ...baseProdEnv,
            STORAGE_DRIVER: 'local',
            S3_BUCKET: '',
            S3_REGION: '   ',
            S3_ACCESS_KEY_ID: '',
            S3_SECRET_ACCESS_KEY: '   ',
            S3_ENDPOINT: '   ',
            S3_FORCE_PATH_STYLE: '',
            S3_PRESIGN_EXPIRES_SECONDS: '   ',
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.S3_BUCKET).toBeUndefined();
            expect(result.data.S3_REGION).toBeUndefined();
            expect(result.data.S3_ACCESS_KEY_ID).toBeUndefined();
            expect(result.data.S3_SECRET_ACCESS_KEY).toBeUndefined();
            expect(result.data.S3_ENDPOINT).toBeUndefined();
            expect(result.data.S3_FORCE_PATH_STYLE).toBe('false');
            expect(result.data.S3_PRESIGN_EXPIRES_SECONDS).toBe(300);
        }
    });

    it('SEGURANÇA: em produção deve exigir HTTPS em S3_ENDPOINT quando configurado', () => {
        const httpProd = envSchema.safeParse({
            ...baseProdEnv,
            S3_ENDPOINT: 'http://minio.internal:9000',
        });
        expect(httpProd.success).toBe(false);
        if (!httpProd.success) {
            expect(httpProd.error.issues.some((issue) => issue.path.includes('S3_ENDPOINT'))).toBe(true);
        }

        const httpsProd = envSchema.safeParse({
            ...baseProdEnv,
            S3_ENDPOINT: 'https://minio.internal:9000',
        });
        expect(httpsProd.success).toBe(true);
    });
});
