import { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { getRequestContext, setRequestContextActor } from '../../request-context';
import { requestContextMiddleware } from '../request-context-middleware';

function createMockReqRes(overrides: Partial<Request> = {}) {
    const req = {
        headers: {},
        ip: '192.168.1.10',
        socket: { remoteAddress: '127.0.0.1' },
        ...overrides,
    } as unknown as Request;

    const res = {
        setHeader: vi.fn(),
    } as unknown as Response;

    return { req, res };
}

describe('[UNIT TEST]: Middleware - requestContextMiddleware', () => {
    it('deve criar contexto com UUID, IP, User-Agent e devolver header X-Request-Id', () => {
        const { req, res } = createMockReqRes({
            headers: { 'user-agent': 'Mozilla/5.0 TestAgent' },
            ip: '203.0.113.5',
        });

        let capturedContext: ReturnType<typeof getRequestContext>;
        const next: NextFunction = () => {
            capturedContext = getRequestContext();
        };

        requestContextMiddleware(req, res, next);

        expect(capturedContext).toBeDefined();
        expect(capturedContext?.requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
        expect(capturedContext?.ipAddress).toBe('203.0.113.5');
        expect(capturedContext?.userAgent).toBe('Mozilla/5.0 TestAgent');
        expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', capturedContext?.requestId);
    });

    it('SEGURANÇA (inet): deve normalizar IP com porta/IPv4-mapped e descartar strings inválidas com fallback seguro', () => {
        const { req: reqPort, res: resPort } = createMockReqRes({
            ip: '203.0.113.5:54321',
        });
        let ipFromPort: string | null | undefined;
        requestContextMiddleware(reqPort, resPort, () => {
            ipFromPort = getRequestContext()?.ipAddress;
        });
        expect(ipFromPort).toBe('203.0.113.5');

        const { req: reqInvalid, res: resInvalid } = createMockReqRes({
            ip: 'spoofed-garbage',
            socket: { remoteAddress: 'also-invalid' } as Request['socket'],
        });
        let ipFromInvalid: string | null | undefined;
        requestContextMiddleware(reqInvalid, resInvalid, () => {
            ipFromInvalid = getRequestContext()?.ipAddress;
        });
        expect(ipFromInvalid).toBeNull();
    });

    it('deve reaproveitar x-request-id válido vindo do proxy reverso (Nginx)', () => {
        const { req, res } = createMockReqRes({
            headers: { 'x-request-id': 'nginx_req-12345678' },
        });

        let capturedId: string | undefined;
        requestContextMiddleware(req, res, () => {
            capturedId = getRequestContext()?.requestId;
        });

        expect(capturedId).toBe('nginx_req-12345678');
        expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', 'nginx_req-12345678');
    });

    it.each(['curto', 'invalido com espaco', 'bad<script>id', 'a'.repeat(65)])('deve ignorar x-request-id inválido (%s) e gerar um UUID seguro', (unsafeHeader) => {
        const { req, res } = createMockReqRes({
            headers: { 'x-request-id': unsafeHeader },
        });

        let capturedId: string | undefined;
        requestContextMiddleware(req, res, () => {
            capturedId = getRequestContext()?.requestId;
        });

        expect(capturedId).not.toBe(unsafeHeader);
        expect(capturedId).toMatch(/^[0-9a-f-]{36}$/i);
    });

    it('deve truncar user-agent acima de 512 caracteres para evitar inflar colunas de auditoria', () => {
        const hugeUserAgent = 'A'.repeat(2_000);
        const { req, res } = createMockReqRes({
            headers: { 'user-agent': hugeUserAgent },
        });

        let capturedUa: string | null | undefined;
        requestContextMiddleware(req, res, () => {
            capturedUa = getRequestContext()?.userAgent;
        });

        expect(capturedUa).toHaveLength(512);
    });

    it('deve permitir registrar actorId dentro do ciclo assíncrono sem vazar para fora', async () => {
        const { req, res } = createMockReqRes();
        let actorInsideAsync: string | undefined;

        await new Promise<void>((resolve) => {
            requestContextMiddleware(req, res, () => {
                setRequestContextActor('user-uuid-123');
                queueMicrotask(() => {
                    actorInsideAsync = getRequestContext()?.actorId;
                    resolve();
                });
            });
        });

        expect(actorInsideAsync).toBe('user-uuid-123');
        expect(getRequestContext()).toBeUndefined();
    });
});
