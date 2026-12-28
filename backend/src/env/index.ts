import 'dotenv/config';
import { z } from 'zod';

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((val) => (val === '' ? undefined : val), schema);
const emptyOrWhitespaceToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), schema);

const PLACEHOLDER_SECRETS = new Set([
    'YOUR_JWT_SECRET',
    'YOUR_JWT_SECRET_MIN_32_CHARS',
    'YOUR_2FA_ENCRYPTION_KEY_MIN_32_CHARS',
    'YOUR_MAIL_OUTBOX_ENCRYPTION_KEY_MIN_32_CHARS',
    'YOUR_WHATSAPP_OUTBOX_ENCRYPTION_KEY_MIN_32_CHARS',
]);
const WEAK_DATABASE_PASSWORDS = new Set(['root', 'admin', 'admin123', 'postgres', 'password', '123456', '12345678', 'changeme', 'secret']);
const ARGON2_PHC_REGEX = /^\$argon2(?:id|i|d)\$v=\d+\$[a-z0-9,=]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

function parseHttpOrigin(value: string): string | null {
    try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null;
        }
        return parsed.origin;
    } catch {
        return null;
    }
}

export const envSchema = z
    .object({
        NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
        SERVER_PORT: z.coerce.number().default(3333),
        TRUST_PROXY_HOPS: emptyToUndefined(z.coerce.number().int().min(0).default(0)),
        FRONTEND_URL: z
            .url('A URL do frontend deve ser uma URL válida')
            .refine((url) => parseHttpOrigin(url) !== null, {
                message: 'A URL do frontend deve usar protocolo http:// ou https://.',
            })
            .transform((url) => new URL(url).origin),
        CORS_EXTRA_ORIGINS: z
            .string()
            .default('')
            .transform((raw, ctx) => {
                const entries = raw
                    .split(',')
                    .map((item) => item.trim())
                    .filter((item) => item.length > 0);
                const uniqueOrigins = new Set<string>();
                for (const entry of entries) {
                    const origin = parseHttpOrigin(entry);
                    if (!origin) {
                        ctx.addIssue({
                            code: 'custom',
                            message: `Origem inválida em CORS_EXTRA_ORIGINS: "${entry}". Informe URLs completas com http:// ou https:// separadas por vírgula.`,
                        });
                        continue;
                    }
                    uniqueOrigins.add(origin);
                }
                return [...uniqueOrigins];
            }),
        LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
        LOG_TO_FILE: emptyToUndefined(z.enum(['true', 'false']).default('false')),
        SENTRY_DSN: emptyToUndefined(z.url().optional()),
        SENTRY_TRACES_SAMPLE_RATE: emptyToUndefined(z.coerce.number().min(0, 'Deve ser no mínimo 0').max(1, 'Deve ser no máximo 1').optional()),
        AUTH_ROUTE_PREFIX: z
            .string({
                error: 'O prefixo das rotas de autenticação não foi definido.',
            })
            .trim()
            .refine((value) => value.startsWith('/api/') && !value.endsWith('/'), {
                message: 'AUTH_ROUTE_PREFIX deve começar com "/api/" e não terminar com "/" (ex: /api/auth).',
            }),
        COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('strict'),
        DUMMY_HASH: emptyToUndefined(
            z
                .string()
                .regex(ARGON2_PHC_REGEX, 'DUMMY_HASH deve ser um hash Argon2 válido no formato PHC (ex: $argon2id$v=19$...).')
                .default('$argon2id$v=19$m=19456,t=2,p=1$ov2rVR+AcpuDLmUn6skwHg$trsz7jJNUnKjVWSAz862t7wFWgcT1Z19LgXgITvZH7c'),
        ),
        ARGON2_MAX_CONCURRENT: emptyToUndefined(z.coerce.number().int().min(1).max(16).default(2)),
        ARGON2_MAX_QUEUE_SIZE: emptyToUndefined(z.coerce.number().int().min(0).max(100).default(20)),
        GRACE_PERIOD_SECONDS: z.coerce.number().default(20),
        DATABASE_URL: z.url('A URL do banco de dados deve ser uma URL válida'),
        DATABASE_POOL_MAX: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(20)),
        DATABASE_SSL: emptyToUndefined(z.enum(['true', 'false']).optional()),
        DATABASE_SSL_REJECT_UNAUTHORIZED: emptyToUndefined(z.enum(['true', 'false']).default('true')),
        DATABASE_SSL_CA: emptyToUndefined(z.string().trim().min(1).optional()),
        JWT_SECRET: z.string().min(16, 'O JWT_SECRET deve ter no mínimo 16 caracteres para ser seguro'),
        JWT_ISSUER: emptyToUndefined(z.string().trim().min(1).default('vertice-api')),
        JWT_AUDIENCE: emptyToUndefined(z.string().trim().min(1).default('vertice-client')),
        ACCESS_TOKEN_EXPIRES_AT: z.string().default('15m'),
        REFRESH_TOKEN_EXPIRES_AT: z.coerce.number().default(7),
        EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS: z.coerce.number().default(12),
        MAX_ACTIVE_SESSIONS_PER_USER: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(10)),
        MAX_TRUSTED_DEVICES_PER_USER: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(10)),
        RESET_PASSWORD_TOKEN_EXPIRES_AT: z.string().default('30m'),
        CONFIRM_EMAIL_TOKEN_EXPIRES_AT: z.string().default('30m'),
        AUDIT_LOG_RETENTION_DAYS: emptyToUndefined(z.coerce.number().int().min(30, 'Retenção mínima de auditoria é 30 dias').default(365)),
        TWO_FACTOR_ENCRYPTION_KEY: z.string().min(32, 'A TWO_FACTOR_ENCRYPTION_KEY deve ter no mínimo 32 caracteres para ser segura'),
        TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY: emptyToUndefined(z.string().min(32, 'A TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY deve ter no mínimo 32 caracteres').optional()),
        TOTP_ISSUER: z.string().default('Vértice'),
        TWO_FACTOR_SETUP_TTL_SECONDS: z.coerce.number().default(600),
        TWO_FACTOR_CHALLENGE_TTL_SECONDS: z.coerce.number().default(300),
        TRUSTED_DEVICE_EXPIRES_DAYS: z.coerce.number().default(30),
        REDIS_HOST: z.string().default('localhost'),
        REDIS_PORT: z.coerce.number().default(6379),
        REDIS_PASSWORD: z.string().optional(),
        REDIS_TLS: emptyToUndefined(z.enum(['true', 'false']).default('false')),
        REDIS_COMMAND_TIMEOUT_MS: emptyToUndefined(z.coerce.number().int().min(200).max(10_000).default(1_500)),
        REDIS_CONNECT_TIMEOUT_MS: emptyToUndefined(z.coerce.number().int().min(500).max(15_000).default(3_000)),
        SMTP_HOST: z.string().default('smtp.example.com'),
        SMTP_PORT: z.coerce.number().default(587),
        SMTP_SECURE: z.enum(['true', 'false']).default('false'),
        SMTP_REQUIRE_TLS: emptyToUndefined(z.enum(['true', 'false']).optional()),
        SMTP_USER: z.string().default('user@example.com'),
        SMTP_PASS: z.string().default('password'),
        SMTP_FROM: z.string().default('noreply@example.com'),
        MAIL_OUTBOX_ENCRYPTION_KEY: z.string().min(32, 'A MAIL_OUTBOX_ENCRYPTION_KEY deve ter no mínimo 32 caracteres para ser segura'),
        MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY: emptyToUndefined(z.string().min(32, 'A MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY deve ter no mínimo 32 caracteres').optional()),
        MAIL_WORKER_EMBEDDED: emptyToUndefined(z.enum(['true', 'false']).default('true')),
        MAIL_WORKER_POLL_INTERVAL_MS: emptyToUndefined(z.coerce.number().int().min(500).max(60_000).default(10_000)),
        MAIL_WORKER_BATCH_SIZE: emptyToUndefined(z.coerce.number().int().min(1).max(50).default(10)),
        MAIL_WORKER_CONCURRENCY: emptyToUndefined(z.coerce.number().int().min(1).max(20).default(5)),
        STORAGE_DRIVER: emptyToUndefined(z.enum(['local', 's3']).default('local')),
        STORAGE_LOCAL_DIR: emptyToUndefined(z.string().trim().min(1).default('./uploads')),
        S3_BUCKET: emptyOrWhitespaceToUndefined(z.string().trim().min(1).optional()),
        S3_REGION: emptyOrWhitespaceToUndefined(z.string().trim().min(1).optional()),
        S3_ACCESS_KEY_ID: emptyOrWhitespaceToUndefined(z.string().trim().min(1).optional()),
        S3_SECRET_ACCESS_KEY: emptyOrWhitespaceToUndefined(z.string().trim().min(1).optional()),
        S3_ENDPOINT: emptyOrWhitespaceToUndefined(
            z
                .url('S3_ENDPOINT deve ser uma URL válida.')
                .refine((url) => parseHttpOrigin(url) !== null, {
                    message: 'S3_ENDPOINT deve usar protocolo http:// ou https://.',
                })
                .optional(),
        ),
        S3_FORCE_PATH_STYLE: emptyOrWhitespaceToUndefined(z.enum(['true', 'false']).default('false')),
        S3_PRESIGN_EXPIRES_SECONDS: emptyOrWhitespaceToUndefined(z.coerce.number().int().min(30).max(3600).default(300)),
        UPLOAD_PENDING_TTL_MINUTES: emptyToUndefined(z.coerce.number().int().min(1).max(1440).default(30)),
        TOMOGRAPHY_MAX_ARCHIVE_BYTES: emptyToUndefined(z.coerce.number().int().min(1).max(20 * 1024 * 1024 * 1024).default(2 * 1024 * 1024 * 1024)),
        TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES: emptyToUndefined(z.coerce.number().int().min(1).max(50 * 1024 * 1024 * 1024).default(8 * 1024 * 1024 * 1024)),
        TOMOGRAPHY_MAX_ARCHIVE_FILES: emptyToUndefined(z.coerce.number().int().min(1).max(100_000).default(10_000)),
        TOMOGRAPHY_MAX_ENTRY_BYTES: emptyToUndefined(z.coerce.number().int().min(1).max(1024 * 1024 * 1024).default(64 * 1024 * 1024)),
        TOMOGRAPHY_IMPORT_POLL_INTERVAL_MS: emptyToUndefined(z.coerce.number().int().min(500).max(60_000).default(5_000)),
        TOMOGRAPHY_IMPORT_PENDING_TTL_MINUTES: emptyToUndefined(z.coerce.number().int().min(5).max(1440).default(180)),
        CLINIC_NAME: emptyOrWhitespaceToUndefined(z.string().trim().min(1).max(120).default('Vértice')),
        AUTENTIQUE_API_TOKEN: emptyOrWhitespaceToUndefined(z.string().trim().min(10).optional()),
        AUTENTIQUE_WEBHOOK_SECRET: emptyOrWhitespaceToUndefined(z.string().trim().min(16).optional()),
        AUTENTIQUE_SANDBOX: emptyToUndefined(z.enum(['true', 'false']).default('false')),
        AUTENTIQUE_API_URL: emptyOrWhitespaceToUndefined(z.url().default('https://api.autentique.com.br/v2/graphql')),
        AUTENTIQUE_REQUEST_TIMEOUT_MS: emptyToUndefined(z.coerce.number().int().min(1000).max(60_000).default(20_000)),
        GEMINI_API_KEY: emptyOrWhitespaceToUndefined(z.string().trim().min(10).optional()),
        GEMINI_MODEL: emptyOrWhitespaceToUndefined(z.string().trim().min(1).default('gemini-3.5-flash-lite')),
        GEMINI_REQUEST_TIMEOUT_MS: emptyToUndefined(z.coerce.number().int().min(1000).max(60_000).default(20_000)),
        WHATSAPP_ENABLED: emptyToUndefined(z.enum(['true', 'false']).default('false')),
        WHATSAPP_OUTBOX_ENCRYPTION_KEY: emptyToUndefined(z.string().min(32, 'A WHATSAPP_OUTBOX_ENCRYPTION_KEY deve ter no mínimo 32 caracteres para ser segura').optional()),
        WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY: emptyToUndefined(
            z.string().min(32, 'A WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY deve ter no mínimo 32 caracteres para ser segura').optional(),
        ),
        WHATSAPP_AUTH_DATA_PATH: emptyToUndefined(z.string().trim().min(1).default('./storage/wwebjs_auth')),
        WHATSAPP_PUPPETEER_EXECUTABLE_PATH: emptyOrWhitespaceToUndefined(z.string().trim().min(1).optional()),
        WHATSAPP_WORKER_POLL_INTERVAL_MS: emptyToUndefined(z.coerce.number().int().min(1000).max(60_000).default(15_000)),
        WHATSAPP_MAX_DAILY_HARD_CAP: emptyToUndefined(z.coerce.number().int().min(1).max(100).default(100)),
        WHATSAPP_OUTBOX_RETENTION_DAYS: emptyToUndefined(z.coerce.number().int().min(30).max(365).default(90)),
        WHATSAPP_TEST_ALLOWED_NUMBERS: z
            .string()
            .default('')
            .transform((raw) =>
                raw
                    .split(',')
                    .map((item) => item.replace(/\D/g, ''))
                    .filter((item) => item.length >= 8),
            ),
    })
    .superRefine((data, ctx) => {
        if (data.STORAGE_DRIVER === 's3') {
            if (!data.S3_BUCKET) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['S3_BUCKET'],
                    message: 'S3_BUCKET é obrigatório quando STORAGE_DRIVER=s3.',
                });
            }
            if (!data.S3_REGION) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['S3_REGION'],
                    message: 'S3_REGION é obrigatório quando STORAGE_DRIVER=s3.',
                });
            }
            if (!data.S3_ACCESS_KEY_ID) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['S3_ACCESS_KEY_ID'],
                    message: 'S3_ACCESS_KEY_ID é obrigatório quando STORAGE_DRIVER=s3.',
                });
            }
            if (!data.S3_SECRET_ACCESS_KEY) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['S3_SECRET_ACCESS_KEY'],
                    message: 'S3_SECRET_ACCESS_KEY é obrigatório quando STORAGE_DRIVER=s3.',
                });
            }
        }
        if (data.NODE_ENV !== 'production') {
            return;
        }
        if (data.S3_ENDPOINT && !data.S3_ENDPOINT.startsWith('https://')) {
            ctx.addIssue({
                code: 'custom',
                path: ['S3_ENDPOINT'],
                message: 'Em produção, S3_ENDPOINT deve usar HTTPS.',
            });
        }
        if (data.JWT_SECRET.length < 32 || PLACEHOLDER_SECRETS.has(data.JWT_SECRET)) {
            ctx.addIssue({
                code: 'custom',
                path: ['JWT_SECRET'],
                message: 'Em produção, JWT_SECRET deve ter no mínimo 32 caracteres aleatórios e não pode ser placeholder.',
            });
        }
        if (PLACEHOLDER_SECRETS.has(data.MAIL_OUTBOX_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['MAIL_OUTBOX_ENCRYPTION_KEY'],
                message: 'Em produção, MAIL_OUTBOX_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
        if (data.MAIL_OUTBOX_ENCRYPTION_KEY === data.TWO_FACTOR_ENCRYPTION_KEY) {
            ctx.addIssue({
                code: 'custom',
                path: ['MAIL_OUTBOX_ENCRYPTION_KEY'],
                message: 'Em produção, MAIL_OUTBOX_ENCRYPTION_KEY deve ser distinta de TWO_FACTOR_ENCRYPTION_KEY.',
            });
        }
        if (data.MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY && PLACEHOLDER_SECRETS.has(data.MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY'],
                message: 'Em produção, MAIL_OUTBOX_PREVIOUS_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
        if (PLACEHOLDER_SECRETS.has(data.TWO_FACTOR_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['TWO_FACTOR_ENCRYPTION_KEY'],
                message: 'Em produção, TWO_FACTOR_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
        if (data.TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY && PLACEHOLDER_SECRETS.has(data.TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY'],
                message: 'Em produção, TWO_FACTOR_PREVIOUS_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
        if (data.CORS_EXTRA_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
            ctx.addIssue({
                code: 'custom',
                path: ['CORS_EXTRA_ORIGINS'],
                message: 'Em produção, todas as origens em CORS_EXTRA_ORIGINS devem usar HTTPS.',
            });
        }
        try {
            const dbUrl = new URL(data.DATABASE_URL);
            const dbPassword = decodeURIComponent(dbUrl.password ?? '');
            if (!dbPassword || dbPassword.length < 8 || WEAK_DATABASE_PASSWORDS.has(dbPassword.toLowerCase())) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['DATABASE_URL'],
                    message: 'Em produção, DATABASE_URL deve conter uma senha forte (mínimo 8 caracteres e sem valores padrão/fracos).',
                });
            }
        } catch {
            // URL validation is optional when the database URL is malformed; Zod already reports the base URL validation issue.
        }
        if (data.DATABASE_SSL_REJECT_UNAUTHORIZED === 'false') {
            ctx.addIssue({
                code: 'custom',
                path: ['DATABASE_SSL_REJECT_UNAUTHORIZED'],
                message: 'Em produção, DATABASE_SSL_REJECT_UNAUTHORIZED não pode ser false. Configure DATABASE_SSL_CA para certificados privados.',
            });
        }
        if (!data.REDIS_PASSWORD || data.REDIS_PASSWORD.trim().length === 0) {
            ctx.addIssue({
                code: 'custom',
                path: ['REDIS_PASSWORD'],
                message: 'Em produção, REDIS_PASSWORD é obrigatório.',
            });
        }
        if (data.SMTP_SECURE === 'false' && data.SMTP_REQUIRE_TLS === 'false') {
            ctx.addIssue({
                code: 'custom',
                path: ['SMTP_REQUIRE_TLS'],
                message: 'Em produção sem SMTPS (SMTP_SECURE=false), SMTP_REQUIRE_TLS não pode ser false (evita downgrade para texto claro).',
            });
        }
        if (data.TRUST_PROXY_HOPS < 1) {
            ctx.addIssue({
                code: 'custom',
                path: ['TRUST_PROXY_HOPS'],
                message: 'Em produção atrás de proxy reverso (Nginx), defina TRUST_PROXY_HOPS >= 1 para o rate limiting identificar o IP real.',
            });
        }
    })
    .superRefine((data, ctx) => {
        const whatsappEnabled = data.WHATSAPP_ENABLED === 'true';
        if (!whatsappEnabled) {
            return;
        }
        if (!data.WHATSAPP_OUTBOX_ENCRYPTION_KEY) {
            ctx.addIssue({
                code: 'custom',
                path: ['WHATSAPP_OUTBOX_ENCRYPTION_KEY'],
                message: 'WHATSAPP_OUTBOX_ENCRYPTION_KEY é obrigatória quando WHATSAPP_ENABLED=true.',
            });
            return;
        }
        if (data.NODE_ENV !== 'production') {
            return;
        }
        if (PLACEHOLDER_SECRETS.has(data.WHATSAPP_OUTBOX_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['WHATSAPP_OUTBOX_ENCRYPTION_KEY'],
                message: 'Em produção, WHATSAPP_OUTBOX_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
        if (data.WHATSAPP_OUTBOX_ENCRYPTION_KEY === data.MAIL_OUTBOX_ENCRYPTION_KEY || data.WHATSAPP_OUTBOX_ENCRYPTION_KEY === data.TWO_FACTOR_ENCRYPTION_KEY) {
            ctx.addIssue({
                code: 'custom',
                path: ['WHATSAPP_OUTBOX_ENCRYPTION_KEY'],
                message: 'Em produção, WHATSAPP_OUTBOX_ENCRYPTION_KEY deve ser distinta de MAIL_OUTBOX_ENCRYPTION_KEY e TWO_FACTOR_ENCRYPTION_KEY.',
            });
        }
        if (data.WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY && PLACEHOLDER_SECRETS.has(data.WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY)) {
            ctx.addIssue({
                code: 'custom',
                path: ['WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY'],
                message: 'Em produção, WHATSAPP_OUTBOX_PREVIOUS_ENCRYPTION_KEY não pode ser um valor placeholder.',
            });
        }
    });

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
    console.error('❌ Erro Crítico: Variáveis de ambiente inválidas ou ausentes.');
    console.error(_env.error.format());
    process.exit(1);
}

export const env = _env.data;
