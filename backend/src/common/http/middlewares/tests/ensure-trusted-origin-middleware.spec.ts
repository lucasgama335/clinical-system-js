/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureTrustedOriginMiddleware } from '../ensure-trusted-origin-middleware';

describe('[UNIT TEST]: Middleware - Ensure Trusted Origin (CSRF)', () => {
    const FRONTEND_URL = 'http://localhost:3000';
    let middleware: ReturnType<typeof ensureTrustedOriginMiddleware>;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: any;

    beforeEach(() => {
        middleware = ensureTrustedOriginMiddleware(FRONTEND_URL);
        mockReq = {
            method: 'POST',
            headers: {},
            cookies: {},
        };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve permitir métodos seguros (GET, HEAD, OPTIONS) sem exigir cabeçalho Origin', () => {
        mockReq.method = 'GET';
        mockReq.headers = { origin: 'https://evil.example' };

        middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve permitir POST quando Origin coincide exatamente com FRONTEND_URL', () => {
        mockReq.headers = {
            origin: 'http://localhost:3000',
            'sec-fetch-site': 'cross-site',
        };

        middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve aceitar múltiplas origens confiáveis (Origin e Referer) e bloquear origens semelhantes ou fora da lista', () => {
        const multiOriginMiddleware = ensureTrustedOriginMiddleware(['http://localhost:3000', 'http://192.168.18.10:3000/']);

        mockReq.headers = { origin: 'http://localhost:3000' };
        multiOriginMiddleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledTimes(1);

        mockReq.headers = { origin: 'http://192.168.18.10:3000' };
        multiOriginMiddleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledTimes(2);

        mockReq.headers = { referer: 'http://192.168.18.10:3000/login' };
        multiOriginMiddleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledTimes(3);

        // Tentativas de bypass (prefixo parecido, porta diferente, IP vizinho, protocolo não-HTTP)
        for (const untrustedOrigin of [
            'http://192.168.18.10:3000.evil.com',
            'http://192.168.18.10:3001',
            'http://192.168.18.11:3000',
            'file:///etc/passwd',
            'javascript:alert(1)',
            'null',
        ]) {
            mockReq.headers = { origin: untrustedOrigin };
            expect(() => multiOriginMiddleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
                expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
            );
        }

        expect(nextFunction).toHaveBeenCalledTimes(3);
    });

    it('deve lançar erro na inicialização quando a lista de origens estiver vazia ou contiver origem inválida/não-HTTP(S)', () => {
        expect(() => ensureTrustedOriginMiddleware([])).toThrow('Pelo menos uma origem confiável deve ser configurada.');
        expect(() => ensureTrustedOriginMiddleware('')).toThrow();
        expect(() => ensureTrustedOriginMiddleware(['*'])).toThrow();
        expect(() => ensureTrustedOriginMiddleware(['http://localhost:3000', 'ftp://files.local'])).toThrow();
        expect(() => ensureTrustedOriginMiddleware(['http://localhost:3000', 'javascript:alert(1)'])).toThrow();
    });

    it('deve bloquear com AppError 403 quando Origin pertence a outro domínio ou é "null" (iframe sandboxed)', () => {
        mockReq.headers = { origin: 'https://evil.example' };
        expect(() => middleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
            expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
        );

        mockReq.headers = { origin: 'null' };
        expect(() => middleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
            expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
        );
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve validar pelo Referer quando Origin estiver ausente', () => {
        mockReq.headers = { referer: 'http://localhost:3000/login?redirect=/app' };
        middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledOnce();

        const nextBlocked = vi.fn();
        mockReq.headers = { referer: 'https://phishing.example/attack.html' };
        expect(() => middleware(mockReq as Request, mockRes as Response, nextBlocked)).toThrowError(expect.objectContaining({ statusCode: 403 }));
        expect(nextBlocked).not.toHaveBeenCalled();
    });

    it('deve bloquear com 403 quando Origin e Referer forem omitidos mas Sec-Fetch-Site indicar cross-site', () => {
        mockReq.headers = { 'sec-fetch-site': 'cross-site' };

        expect(() => middleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
            expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
        );
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve permitir quando Sec-Fetch-Site for same-origin sem exigir cabeçalhos extras', () => {
        mockReq.headers = { 'sec-fetch-site': 'same-origin' };

        middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('SEGURANÇA: deve bloquear Sec-Fetch-Site same-site sem Origin/Referer quando não houver prova de chamada programática', () => {
        mockReq.headers = {
            'sec-fetch-site': 'same-site',
            'content-type': 'application/x-www-form-urlencoded',
        };

        expect(() => middleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
            expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
        );
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve permitir Sec-Fetch-Site same-site sem Origin/Referer quando houver X-Requested-With ou Content-Type JSON', () => {
        mockReq.headers = {
            'sec-fetch-site': 'same-site',
            'x-requested-with': 'XMLHttpRequest',
        };
        middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledTimes(1);

        mockReq.headers = {
            'sec-fetch-site': 'same-site',
            'content-type': 'application/json',
        };
        middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextFunction).toHaveBeenCalledTimes(2);
    });

    it('deve bloquear POST com cookies de autenticação sem Origin/Referer/Sec-Fetch-Site quando parecer submissão HTML form simples', () => {
        mockReq.cookies = { refreshToken: 'cookie-rt' };
        mockReq.headers = { 'content-type': 'application/x-www-form-urlencoded' };

        expect(() => middleware(mockReq as Request, mockRes as Response, nextFunction)).toThrowError(
            expect.objectContaining({ statusCode: 403, message: 'Origem da requisição não autorizada.' }),
        );
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve permitir clientes não-browser com cookie quando enviarem X-Requested-With, Authorization ou Content-Type JSON', () => {
        mockReq.cookies = { refreshToken: 'cookie-rt' };
        mockReq.headers = { 'x-requested-with': 'XMLHttpRequest' };

        middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
    });
});
