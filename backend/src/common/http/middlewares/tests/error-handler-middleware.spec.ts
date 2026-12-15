/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import * as Sentry from '@sentry/node';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError, ZodIssue } from 'zod';
import { errorHandler } from '../error-handler-middleware';

// Intercepta os logs e o Sentry para evitar poluição do terminal durante os testes
vi.mock('@/common/utils/logger', () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));
// Ignora o console.error que dispara em dev
vi.spyOn(console, 'error').mockImplementation(() => {});

describe('[UNIT TEST]: Middleware - Error Handler', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: any;

    beforeEach(() => {
        mockReq = { originalUrl: '/api/test', method: 'POST', body: {}, params: {}, query: {}, user: { id: 'user-1' } as any };
        mockRes = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
        };
        nextFunction = vi.fn();
        vi.clearAllMocks();
    });

    it('deve processar erros operacionais do tipo AppError devolvendo o status e mensagem corretos', () => {
        const error = new AppError('Regra de negócio violada', 422);

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(422);
        expect(mockRes.json).toHaveBeenCalledWith({ status: 'error', message: 'Regra de negócio violada' });
    });

    it('deve processar erros de validação do ZodError formatando a matriz de erros', () => {
        const zodIssues: ZodIssue[] = [{ path: ['email'], message: 'E-mail inválido', code: 'custom' }];
        const error = new ZodError(zodIssues);

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'Erro de validação nos campos enviados.',
            errors: [{ field: 'email', message: 'E-mail inválido' }],
        });
    });

    it('deve processar SyntaxError contendo a propriedade "body" devolvendo 400', () => {
        const error = new SyntaxError('Unexpected string in JSON') as any;
        error.body = '{"invalidJson"'; // Simulando o erro do body-parser do express

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('sintaxe inválida') }));
    });

    it('deve devolver 413 Payload Too Large sem acionar Sentry nem logger.error quando o body-parser rejeitar payload acima de 100kb (type: entity.too.large)', () => {
        const error = new Error('request entity too large') as Error & { type?: string; status?: number };
        error.type = 'entity.too.large';
        error.status = 413;

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(413);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'O corpo da requisição excede o limite permitido.',
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('deve devolver 413 Payload Too Large quando o erro informar statusCode 413 mesmo sem propriedade type', () => {
        const error = new Error('payload too large') as Error & { statusCode?: number };
        error.statusCode = 413;

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(413);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'O corpo da requisição excede o limite permitido.',
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('deve capturar um erro conhecido do PostgreSQL (ex: 23505 Unique Constraint) e retornar como erro de negócio amigável', () => {
        const error = new Error('duplicate key') as any;
        error.code = '23505';

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(logger.warn).toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(409);
        expect(mockRes.json).toHaveBeenCalledWith({ status: 'error', message: 'Esse registro já existe.' });
    });

    it('🔒 CRÍTICO (DrizzleQueryError): deve desembrulhar erro Postgres em err.cause (23505 -> 409) sem disparar Sentry nem vazar params SQL', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';

        try {
            const pgCause = new Error('duplicate key value violates unique constraint "users_email_unique"') as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };
            pgCause.code = '23505';
            pgCause.detail = 'Key (email)=(paciente@clinica.com) already exists.';
            pgCause.constraint = 'users_email_unique';

            const drizzleErr = new Error('Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: paciente@clinica.com,$argon2id$secret', {
                cause: pgCause,
            });
            drizzleErr.name = 'DrizzleQueryError';

            errorHandler(drizzleErr, mockReq as Request, mockRes as Response, nextFunction);

            expect(mockRes.status).toHaveBeenCalledWith(409);
            expect(mockRes.json).toHaveBeenCalledWith({ status: 'error', message: 'Esse registro já existe.' });
            expect(Sentry.captureException).not.toHaveBeenCalled();
            expect(logger.error).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledWith(
                {
                    code: '23505',
                    constraint: 'users_email_unique',
                },
                'Database Error',
            );
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('🔒 CRÍTICO (DrizzleQueryError não mapeado): deve desembrulhar err.cause e enviar apenas o erro Postgres sanitizado (sem params nem detail) ao Sentry em produção', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';

        try {
            const pgCause = new Error('unexpected database failure for paciente@clinica.com') as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };
            pgCause.code = '99999';
            pgCause.detail = 'Key (cpf)=(12345678900) caused failure';
            pgCause.constraint = 'patients_cpf_check';

            const drizzleErr = new Error('Failed query: update "users" set "email" = $1\nparams: paciente@clinica.com', { cause: pgCause });
            drizzleErr.name = 'DrizzleQueryError';

            errorHandler(drizzleErr, mockReq as Request, mockRes as Response, nextFunction);

            expect(mockRes.status).toHaveBeenCalledWith(500);
            expect(mockRes.json).toHaveBeenCalledWith({ status: 'error', message: 'Erro interno no processamento de dados.' });

            const capturedError = vi.mocked(Sentry.captureException).mock.calls[0]?.[0] as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };
            expect(capturedError.code).toBe('99999');
            expect(capturedError.constraint).toBe('patients_cpf_check');
            expect(capturedError.detail).toBeUndefined();
            expect(capturedError.message).not.toContain('paciente@clinica.com');
            expect(capturedError.message).not.toContain('params:');
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('deve capturar erros desconhecidos, reportar no Sentry/Logger e devolver 500 generico', () => {
        const error = new Error('Falha catastrófica de memória');

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(Sentry.captureException).toHaveBeenCalledWith(error, expect.any(Object));
        expect(logger.error).toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(500);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'Ocorreu um erro interno no servidor. Nossa equipe já foi notificada.',
        });
    });

    it('🔒 LGPD: em produção, erros não tratados contendo params SQL ou cause devem ser sanitizados antes do Sentry e logger.error', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';

        try {
            const error = new Error('Failed query: select * from users where email = $1\nparams: sigiloso@clinica.com', {
                cause: new Error('inner detail with sigiloso@clinica.com'),
            });

            errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

            const capturedError = vi.mocked(Sentry.captureException).mock.calls[0]?.[0] as Error & { cause?: unknown };
            expect(capturedError.message).toContain('params: [REDACTED]');
            expect(capturedError.message).not.toContain('sigiloso@clinica.com');
            expect(capturedError.cause).toBeUndefined();
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('deve capturar um erro de Postgres com código NÃO mapeado, reportar ao Sentry e devolver 500 genérico', () => {
        const error = new Error('constraint desconhecida') as any;
        error.code = '99999'; // formato válido de código Postgres, mas ausente de KNOWN_POSTGRES_ERROR_CODES

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(logger.warn).toHaveBeenCalled();
        expect(Sentry.captureException).toHaveBeenCalledWith(error, expect.any(Object));
        expect(mockRes.status).toHaveBeenCalledWith(500);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'Erro interno no processamento de dados.',
        });
    });

    it('🔒 LGPD: não deve enviar req.body para o Sentry nem para o logger.error em ambiente de produção', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';
        mockReq.body = { email: 'paciente@clinica.com', cpf: '12345678900', notes: 'dados sensíveis' };

        try {
            const error = new Error('Falha inesperada em produção');
            errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

            expect(Sentry.captureException).toHaveBeenCalledWith(
                error,
                expect.objectContaining({
                    extra: expect.not.objectContaining({ body: expect.anything() }),
                }),
            );
            expect(logger.error).toHaveBeenCalledWith(expect.not.objectContaining({ body: expect.anything() }), 'Unhandled Server Error');
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('🔒 LGPD: não deve enviar err.detail de erro Postgres não mapeado para o Sentry em produção', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';

        try {
            const error = new Error('erro interno do postgres') as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };
            error.code = '99999';
            error.detail = 'Key (cpf)=(12345678900) caused failure';
            error.constraint = 'patients_cpf_check';

            errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

            const capturedError = vi.mocked(Sentry.captureException).mock.calls[0]?.[0] as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };

            expect(capturedError).toBeInstanceOf(Error);
            expect(capturedError.code).toBe('99999');
            expect(capturedError.constraint).toBe('patients_cpf_check');
            expect(capturedError.detail).toBeUndefined();
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('deve devolver 400 sem acionar Sentry nem logger.error para URIError (percent-encoding inválido na URL)', () => {
        const error = new URIError('Failed to decode param');

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'URL da requisição malformada.',
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });

    it.each([
        { status: 400, type: 'request.aborted', expectedMessage: 'Requisição malformada.' },
        { status: 415, type: 'encoding.unsupported', expectedMessage: 'Tipo ou codificação de conteúdo não suportado.' },
        { status: 405, type: 'method.not.allowed', expectedMessage: 'Método HTTP não permitido.' },
        { status: 418, type: 'teapot', expectedMessage: 'Requisição inválida.' },
    ])('deve devolver $status sem reportar ao Sentry nem logger.error para erros 4xx do Express/body-parser ($type)', ({ status, type, expectedMessage }) => {
        const error = new Error(type) as Error & { status?: number; type?: string };
        error.status = status;
        error.type = type;

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(mockRes.status).toHaveBeenCalledWith(status);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: expectedMessage,
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('deve mapear SQLSTATE 22001 (valor maior que o limite da coluna) para 400 sem enviar ao Sentry', () => {
        const error = new Error('value too long for type character varying(255)') as Error & { code?: string };
        error.code = '22001';

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(logger.warn).toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'Um dos valores enviados excede o tamanho máximo permitido.',
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('deve mapear SQLSTATE 22003 (valor numérico fora do intervalo) para 400 sem enviar ao Sentry', () => {
        const error = new Error('value out of range for type integer') as Error & { code?: string };
        error.code = '22003';

        errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

        expect(logger.warn).toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.json).toHaveBeenCalledWith({
            status: 'error',
            message: 'Um dos valores numéricos enviados está fora do intervalo permitido.',
        });
        expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('🔒 LGPD: não deve gravar err.detail no log de erros do Postgres em produção (evita vazar PII como e-mail duplicado)', () => {
        const originalEnv = env.NODE_ENV;
        (env as { NODE_ENV: string }).NODE_ENV = 'production';

        try {
            const error = new Error('duplicate key value violates unique constraint') as Error & {
                code?: string;
                detail?: string;
                constraint?: string;
            };
            error.code = '23505';
            error.detail = 'Key (email)=(paciente@clinica.com) already exists.';
            error.constraint = 'users_email_unique';

            errorHandler(error, mockReq as Request, mockRes as Response, nextFunction);

            expect(logger.warn).toHaveBeenCalledWith(
                {
                    code: '23505',
                    constraint: 'users_email_unique',
                },
                'Database Error',
            );
            expect(mockRes.status).toHaveBeenCalledWith(409);
        } finally {
            (env as { NODE_ENV: string }).NODE_ENV = originalEnv;
        }
    });

    it('LGPD: não deve enviar query string de req.originalUrl na tag route do Sentry nem no path do logger em erros 500', () => {
        const reqWithQuery = {
            ...mockReq,
            method: 'GET',
            originalUrl: '/api/users?search=joao@clinica.com&page=1',
            query: { search: 'joao@clinica.com', page: '1' },
        } as unknown as Request;

        errorHandler(new Error('Falha inesperada'), reqWithQuery, mockRes as Response, nextFunction);

        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: { route: '/api/users', method: 'GET' },
            }),
        );
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({
                path: '/api/users',
            }),
            'Unhandled Server Error',
        );
    });
});
