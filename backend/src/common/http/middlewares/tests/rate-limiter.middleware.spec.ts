import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { createAuthRateLimiterAdapter } from '@/modules/authentication/authentication.limiters';
import * as Sentry from '@sentry/node';
import express from 'express';
import type { Options } from 'express-rate-limit';
import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundedMemoryStore, createRateLimiterFactory, getAccountKey, getIpAccountKey, IRedisCaller } from '../rate-limiter.middleware';

// O logger real (pino) e o Sentry não precisam rodar nos testes
vi.mock('@/common/utils/logger', () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

describe('[UNIT TEST]: BoundedMemoryStore (Proteção anti-OOM no fallback em memória)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('SEGURANÇA (anti-OOM): deve respeitar o teto mínimo de 100 chaves despejando entradas LRU mais antigas', () => {
        const store = new BoundedMemoryStore(100);
        store.init({ windowMs: 60_000 } as Options);

        try {
            // Insere 100 chaves distintas (key-0 .. key-99)
            for (let i = 0; i < 100; i++) {
                expect(store.increment(`key-${i}`).totalHits).toBe(1);
            }

            // Acessa key-0 novamente para promovê-la no LRU (agora key-1 é a mais antiga)
            expect(store.increment('key-0').totalHits).toBe(2);

            // Insere 1 nova chave -> deve despejar key-1, mantendo key-0 intacta
            expect(store.increment('key-100').totalHits).toBe(1);

            // key-0 ainda deve estar no store (próximo hit = 3), enquanto key-1 foi despejada (reinicia em 1)
            expect(store.increment('key-0').totalHits).toBe(3);
            expect(store.increment('key-1').totalHits).toBe(1);
        } finally {
            store.shutdown();
        }
    });

    it('deve decrementar sem negativar, expirar entradas após windowMs e limpar estado em resetKey/resetAll', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));

        const store = new BoundedMemoryStore(100);
        store.init({ windowMs: 10_000 } as Options);

        try {
            expect(store.increment('ip-1').totalHits).toBe(1);
            expect(store.increment('ip-1').totalHits).toBe(2);

            store.decrement('ip-1');
            expect(store.increment('ip-1').totalHits).toBe(2);

            store.resetKey('ip-1');
            expect(store.increment('ip-1').totalHits).toBe(1);

            vi.advanceTimersByTime(10_001);
            expect(store.increment('ip-1').totalHits).toBe(1);

            store.resetAll();
            expect(store.increment('ip-1').totalHits).toBe(1);
        } finally {
            store.shutdown();
        }
    });

    it('deve consultar o contador com get sem incrementar e retornar undefined após expirar ou resetar', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));

        const store = new BoundedMemoryStore(100);
        store.init({ windowMs: 10_000 } as Options);

        try {
            expect(store.get('key-get')).toBeUndefined();

            expect(store.increment('key-get').totalHits).toBe(1);
            expect(store.increment('key-get').totalHits).toBe(2);
            expect(store.get('key-get')?.totalHits).toBe(2);
            // Consultar não deve incrementar o contador
            expect(store.get('key-get')?.totalHits).toBe(2);

            store.resetKey('key-get');
            expect(store.get('key-get')).toBeUndefined();

            store.increment('key-get');
            vi.advanceTimersByTime(10_001);
            expect(store.get('key-get')).toBeUndefined();
        } finally {
            store.shutdown();
        }
    });
});

describe('[UNIT TEST]: RateLimiterFactory & AuthRateLimiterAdapter', () => {
    let shouldFail = false;
    let fakeRedis: IRedisCaller;

    beforeEach(() => {
        shouldFail = false;
        vi.clearAllMocks();
        fakeRedis = {
            call: vi.fn(async () => {
                if (shouldFail) {
                    throw new Error('Redis indisponível (simulado)');
                }
                return 'OK';
            }),
        };
    });

    it('deve resolver resetLoginLimits sem lançar erro quando o Redis está saudável', async () => {
        const createRateLimiter = createRateLimiterFactory(fakeRedis);
        const loginIpEmailLimiter = createRateLimiter({
            scope: 'ipEmail',
            windowMs: 60_000,
            max: 5,
            prefix: 'rl:auth:ip-email:login:',
            skipSuccessfulRequests: true,
        });
        const authRateLimiter = createAuthRateLimiterAdapter(loginIpEmailLimiter);

        await expect(authRateLimiter.resetLoginLimits('203.0.113.10', 'user@example.com')).resolves.toBeUndefined();
    });

    it('deve resolver sem lançar erro mesmo quando o Redis está indisponível (fail-open no reset)', async () => {
        shouldFail = true;
        const createRateLimiter = createRateLimiterFactory(fakeRedis);
        const loginIpEmailLimiter = createRateLimiter({
            scope: 'ipEmail',
            windowMs: 60_000,
            max: 5,
            prefix: 'rl:auth:ip-email:login:',
            skipSuccessfulRequests: true,
        });
        const authRateLimiter = createAuthRateLimiterAdapter(loginIpEmailLimiter);

        await expect(authRateLimiter.resetLoginLimits('203.0.113.10', 'user@example.com')).resolves.toBeUndefined();
    });

    it('deve compor IP + SHA-256 do e-mail normalizado (trim + lowercase) ao resetar a chave no Redis', async () => {
        const createRateLimiter = createRateLimiterFactory(fakeRedis);
        const loginIpEmailLimiter = createRateLimiter({
            scope: 'ipEmail',
            windowMs: 60_000,
            max: 5,
            prefix: 'rl:auth:ip-email:login:',
            skipSuccessfulRequests: true,
        });
        const spyResetKey = vi.spyOn(loginIpEmailLimiter, 'resetKey');
        const authRateLimiter = createAuthRateLimiterAdapter(loginIpEmailLimiter);

        await authRateLimiter.resetLoginLimits('203.0.113.10', '  USER@Example.COM  ');

        expect(spyResetKey).toHaveBeenCalledWith(`203.0.113.10:${hashToken('user@example.com')}`);
    });

    it('deve resolver para "<ip>:unknown" quando o e-mail vier vazio ou só espaços (não trava o fluxo de login)', async () => {
        const createRateLimiter = createRateLimiterFactory(fakeRedis);
        const loginIpEmailLimiter = createRateLimiter({
            scope: 'ipEmail',
            windowMs: 60_000,
            max: 5,
            prefix: 'rl:auth:ip-email:login:',
            skipSuccessfulRequests: true,
        });
        const spyResetKey = vi.spyOn(loginIpEmailLimiter, 'resetKey');
        const authRateLimiter = createAuthRateLimiterAdapter(loginIpEmailLimiter);

        await expect(authRateLimiter.resetLoginLimits('203.0.113.10', '   ')).resolves.toBeUndefined();
        expect(spyResetKey).toHaveBeenCalledWith('203.0.113.10:unknown');
    });

    it('SEGURANÇA / LGPD: getAccountKey e getIpAccountKey devem normalizar IPv6 (/56) e gerar chave sem PII mesmo para payloads de 50 KB', () => {
        const hugeEmail = `${'a'.repeat(50_000)}@example.com`;
        const keyFromHuge = getAccountKey(hugeEmail);
        const keyFromMixedCase = getAccountKey('  USER@Example.COM  ');
        const keyFromLower = getAccountKey('user@example.com');

        expect(keyFromHuge).toMatch(/^[a-f0-9]{64}$/);
        expect(keyFromHuge.length).toBe(64);
        expect(keyFromMixedCase).toBe(keyFromLower);
        expect(keyFromMixedCase).not.toContain('user@example.com');

        // Dois endereços IPv6 no mesmo bloco /56 devem colapsar para a mesma chave (evita bypass por rotação de sufixo)
        const ipv6KeyA = getIpAccountKey('2001:db8:abcd:0012::1', 'USER@Example.com');
        const ipv6KeyB = getIpAccountKey('2001:db8:abcd:0012::9999', 'user@example.com');
        expect(ipv6KeyA).toBe(ipv6KeyB);
        expect(ipv6KeyA).not.toContain('user@example.com');
        expect(getIpAccountKey('   ', 'user@example.com')).toBe(`unknown:${keyFromLower}`);
    });

    it('LAZY CONNECT (status: "wait"): não deve chamar client.call no construtor do RedisStore e deve carregar o script na 1ª requisição via NOSCRIPT', async () => {
        let noscriptErrorsThrown = 0;
        let scriptLoadCalls = 0;
        const loadedScripts = new Map<string, string>();
        const hitsByKey = new Map<string, number>();

        const lazyRedis: IRedisCaller = {
            status: 'wait',
            call: vi.fn(async (command: string, ...args: string[]) => {
                if (lazyRedis.status !== 'ready') {
                    throw new Error('Conexão prematura disparada antes do bootstrap()');
                }

                const cmd = command.toUpperCase();
                if (cmd === 'SCRIPT' && args[0]?.toUpperCase() === 'LOAD') {
                    const scriptBody = args[1];
                    const sha = crypto.createHash('sha1').update(scriptBody).digest('hex');
                    loadedScripts.set(sha, scriptBody);
                    scriptLoadCalls += 1;
                    return sha;
                }

                if (cmd === 'EVALSHA') {
                    const sha = args[0]?.toLowerCase();
                    if (!sha || !loadedScripts.has(sha)) {
                        noscriptErrorsThrown += 1;
                        throw new Error('NOSCRIPT No matching script. Please use EVAL.');
                    }
                    const key = args[2];
                    const nextHits = (hitsByKey.get(key) ?? 0) + 1;
                    hitsByKey.set(key, nextHits);
                    return [nextHits, 60_000];
                }

                return 'OK';
            }),
        };

        // Instancia o limiter enquanto o Redis ainda está em status 'wait' (momento do import)
        const createRateLimiter = createRateLimiterFactory(lazyRedis);
        const limiter = createRateLimiter({
            scope: 'ip',
            windowMs: 60_000,
            max: 2,
            prefix: 'rl:test:lazy-wait:',
            name: 'lazy-wait-test',
        });

        // Aguarda um ciclo do event loop para garantir que nenhuma chamada assíncrona vazou do construtor
        await new Promise((resolve) => setImmediate(resolve));
        expect(lazyRedis.call).not.toHaveBeenCalled();

        const miniApp = express();
        miniApp.get('/ping', limiter.middleware, (_req, res) => res.status(200).json({ ok: true }));
        miniApp.use(errorHandler);

        const server = miniApp.listen(0);
        try {
            // Simula o bootstrap() concluindo a conexão com o Redis
            lazyRedis.status = 'ready';

            // 1ª requisição: recebe NOSCRIPT, dispara SCRIPT LOAD uma vez e repete EVALSHA com sucesso
            const first = await request(server).get('/ping');
            expect(first.status).toBe(200);
            expect(noscriptErrorsThrown).toBe(1);
            expect(scriptLoadCalls).toBe(1);
            expect(loadedScripts.size).toBe(1);

            // 2ª requisição: usa o script já carregado (sem novo NOSCRIPT nem SCRIPT LOAD)
            const second = await request(server).get('/ping');
            expect(second.status).toBe(200);
            expect(noscriptErrorsThrown).toBe(1);
            expect(scriptLoadCalls).toBe(1);

            // 3ª requisição: estoura o limite de max=2 diretamente no Redis
            const third = await request(server).get('/ping');
            expect(third.status).toBe(429);
            expect(logger.warn).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('NOSCRIPT: deve recarregar o script Lua automaticamente após boot offline (lazyConnect) e após restart do Redis sem acionar fail-open nem Sentry', async () => {
        let isOnline = false;
        let noscriptErrorsThrown = 0;
        let successfulScriptLoads = 0;
        const loadedScripts = new Map<string, string>();
        const hitsByKey = new Map<string, number>();

        const statefulRedis: IRedisCaller = {
            call: vi.fn(async (command: string, ...args: string[]) => {
                if (!isOnline) {
                    throw new Error('Connection is closed.');
                }

                const cmd = command.toUpperCase();
                if (cmd === 'SCRIPT' && args[0]?.toUpperCase() === 'LOAD') {
                    const scriptBody = args[1];
                    const sha = crypto.createHash('sha1').update(scriptBody).digest('hex');
                    loadedScripts.set(sha, scriptBody);
                    successfulScriptLoads += 1;
                    return sha;
                }

                if (cmd === 'EVALSHA') {
                    const sha = args[0]?.toLowerCase();
                    if (!sha || !loadedScripts.has(sha)) {
                        noscriptErrorsThrown += 1;
                        throw new Error('NOSCRIPT No matching script. Please use EVAL.');
                    }
                    const key = args[2];
                    const nextHits = (hitsByKey.get(key) ?? 0) + 1;
                    hitsByKey.set(key, nextHits);
                    return [nextHits, 60_000];
                }

                if (cmd === 'DEL') {
                    hitsByKey.delete(args[0]);
                    return 1;
                }

                return 'OK';
            }),
        };

        // 1. Cria o limiter com o Redis ainda offline (simula import em composition-root com lazyConnect: true)
        const createRateLimiter = createRateLimiterFactory(statefulRedis);
        const limiter = createRateLimiter({
            scope: 'ip',
            windowMs: 60_000,
            max: 2,
            prefix: 'rl:test:noscript:',
            name: 'noscript-recovery-test',
        });

        const miniApp = express();
        miniApp.get('/ping', limiter.middleware, (_req, res) => res.status(200).json({ ok: true }));
        miniApp.use(errorHandler);

        const server = miniApp.listen(0);
        try {
            // 2. Redis conecta no bootstrap()
            isOnline = true;

            const first = await request(server).get('/ping');
            expect(first.status).toBe(200);
            expect(loadedScripts.size).toBeGreaterThanOrEqual(1);

            // 3. Simula restart do Redis (perde scripts Lua em memória, mas mantém dados/contadores)
            loadedScripts.clear();

            const second = await request(server).get('/ping');
            expect(second.status).toBe(200);
            expect(noscriptErrorsThrown).toBeGreaterThanOrEqual(1);
            expect(successfulScriptLoads).toBeGreaterThanOrEqual(2);
            expect(loadedScripts.size).toBeGreaterThanOrEqual(1);

            // 4. 3ª requisição deve estourar o limite de max=2 diretamente no Redis (sem cair no fallback em memória)
            const third = await request(server).get('/ping');
            expect(third.status).toBe(429);
            expect(third.body).toEqual({
                status: 'error',
                message: 'Muitas tentativas excedidas a partir deste IP. Tente novamente mais tarde.',
            });

            // Nenhuma queda real para o fallback em memória deve ter sido registrada
            expect(logger.warn).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('deve continuar acionando fallback em memória (fail-open) e reportando ao Sentry quando o Redis falhar por erro de rede real (não-NOSCRIPT)', async () => {
        const offlineRedis: IRedisCaller = {
            call: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
        };

        const createRateLimiter = createRateLimiterFactory(offlineRedis);
        const limiter = createRateLimiter({
            scope: 'ip',
            windowMs: 60_000,
            max: 1,
            prefix: 'rl:test:offline:',
            name: 'offline-fallback-test',
        });

        const miniApp = express();
        miniApp.get('/ping', limiter.middleware, (_req, res) => res.status(200).json({ ok: true }));
        miniApp.use(errorHandler);

        const server = miniApp.listen(0);
        try {
            const first = await request(server).get('/ping');
            const blocked = await request(server).get('/ping');

            expect(first.status).toBe(200);
            expect(blocked.status).toBe(429);
            expect(logger.warn).toHaveBeenCalled();
            expect(Sentry.captureException).toHaveBeenCalledTimes(1);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('NAT (skipSuccessfulRequests): não deve contabilizar logins bem-sucedidos (200) no limite por IP, bloqueando apenas falhas (401)', async () => {
        const offlineRedis: IRedisCaller = {
            call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        };
        const createRateLimiter = createRateLimiterFactory(offlineRedis);
        const loginIpLimiter = createRateLimiter({
            scope: 'ip',
            windowMs: 60_000,
            max: 2,
            prefix: 'rl:test:skip-success:',
            name: 'skip-success-test',
            skipSuccessfulRequests: true,
        });

        const miniApp = express();
        miniApp.use(express.json());
        miniApp.post('/login', loginIpLimiter.middleware, (req, res) => {
            if (req.body.ok) return res.status(200).json({ ok: true });
            return res.status(401).json({ status: 'error' });
        });
        miniApp.use(errorHandler);

        const server = miniApp.listen(0);
        try {
            // 5 logins bem-sucedidos do mesmo IP (escritório atrás de NAT) não estouram max=2
            for (let i = 0; i < 5; i++) {
                const res = await request(server).post('/login').send({ ok: true });
                expect(res.status).toBe(200);
            }

            // 2 falhas consecutivas esgotam o limite e a 3ª tentativa toma 429
            expect((await request(server).post('/login').send({ ok: false })).status).toBe(401);
            expect((await request(server).post('/login').send({ ok: false })).status).toBe(401);
            expect((await request(server).post('/login').send({ ok: false })).status).toBe(429);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('getStatus consulta o contador no Redis sem incrementar e normaliza chave inexistente como null', async () => {
        const loadedScripts = new Map<string, string>();
        const hitsByKey = new Map<string, number>();
        const statefulRedis: IRedisCaller = {
            call: vi.fn(async (command: string, ...args: string[]) => {
                const cmd = command.toUpperCase();
                if (cmd === 'SCRIPT' && args[0]?.toUpperCase() === 'LOAD') {
                    const scriptBody = args[1];
                    const sha = crypto.createHash('sha1').update(scriptBody).digest('hex');
                    loadedScripts.set(sha, scriptBody);
                    return sha;
                }
                if (cmd === 'EVALSHA') {
                    const scriptBody = loadedScripts.get(args[0]?.toLowerCase() ?? '') ?? '';
                    const key = args[2];
                    if (scriptBody.includes('redis.call("INCR"')) {
                        const nextHits = (hitsByKey.get(key) ?? 0) + 1;
                        hitsByKey.set(key, nextHits);
                        return [nextHits, 60_000];
                    }
                    if (scriptBody.includes('redis.call("GET"')) {
                        const totalHits = hitsByKey.get(key);
                        return [totalHits ?? null, totalHits ? 60_000 : -2];
                    }
                    throw new Error(`Script inesperado: ${scriptBody}`);
                }
                return 'OK';
            }),
        };

        const createRateLimiter = createRateLimiterFactory(statefulRedis);
        const limiter = createRateLimiter({
            scope: 'userId',
            windowMs: 60_000,
            max: 3,
            prefix: 'rl:test:status:',
            name: 'status-redis-test',
        });

        const miniApp = express();
        miniApp.use((req, _res, next) => {
            req.user = { id: 'user-status' } as express.Request['user'];
            next();
        });
        miniApp.get('/ping', limiter.middleware, (_req, res) => res.status(200).json({ ok: true }));
        miniApp.use(errorHandler);
        const server = miniApp.listen(0);

        try {
            expect(await limiter.getStatus('user-status')).toBeNull();

            expect((await request(server).get('/ping')).status).toBe(200);
            const firstStatus = await limiter.getStatus('user-status');
            expect(firstStatus?.totalHits).toBe(1);
            expect(firstStatus?.resetTime).toBeInstanceOf(Date);

            // Consultar o status não deve incrementar o contador
            expect((await limiter.getStatus('user-status'))?.totalHits).toBe(1);
            expect(await limiter.getStatus('outro-usuario')).toBeNull();
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('getStatus usa o contador em memória quando o Redis está indisponível', async () => {
        const offlineRedis: IRedisCaller = {
            call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        };
        const createRateLimiter = createRateLimiterFactory(offlineRedis);
        const limiter = createRateLimiter({
            scope: 'userId',
            windowMs: 60_000,
            max: 5,
            prefix: 'rl:test:status-fallback:',
            name: 'status-fallback-test',
        });

        const miniApp = express();
        miniApp.use((req, _res, next) => {
            req.user = { id: 'user-fallback' } as express.Request['user'];
            next();
        });
        miniApp.get('/ping', limiter.middleware, (_req, res) => res.status(200).json({ ok: true }));
        miniApp.use(errorHandler);
        const server = miniApp.listen(0);

        try {
            expect(await limiter.getStatus('user-fallback')).toBeNull();

            expect((await request(server).get('/ping')).status).toBe(200);
            expect((await limiter.getStatus('user-fallback'))?.totalHits).toBe(1);

            expect((await request(server).get('/ping')).status).toBe(200);
            expect((await limiter.getStatus('user-fallback'))?.totalHits).toBe(2);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });

    it('ANTI-LOCKOUT (ipEmail antes de email): atacante em um IP não bloqueia login legítimo da vítima em outro IP, mas teto global por e-mail barra ataque distribuído', async () => {
        const offlineRedis: IRedisCaller = {
            call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        };
        const createRateLimiter = createRateLimiterFactory(offlineRedis);
        const loginIpEmailLimiter = createRateLimiter({
            scope: 'ipEmail',
            windowMs: 60_000,
            max: 2,
            prefix: 'rl:test:ip-email:',
            name: 'ip-email-test',
            skipSuccessfulRequests: true,
        });
        const loginEmailLimiter = createRateLimiter({
            scope: 'email',
            windowMs: 60_000,
            max: 4,
            prefix: 'rl:test:email-global:',
            name: 'email-global-test',
            skipSuccessfulRequests: true,
        });

        const miniApp = express();
        miniApp.set('trust proxy', 1);
        miniApp.use(express.json());
        miniApp.post('/login', loginIpEmailLimiter.middleware, loginEmailLimiter.middleware, (req, res) => {
            if (req.body.ok) return res.status(200).json({ ok: true });
            return res.status(401).json({ status: 'error' });
        });
        miniApp.use(errorHandler);

        const server = miniApp.listen(0);
        try {
            const victimEmail = 'vitima@clinica.com';

            // 1. Atacante A erra 2x (401) e a partir da 3ª já é barrado no loginIpEmail (429) sem queimar o teto global
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.10').send({ email: victimEmail, ok: false })).status).toBe(401);
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.10').send({ email: victimEmail, ok: false })).status).toBe(401);
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.10').send({ email: victimEmail, ok: false })).status).toBe(429);
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.10').send({ email: victimEmail, ok: false })).status).toBe(429);

            // 2. Vítima em outro IP continua autenticando normalmente (200) e não consome o contador de falhas
            expect((await request(server).post('/login').set('X-Forwarded-For', '203.0.113.20').send({ email: victimEmail, ok: true })).status).toBe(200);
            expect((await request(server).post('/login').set('X-Forwarded-For', '203.0.113.20').send({ email: victimEmail, ok: true })).status).toBe(200);

            // 3. Ataque distribuído: Atacante B consome mais 2 falhas (total global = 4); Atacante C bate no teto global de loginEmail (429)
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.11').send({ email: victimEmail, ok: false })).status).toBe(401);
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.11').send({ email: victimEmail, ok: false })).status).toBe(401);
            expect((await request(server).post('/login').set('X-Forwarded-For', '198.51.100.12').send({ email: victimEmail, ok: false })).status).toBe(429);
        } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
        }
    });
});
