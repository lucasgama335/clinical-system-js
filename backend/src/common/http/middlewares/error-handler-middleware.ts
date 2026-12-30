import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import { sanitizeBody } from '@/common/utils/sanitize-body';
import { sanitizeSensitiveErrorText, redactSensitiveUrlPath } from '@/common/utils/sanitize-sentry-event';
import { env } from '@/env';
import * as Sentry from '@sentry/node';
import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

// Códigos SQLSTATE do Postgres que representam violação de integridade/tamanho — não são bugs,
// são a constraint fazendo o trabalho dela. Não vão pro Sentry por esse motivo.
const KNOWN_POSTGRES_ERROR_CODES: Record<string, { status: number; message: string }> = {
    '23505': { status: 409, message: 'Esse registro já existe.' },
    '23514': { status: 409, message: 'Os dados violam uma regra de integridade do registro.' },
    '23503': { status: 400, message: 'Um dos itens referenciados não existe.' },
    '23502': { status: 400, message: 'Um campo obrigatório não foi informado.' },
    '22P02': { status: 400, message: 'Um dos valores enviados tem formato inválido.' },
    '22001': { status: 400, message: 'Um dos valores enviados excede o tamanho máximo permitido.' },
    '22003': { status: 400, message: 'Um dos valores numéricos enviados está fora do intervalo permitido.' },
    '22007': { status: 400, message: 'Formato de data/hora inválido.' },
    '22008': { status: 400, message: 'Valor de data/hora fora do intervalo permitido.' },
};

const HTTP_CLIENT_ERROR_MESSAGES: Record<number, string> = {
    400: 'Requisição malformada.',
    401: 'Não autenticado.',
    403: 'Acesso negado.',
    404: 'Recurso não encontrado.',
    405: 'Método HTTP não permitido.',
    408: 'Tempo limite da requisição excedido.',
    413: 'O corpo da requisição excede o limite permitido.',
    415: 'Tipo ou codificação de conteúdo não suportado.',
    429: 'Muitas requisições. Tente novamente mais tarde.',
};

interface PostgresError extends Error {
    code?: string;
    detail?: string;
    constraint?: string;
}

interface HttpErrorLike extends Error {
    type?: string;
    status?: number;
    statusCode?: number;
}

function isPostgresError(err: unknown): err is PostgresError {
    return err instanceof Error && typeof (err as PostgresError).code === 'string' && /^[0-9A-Z]{5}$/.test((err as PostgresError).code!);
}

/**
 * Desembrulha erros do PostgreSQL inclusive quando encapsulados pelo `DrizzleQueryError`
 * (drizzle-orm >= 0.36 move o `DatabaseError` do driver `pg` para `err.cause`).
 */
function unwrapPostgresError(err: unknown): PostgresError | null {
    let current: unknown = err;
    for (let depth = 0; depth < 3 && current; depth++) {
        if (isPostgresError(current)) {
            return current;
        }
        if (current instanceof Error && 'cause' in current) {
            current = (current as { cause?: unknown }).cause;
        } else {
            break;
        }
    }
    return null;
}

function isPayloadTooLargeError(err: unknown): err is HttpErrorLike {
    if (!(err instanceof Error)) return false;
    const httpErr = err as HttpErrorLike;
    return httpErr.type === 'entity.too.large' || httpErr.status === 413 || httpErr.statusCode === 413;
}

function getHttpClientErrorStatus(err: unknown): number | null {
    if (!(err instanceof Error)) return null;
    const httpErr = err as HttpErrorLike;
    const status = typeof httpErr.status === 'number' ? httpErr.status : typeof httpErr.statusCode === 'number' ? httpErr.statusCode : null;
    if (status !== null && Number.isInteger(status) && status >= 400 && status < 500) {
        return status;
    }
    return null;
}

function toSafePostgresSentryError(pgErr: PostgresError): Error {
    if (env.NODE_ENV !== 'production') {
        return pgErr;
    }

    const sanitizedMessage = sanitizeSensitiveErrorText(pgErr.message);
    const hasSensitiveText = sanitizedMessage !== pgErr.message;

    if (!pgErr.detail && !hasSensitiveText) {
        return pgErr;
    }

    const safeError = new Error(sanitizedMessage) as PostgresError;
    safeError.name = pgErr.name;
    safeError.stack = pgErr.stack ? sanitizeSensitiveErrorText(pgErr.stack) : undefined;
    safeError.code = pgErr.code;
    safeError.constraint = pgErr.constraint;
    return safeError;
}

function toSafeUnhandledError(err: Error): Error {
    if (env.NODE_ENV !== 'production') {
        return err;
    }

    const sanitizedMessage = sanitizeSensitiveErrorText(err.message);
    const sanitizedStack = err.stack ? sanitizeSensitiveErrorText(err.stack) : undefined;
    const hasCause = 'cause' in err && (err as { cause?: unknown }).cause !== undefined;

    if (sanitizedMessage === err.message && sanitizedStack === err.stack && !hasCause) {
        return err;
    }

    const safeError = new Error(sanitizedMessage);
    safeError.name = err.name;
    safeError.stack = sanitizedStack;
    return safeError;
}

export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
    if (res.headersSent) {
        next(err);
        return;
    }

    // 1. É um erro operacional previsto pelas nossas regras de negócio?
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            status: 'error',
            message: err.message,
            ...(err.code ? { code: err.code } : {}),
        });
    }

    // 2. SE FOR UM ERRO GERADO PELO ZOD (Validação de Schema)
    if (err instanceof ZodError) {
        return res.status(400).json({
            status: 'error',
            message: 'Erro de validação nos campos enviados.',
            errors: err.issues.map((issue) => ({
                field: issue.path.join('.'),
                message: issue.message,
            })),
        });
    }

    // 3. ERROS DE SYNTAX DO BODY-PARSER OU URL MALFORMADA (percent-encoding inválido)
    if (err instanceof SyntaxError && 'body' in err) {
        return res.status(400).json({
            status: 'error',
            message: 'O JSON enviado possui uma sintaxe inválida. Verifique vírgulas sobrantes ou aspas.',
        });
    }

    if (err instanceof URIError) {
        return res.status(400).json({
            status: 'error',
            message: 'URL da requisição malformada.',
        });
    }

    // 4. PAYLOAD ACIMA DO LIMITE DO EXPRESS.JSON (ex: 100kb)
    if (isPayloadTooLargeError(err)) {
        return res.status(413).json({
            status: 'error',
            message: 'O corpo da requisição excede o limite permitido.',
        });
    }

    // 5. OUTROS ERROS 4xx DO EXPRESS / BODY-PARSER (ex: request.aborted, charset/encoding não suportado)
    // Não vão para o Sentry nem geram 500, evitando esgotar cota por tráfego anônimo malformado.
    const clientErrorStatus = getHttpClientErrorStatus(err);
    if (clientErrorStatus !== null) {
        return res.status(clientErrorStatus).json({
            status: 'error',
            message: HTTP_CLIENT_ERROR_MESSAGES[clientErrorStatus] ?? 'Requisição inválida.',
        });
    }

    const safePath = redactSensitiveUrlPath(req.originalUrl.split('?')[0]);

    // 6. Erro do PostgreSQL (direto do `pg` ou embrulhado em `DrizzleQueryError.cause`)
    const pgError = unwrapPostgresError(err);
    if (pgError) {
        logger.warn(
            env.NODE_ENV === 'production'
                ? {
                      code: pgError.code,
                      constraint: pgError.constraint,
                  }
                : {
                      code: pgError.code,
                      detail: pgError.detail,
                      constraint: pgError.constraint,
                  },
            'Database Error',
        );

        if (pgError.code && KNOWN_POSTGRES_ERROR_CODES[pgError.code]) {
            const { status, message } = KNOWN_POSTGRES_ERROR_CODES[pgError.code];
            return res.status(status).json({
                status: 'error',
                message,
            });
        }

        const safeParams = sanitizeBody(req.params);
        const sentryExtra = env.NODE_ENV === 'production' ? { params: safeParams } : { body: sanitizeBody(req.body), params: safeParams, query: sanitizeBody(req.query) };

        Sentry.captureException(toSafePostgresSentryError(pgError), {
            extra: sentryExtra,
            user: req.user ? { id: req.user.id } : undefined,
            tags: { route: safePath, method: req.method },
        });

        return res.status(500).json({
            status: 'error',
            message: 'Erro interno no processamento de dados.',
        });
    }

    // 7. Erros não tratados (Bugs inesperados de código, falha no banco, etc.)
    const safeError = toSafeUnhandledError(err);
    const safeBody = env.NODE_ENV === 'production' ? undefined : sanitizeBody(req.body);
    const safeParams = sanitizeBody(req.params);
    const sentryExtra = env.NODE_ENV === 'production' ? { params: safeParams } : { body: safeBody, params: safeParams, query: sanitizeBody(req.query) };

    Sentry.captureException(safeError, {
        extra: sentryExtra,
        user: req.user ? { id: req.user.id } : undefined,
        tags: { route: safePath, method: req.method },
    });

    logger.error(
        env.NODE_ENV === 'production'
            ? { err: safeError, method: req.method, path: safePath, userId: req.user?.id }
            : { err: safeError, method: req.method, path: safePath, body: safeBody, userId: req.user?.id },
        'Unhandled Server Error',
    );

    if (env.NODE_ENV === 'development') {
        console.error('🚨 [Unhandled Error]:', err);
    }

    return res.status(500).json({
        status: 'error',
        message: 'Ocorreu um erro interno no servidor. Nossa equipe já foi notificada.',
    });
}
