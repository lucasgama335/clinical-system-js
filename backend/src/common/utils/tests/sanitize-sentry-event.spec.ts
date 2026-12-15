import { describe, expect, it } from 'vitest';
import { sanitizeSensitiveErrorText, sanitizeSentryEvent, sanitizeSentrySpan } from '../sanitize-sentry-event';

describe('[UNIT TEST]: Util - sanitizeSensitiveErrorText & sanitizeSentryEvent (Hardening Sentry / LGPD)', () => {
    it('deve remover cookies, body, query_string, query da URL e headers sensíveis preservando headers seguros', () => {
        const rawEvent = {
            event_id: 'evt-1',
            request: {
                method: 'POST',
                url: 'https://api.vertice.com.br/api/auth/login?token=segredo&email=paciente@clinica.com',
                query_string: 'token=segredo',
                cookies: { refreshToken: 'raw-rt-secret', trustedDevice: 'raw-td-secret' },
                data: { email: 'admin@vertice.com', password: 'SuperSecretPassword@123' },
                headers: {
                    Authorization: 'Bearer eyJhbGci...',
                    Cookie: 'refreshToken=raw-rt-secret',
                    'Set-Cookie': 'refreshToken=abc',
                    'X-Api-Key': 'key-123',
                    'user-agent': 'Mozilla/5.0',
                    'x-request-id': 'req-12345678',
                },
            },
        };

        const sanitized = sanitizeSentryEvent(rawEvent);

        expect(sanitized.request).toEqual({
            method: 'POST',
            url: 'https://api.vertice.com.br/api/auth/login',
            headers: {
                'user-agent': 'Mozilla/5.0',
                'x-request-id': 'req-12345678',
            },
        });
        expect(sanitized.request).not.toHaveProperty('cookies');
        expect(sanitized.request).not.toHaveProperty('data');
        expect(sanitized.request).not.toHaveProperty('query_string');
    });

    it('deve preservar o fragmento (#hash) da URL ao remover a query string em sanitizeSentryEvent', () => {
        const rawEvent = {
            event_id: 'evt-hash',
            request: {
                url: 'https://api.vertice.com.br/api/users?cpf=12345678900#details',
            },
        };

        const sanitized = sanitizeSentryEvent(rawEvent);

        expect(sanitized.request?.url).toBe('https://api.vertice.com.br/api/users#details');
    });

    it('deve retornar o evento intacto quando não houver propriedade request nem texto sensível', () => {
        const event = { event_id: 'evt-2', message: 'Worker error' };
        expect(sanitizeSentryEvent(event)).toEqual(event);
    });

    it('🔒 LGPD (DrizzleQueryError / Postgres / SMTP): deve redigir params SQL, Key(...)=... e e-mails em sanitizeSensitiveErrorText e event.exception/message', () => {
        const drizzleErrorMsg = 'Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: paciente@clinica.com,$argon2id$secret';
        expect(sanitizeSensitiveErrorText(drizzleErrorMsg)).toBe('Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: [REDACTED]');

        const pgDetailMsg = 'Key (email)=(paciente@clinica.com) already exists.';
        expect(sanitizeSensitiveErrorText(pgDetailMsg)).toBe('Key ([REDACTED])=([REDACTED]) already exists.');

        const smtpMsg = '550 5.1.1 <paciente@clinica.com>: Recipient address rejected';
        expect(sanitizeSensitiveErrorText(smtpMsg)).toBe('550 5.1.1 <[REDACTED_EMAIL]>: Recipient address rejected');

        const rawEvent = {
            event_id: 'evt-pii',
            message: 'Falha ao enviar para maria.silva@clinica.com.br',
            exception: {
                values: [
                    {
                        type: 'DrizzleQueryError',
                        value: drizzleErrorMsg,
                    },
                    {
                        type: 'DatabaseError',
                        value: pgDetailMsg,
                    },
                ],
            },
        };

        const sanitized = sanitizeSentryEvent(rawEvent);

        expect(sanitized.message).toBe('Falha ao enviar para [REDACTED_EMAIL]');
        expect(sanitized.exception?.values?.[0].value).not.toContain('paciente@clinica.com');
        expect(sanitized.exception?.values?.[0].value).not.toContain('$argon2id$secret');
        expect(sanitized.exception?.values?.[0].value).toContain('params: [REDACTED]');
        expect(sanitized.exception?.values?.[1].value).toBe('Key ([REDACTED])=([REDACTED]) already exists.');
    });
});

describe('[UNIT TEST]: Util - sanitizeSentrySpan (Spans Streaming & Clássicos / LGPD)', () => {
    it('deve sanitizar query strings em description/name, remover atributos sensíveis e limpar headers em span.data (formato clássico)', () => {
        const rawSpan = {
            span_id: 'span-1',
            op: 'http.server',
            description: 'GET /api/users?search=paciente@clinica.com&cpf=12345678900',
            name: 'GET https://api.vertice.com.br/api/users?token=secreto#section',
            data: {
                'url.full': 'https://api.vertice.com.br/api/users?search=paciente@clinica.com',
                'http.url': 'https://api.vertice.com.br/api/users?cpf=12345678900#top',
                'http.target': '/api/users?search=ana',
                'url.path': '/api/users?page=2',
                'url.query': 'search=paciente@clinica.com',
                'http.query': 'cpf=12345678900',
                'http.request.query': 'token=secreto',
                query_string: 'token=secreto',
                'http.request.body': '{"password":"123"}',
                'http.response.body': '{"accessToken":"jwt"}',
                cookie: 'refreshToken=secret',
                cookies: 'refreshToken=secret',
                'set-cookie': 'refreshToken=new-secret',
                'http.cookies': 'refreshToken=secret',
                authorization: 'Bearer jwt-secret',
                'proxy-authorization': 'Basic abc',
                'x-api-key': 'key-123',
                'http.request.header.authorization': 'Bearer jwt-secret',
                'http.request.header.cookie': 'refreshToken=secret',
                'http.request.header.x_api_key': 'key-123',
                'http.request.header.proxy_authorization': 'Basic abc',
                'http.response.header.set_cookie': 'refreshToken=new-secret',
                'http.request.header.user_agent': 'Mozilla/5.0',
                'http.request.header.x-request-id': 'req-12345678',
                'http.request.headers': {
                    Authorization: 'Bearer jwt-secret',
                    Cookie: 'refreshToken=secret',
                    'X-Api-Key': 'key-123',
                    'x-request-id': 'req-12345678',
                },
                'http.response.headers': {
                    'Set-Cookie': 'refreshToken=new-secret',
                    'content-type': 'application/json',
                },
                'http.response.status_code': 200,
                'http.method': 'GET',
            },
        };

        const sanitized = sanitizeSentrySpan(rawSpan);

        expect(sanitized.description).toBe('GET /api/users');
        expect(sanitized.name).toBe('GET https://api.vertice.com.br/api/users#section');
        expect(sanitized.data).toEqual({
            'url.full': 'https://api.vertice.com.br/api/users',
            'http.url': 'https://api.vertice.com.br/api/users#top',
            'http.target': '/api/users',
            'url.path': '/api/users',
            'http.request.header.user_agent': 'Mozilla/5.0',
            'http.request.header.x-request-id': 'req-12345678',
            'http.request.headers': {
                'x-request-id': 'req-12345678',
            },
            'http.response.headers': {
                'content-type': 'application/json',
            },
            'http.response.status_code': 200,
            'http.method': 'GET',
        });

        // Garante que o objeto original não foi mutado
        expect(rawSpan.description).toContain('cpf=12345678900');
        expect(rawSpan.data).toHaveProperty('url.query');
    });

    it('deve sanitizar envelopes { value, type } e remover atributos sensíveis em span.attributes (formato streaming do Sentry v11)', () => {
        const rawStreamingSpan = {
            span_id: 'span-stream-1',
            name: 'POST /api/auth/reset-password?token=eyJhbGciOiJIUzI1NiJ9',
            attributes: {
                'url.full': { value: 'https://api.vertice.com.br/api/auth/reset-password?token=secreto', type: 'string' },
                'http.target': { value: '/api/auth/reset-password?token=secreto#step2', type: 'string' },
                'url.query': { value: 'token=secreto', type: 'string' },
                'http.request.header.authorization': { value: 'Bearer secret', type: 'string' },
                'http.request.header.cookie': { value: 'refreshToken=secret', type: 'string' },
                'http.request.body': { value: '{"password":"NovaSenha@123"}', type: 'string' },
                'http.request.headers': 'valor-nao-objeto-invalido',
                'http.response.status_code': { value: 200, type: 'integer' },
                'sentry.op': { value: 'http.server', type: 'string' },
            },
        };

        const sanitized = sanitizeSentrySpan(rawStreamingSpan);

        expect(sanitized.name).toBe('POST /api/auth/reset-password');
        expect(sanitized.attributes).toEqual({
            'url.full': { value: 'https://api.vertice.com.br/api/auth/reset-password', type: 'string' },
            'http.target': { value: '/api/auth/reset-password#step2', type: 'string' },
            'http.response.status_code': { value: 200, type: 'integer' },
            'sentry.op': { value: 'http.server', type: 'string' },
        });
        expect(sanitized.attributes).not.toHaveProperty('url.query');
        expect(sanitized.attributes).not.toHaveProperty('http.request.header.authorization');
        expect(sanitized.attributes).not.toHaveProperty('http.request.header.cookie');
        expect(sanitized.attributes).not.toHaveProperty('http.request.body');
        expect(sanitized.attributes).not.toHaveProperty('http.request.headers');
    });

    it('deve preservar spans SQL/PostgreSQL que contenham operador "?" (ex: JSONB) e textos sem query string', () => {
        const sqlSpan = {
            span_id: 'span-db-1',
            op: 'db.sql.query',
            description: "SELECT id FROM audit_logs WHERE metadata ? 'changedFields'",
            name: "SELECT id FROM audit_logs WHERE metadata ? 'changedFields'",
            data: {
                'db.system': 'postgresql',
                'db.statement': "SELECT id FROM audit_logs WHERE metadata ? 'changedFields'",
            },
        };

        const sanitized = sanitizeSentrySpan(sqlSpan);

        expect(sanitized).toEqual(sqlSpan);
    });

    it('deve retornar cópia intacta quando o span não possuir description, name, data nem attributes', () => {
        const minimalSpan = { span_id: 'span-minimal', op: 'task' };

        const sanitized = sanitizeSentrySpan(minimalSpan);

        expect(sanitized).toEqual(minimalSpan);
        expect(sanitized).not.toBe(minimalSpan);
    });
});
