/* eslint-disable @typescript-eslint/no-explicit-any */
import { logger } from '@/common/utils/logger';
import { IRedisCache, IRedisPipeline, UserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { InMemoryRefreshTokensRepository } from '@/modules/authentication/tests/repositories/in-memory-refresh-tokens.repository';
import { InMemoryUsersRepository } from '@/modules/users/tests/repositories/in-memory-users.repository';
import { User } from '@/modules/users/types/users.types';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

class InMemoryRedisCache implements IRedisCache {
    private readonly store = new Map<string, string>();
    private readonly ttls = new Map<string, number>();

    public shouldThrowOnGet = false;
    public shouldThrowOnSet = false;
    public shouldThrowOnDel = false;
    public mgetCalls = 0;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrowOnGet) throw new Error('Redis indisponível (simulado)');
        return this.store.get(key) ?? null;
    }

    async mget(...keys: string[]): Promise<(string | null)[]> {
        this.mgetCalls += 1;
        if (this.shouldThrowOnGet) throw new Error('Redis indisponível (simulado)');
        return keys.map((key) => this.store.get(key) ?? null);
    }

    async set(key: string, value: string, _mode?: 'EX', seconds?: number, nx?: 'NX'): Promise<'OK' | null> {
        if (this.shouldThrowOnSet) throw new Error('Redis indisponível (simulado)');
        if (nx === 'NX' && this.store.has(key)) return null;
        this.store.set(key, value);
        if (seconds !== undefined) this.ttls.set(key, seconds);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        if (this.shouldThrowOnDel) throw new Error('Redis indisponível (simulado)');
        const existed = this.store.has(key);
        this.store.delete(key);
        this.ttls.delete(key);
        return existed ? 1 : 0;
    }

    public has(key: string): boolean {
        return this.store.has(key);
    }

    public getValue(key: string): string | undefined {
        return this.store.get(key);
    }

    public getTtl(key: string): number | undefined {
        return this.ttls.get(key);
    }

    public seed(key: string, value: string): void {
        this.store.set(key, value);
    }
}

class InMemoryRedisCacheWithPipeline extends InMemoryRedisCache {
    public pipelineExecCalls = 0;
    public pipelineOperationsCount = 0;
    public pipelineCommandError = false;
    public afterMget?: () => void;

    async mget(...keys: string[]): Promise<(string | null)[]> {
        const values = await super.mget(...keys);
        this.afterMget?.();
        return values;
    }

    pipeline(): IRedisPipeline {
        const queued: Array<() => Promise<unknown>> = [];
        return {
            set: (key: string, value: string, mode: 'EX', seconds: number, ...rest: ['NX'] | []) => {
                const nx = rest[0];
                if (nx) {
                    queued.push(() => this.set(key, value, mode, seconds, nx));
                    return;
                }
                queued.push(() => this.set(key, value, mode, seconds));
            },
            exec: async () => {
                this.pipelineExecCalls += 1;
                this.pipelineOperationsCount += queued.length;
                if (this.pipelineCommandError) {
                    return queued.map(() => [new Error('Redis command failed'), null]);
                }
                const results: Array<[Error | null, unknown]> = [];
                for (const op of queued) {
                    try {
                        results.push([null, await op()]);
                    } catch (error) {
                        results.push([error instanceof Error ? error : new Error(String(error)), null]);
                    }
                }
                return results;
            },
        };
    }
}

function buildUser(overrides: Partial<User> = {}): User {
    return {
        id: 'user-1',
        firstName: 'John',
        lastName: 'Doe',
        phone: null,
        birthDate: null,
        avatarUploadId: null,
        professionalCouncilType: null,
        professionalCouncilState: null,
        professionalCouncilNumber: null,
        professionalRqe: null,
        email: 'john@example.com',
        passwordHash: 'hash',
        isEmailConfirmed: true,
        isSuperUser: false,
        isActive: true,
        totpSecret: null,
        isTwoFactorEnabled: false,
        tokensRevokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastLoginAt: null,
        ...overrides,
    };
}

describe('[UNIT TEST]: UserSessionsRevocationProvider', () => {
    let userRepository: InMemoryUsersRepository;
    let refreshTokenRepository: InMemoryRefreshTokensRepository;
    let cache: InMemoryRedisCache;

    let service: UserSessionsRevocationProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        userRepository = new InMemoryUsersRepository();
        refreshTokenRepository = new InMemoryRefreshTokensRepository();
        cache = new InMemoryRedisCache();

        service = new UserSessionsRevocationProvider(userRepository, cache, refreshTokenRepository);
    });

    describe('[method]: #getSessionValidationState (Pipeline Consolidado MGET + SELECT Único)', () => {
        it('PERFORMANCE (cache hit): deve resolver todos os estados em 1 única chamada MGET sem consultar o PostgreSQL', async () => {
            const revokedAt = new Date('2026-06-01T12:00:00.000Z');
            cache.seed('tokens-revoked-at:user-1', revokedAt.getTime().toString());
            cache.seed('user-active:user-1', '1');
            cache.seed('user-email-confirmed:user-1', '1');
            cache.seed('session-revoked:sess-1', '0');

            const spyDbState = vi.spyOn(userRepository, 'getAuthSecurityState');
            const spySessionFind = vi.spyOn(refreshTokenRepository, 'findById');

            const state = await service.getSessionValidationState('user-1', 'sess-1');

            expect(state).toEqual({
                isActive: true,
                revokedAt,
                sessionRevoked: false,
                isEmailConfirmed: true,
            });
            expect(cache.mgetCalls).toBe(1);
            expect(spyDbState).not.toHaveBeenCalled();
            expect(spySessionFind).not.toHaveBeenCalled();
        });

        it('PERFORMANCE (MGET consolidado com consents): deve ler user-consents-compliant no mesmo MGET quando consentsFingerprint for configurado', async () => {
            const fingerprint = 'data_processing@1.0.0|privacy_policy@1.0.0|terms_of_service@1.0.0';
            const serviceWithConsents = new UserSessionsRevocationProvider(userRepository, cache, refreshTokenRepository, fingerprint);

            cache.seed('tokens-revoked-at:user-1', 'null');
            cache.seed('user-active:user-1', '1');
            cache.seed('user-email-confirmed:user-1', '1');
            cache.seed('session-revoked:sess-1', '0');
            cache.seed(`user-consents-compliant:user-1:${fingerprint}`, '1');

            const compliantState = await serviceWithConsents.getSessionValidationState('user-1', 'sess-1');
            expect(compliantState).toEqual({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
                isConsentsCompliant: true,
            });
            expect(cache.mgetCalls).toBe(1);

            cache.seed(`user-consents-compliant:user-1:${fingerprint}`, '0');
            const nonCompliantState = await serviceWithConsents.getSessionValidationState('user-1', 'sess-1');
            expect(nonCompliantState.isConsentsCompliant).toBe(false);

            await cache.del(`user-consents-compliant:user-1:${fingerprint}`);
            const missConsentsState = await serviceWithConsents.getSessionValidationState('user-1', 'sess-1');
            expect(missConsentsState.isConsentsCompliant).toBeUndefined();
        });

        it('PERFORMANCE (short-circuit): quando user-active="0" no Redis (conta excluída/suspensa), deve retornar isActive=false sem consultar PostgreSQL e preservando o TTL de 3600s', async () => {
            const revokedAt = new Date('2026-12-14T10:00:00.000Z');
            await service.markUserRevokedInCache('deleted-user-1', revokedAt);

            const spyDbState = vi.spyOn(userRepository, 'getAuthSecurityState');
            const spySessionFind = vi.spyOn(refreshTokenRepository, 'findById');
            const spyCacheSet = vi.spyOn(cache, 'set');

            const state = await service.getSessionValidationState('deleted-user-1', 'sess-qualquer');

            expect(state).toEqual({
                isActive: false,
                revokedAt,
                sessionRevoked: false,
                isEmailConfirmed: undefined,
            });
            expect(cache.mgetCalls).toBe(1);
            expect(spyDbState).not.toHaveBeenCalled();
            expect(spySessionFind).not.toHaveBeenCalled();
            expect(spyCacheSet).not.toHaveBeenCalled();
            expect(cache.getTtl('user-active:deleted-user-1')).toBe(3600);
            expect(cache.getTtl('tokens-revoked-at:deleted-user-1')).toBe(3600);
        });

        it('PERFORMANCE (cache miss + pipeline): deve popular todas as chaves de usuário e sessão em 1 único pipeline().exec() usando NX quando o cliente suportar', async () => {
            const pipelinedCache = new InMemoryRedisCacheWithPipeline();
            const pipelinedService = new UserSessionsRevocationProvider(userRepository, pipelinedCache, refreshTokenRepository);
            const pipelineSpy = vi.spyOn(pipelinedCache, 'pipeline');

            const user = await userRepository.create(buildUser({ isActive: true, isEmailConfirmed: true }) as any);
            const sessionId = await refreshTokenRepository.create(user.id, 'hashed-sess', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);

            const state = await pipelinedService.getSessionValidationState(user.id, sessionId);

            expect(state).toEqual({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            });
            expect(pipelineSpy).toHaveBeenCalledTimes(1);
            expect(pipelinedCache.pipelineExecCalls).toBe(1);
            expect(pipelinedCache.pipelineOperationsCount).toBe(4);
            expect(pipelinedCache.getValue(`user-active:${user.id}`)).toMatch(/^1:\d+$/);
            expect(pipelinedCache.getTtl(`user-active:${user.id}`)).toBe(60);
            expect(pipelinedCache.getValue(`tokens-revoked-at:${user.id}`)).toBe('null');
            expect(pipelinedCache.getValue(`user-email-confirmed:${user.id}`)).toBe('1');
            expect(pipelinedCache.getValue(`session-revoked:${sessionId}`)).toBe('0');
        });

        it('CONCORRÊNCIA: snapshot NX não sobrescreve invalidação/atualização concorrente ocorrida durante o SELECT', async () => {
            const pipelinedCache = new InMemoryRedisCacheWithPipeline();
            const pipelinedService = new UserSessionsRevocationProvider(userRepository, pipelinedCache, refreshTokenRepository);
            const user = await userRepository.create(buildUser({ isActive: true, isEmailConfirmed: true }) as any);
            pipelinedCache.afterMget = () => {
                pipelinedCache.seed(`user-active:${user.id}`, '0');
            };

            const state = await pipelinedService.getSessionValidationState(user.id);

            expect(state.isActive).toBe(true);
            expect(pipelinedCache.getValue(`user-active:${user.id}`)).toBe('0');
            expect(pipelinedCache.getValue(`user-email-confirmed:${user.id}`)).toBe('1');
        });

        it('PERFORMANCE (cache miss): deve consultar o banco apenas 1 vez via getAuthSecurityState, popular todas as chaves e reutilizar na próxima chamada', async () => {
            const user = await userRepository.create(buildUser({ isActive: true, isEmailConfirmed: false }) as any);
            const sessionId = await refreshTokenRepository.create(user.id, 'hashed-sess', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);

            const spyDbState = vi.spyOn(userRepository, 'getAuthSecurityState');

            const first = await service.getSessionValidationState(user.id, sessionId);
            expect(first).toEqual({
                isActive: true,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: false,
            });
            expect(spyDbState).toHaveBeenCalledTimes(1);
            expect(cache.getValue(`user-active:${user.id}`)).toMatch(/^1:\d+$/);
            expect(cache.getValue(`tokens-revoked-at:${user.id}`)).toBe('null');
            expect(cache.getValue(`user-email-confirmed:${user.id}`)).toBe('0');
            expect(cache.getValue(`session-revoked:${sessionId}`)).toBe('0');

            // 2ª chamada vem 100% do cache (sem novo SELECT no PostgreSQL)
            const second = await service.getSessionValidationState(user.id, sessionId);
            expect(second).toEqual(first);
            expect(spyDbState).toHaveBeenCalledTimes(1);
        });

        it('PIPELINE: deve cair para escrita individual quando o pipeline retorna erro de comando sem lançar exceção', async () => {
            const pipelinedCache = new InMemoryRedisCacheWithPipeline();
            pipelinedCache.pipelineCommandError = true;
            const pipelinedService = new UserSessionsRevocationProvider(userRepository, pipelinedCache, refreshTokenRepository);
            const user = await userRepository.create(buildUser({ isActive: true, isEmailConfirmed: true }) as any);

            const state = await pipelinedService.getSessionValidationState(user.id);

            expect(state.isActive).toBe(true);
            expect(pipelinedCache.pipelineExecCalls).toBe(1);
            expect(pipelinedCache.getValue(`user-active:${user.id}`)).toMatch(/^1:\d+$/);
            expect(pipelinedCache.getValue(`tokens-revoked-at:${user.id}`)).toBe('null');
            expect(pipelinedCache.getValue(`user-email-confirmed:${user.id}`)).toBe('1');
        });

        it('FAIL-OPEN: quando o Redis falhar no MGET, deve cair no SELECT consolidado do PostgreSQL sem quebrar a requisição', async () => {
            const user = await userRepository.create(buildUser({ isActive: false, isEmailConfirmed: true }) as any);
            cache.shouldThrowOnGet = true;
            cache.shouldThrowOnSet = true;

            const state = await service.getSessionValidationState(user.id);

            expect(state).toEqual({
                isActive: false,
                revokedAt: null,
                sessionRevoked: false,
                isEmailConfirmed: true,
            });
        });
    });

    describe('[method]: #getRevokedAt', () => {
        it('deve retornar do cache (cache hit) sem consultar o repositório, convertendo o timestamp de volta pra Date', async () => {
            const revokedDate = new Date('2026-03-10T12:00:00.000Z');
            cache.seed('tokens-revoked-at:user-1', revokedDate.getTime().toString());
            const spyRepo = vi.spyOn(userRepository, 'getTokensRevokedAt');

            const result = await service.getRevokedAt('user-1');

            expect(result).toEqual(revokedDate);
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('deve retornar null quando o cache tem a string literal "null" (usuário nunca revogado)', async () => {
            cache.seed('tokens-revoked-at:user-1', 'null');
            const spyRepo = vi.spyOn(userRepository, 'getTokensRevokedAt');

            const result = await service.getRevokedAt('user-1');

            expect(result).toBeNull();
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('deve consultar o repositório e gravar no cache com TTL de 60s e NX quando houver cache miss', async () => {
            const revokedDate = new Date('2026-03-10T12:00:00.000Z');
            const user = buildUser({ id: 'user-1', tokensRevokedAt: revokedDate });
            await userRepository.create({ ...user, passwordHash: user.passwordHash } as any);
            vi.spyOn(userRepository, 'getTokensRevokedAt').mockResolvedValue(revokedDate);
            const setSpy = vi.spyOn(cache, 'set');

            const result = await service.getRevokedAt('user-1');

            expect(result).toEqual(revokedDate);
            expect(cache.has('tokens-revoked-at:user-1')).toBe(true);
            expect(setSpy).toHaveBeenCalledWith('tokens-revoked-at:user-1', revokedDate.getTime().toString(), 'EX', 60, 'NX');
        });

        it('deve gravar "null" no cache (não a ausência da chave) quando o usuário nunca teve sessões revogadas', async () => {
            vi.spyOn(userRepository, 'getTokensRevokedAt').mockResolvedValue(null);

            const result = await service.getRevokedAt('user-1');

            expect(result).toBeNull();
            expect(cache.has('tokens-revoked-at:user-1')).toBe(true);
        });

        it('deve cair para o repositório (fail-open) quando o Redis falha na leitura', async () => {
            const revokedDate = new Date('2026-03-10T12:00:00.000Z');
            vi.spyOn(userRepository, 'getTokensRevokedAt').mockResolvedValue(revokedDate);
            cache.shouldThrowOnGet = true;

            await expect(service.getRevokedAt('user-1')).resolves.toEqual(revokedDate);
        });

        it('não deve lançar erro (fail-open) quando o Redis falha ao gravar no cache', async () => {
            const revokedDate = new Date('2026-03-10T12:00:00.000Z');
            vi.spyOn(userRepository, 'getTokensRevokedAt').mockResolvedValue(revokedDate);
            cache.shouldThrowOnSet = true;

            await expect(service.getRevokedAt('user-1')).resolves.toEqual(revokedDate);
        });
    });

    describe('[method]: #invalidateRevokedAtCache & Observabilidade de Falha', () => {
        it('deve apagar a chave tokens-revoked-at do Redis sem tocar no banco', async () => {
            cache.seed('tokens-revoked-at:user-1', '123456');
            const spySetRevoked = vi.spyOn(userRepository, 'setTokensRevokedAt');

            await service.invalidateRevokedAtCache('user-1');

            expect(cache.has('tokens-revoked-at:user-1')).toBe(false);
            expect(spySetRevoked).not.toHaveBeenCalled();
        });

        it('RESILIÊNCIA: deve retentar em falha transitória do Redis sem acionar logger.error nem Sentry', async () => {
            cache.seed('tokens-revoked-at:user-1', '123456');
            const originalDel = cache.del.bind(cache);
            const delSpy = vi.spyOn(cache, 'del').mockRejectedValueOnce(new Error('Transient Redis blip')).mockImplementationOnce(originalDel);

            await service.invalidateRevokedAtCache('user-1');

            expect(delSpy).toHaveBeenCalledTimes(2);
            expect(cache.has('tokens-revoked-at:user-1')).toBe(false);
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });

        it('OBSERVABILIDADE: deve logar erro e alertar Sentry com throttle de 60s quando a invalidação falhar mesmo após retentativas', async () => {
            cache.shouldThrowOnDel = true;

            await service.invalidateRevokedAtCache('user-1');
            await service.invalidateRevokedAtCache('user-2');

            expect(logger.error).toHaveBeenCalledTimes(2);
            expect(Sentry.captureException).toHaveBeenCalledTimes(1);
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({
                    tags: {
                        component: 'session-revocation-cache',
                        operation: 'invalidate-revoked-at',
                        stage: 'inline',
                        security_cache_failure: 'true',
                    },
                }),
            );
        });
    });

    describe('[method]: #markTokensRevokedInCache', () => {
        it('SEGURANÇA: deve sobrescrever ativamente tokens-revoked-at por 3600s sem alterar user-active', async () => {
            cache.seed('user-active:user-1', '1');
            cache.seed('tokens-revoked-at:user-1', 'null');
            const revokedAt = new Date('2026-12-15T12:00:00.000Z');

            await service.markTokensRevokedInCache('user-1', revokedAt);

            expect(cache.getValue('tokens-revoked-at:user-1')).toBe(revokedAt.getTime().toString());
            expect(cache.getTtl('tokens-revoked-at:user-1')).toBe(3600);
            expect(cache.getValue('user-active:user-1')).toBe('1');
        });

        it('SEGURANÇA: deve usar script Lua monotônico quando eval estiver disponível', async () => {
            const revokedAt = new Date('2026-12-15T12:00:00.000Z');
            const evalMock = vi.fn().mockResolvedValue(1);
            (cache as IRedisCache).eval = evalMock;
            const setSpy = vi.spyOn(cache, 'set');

            await service.markTokensRevokedInCache('user-1', revokedAt);

            expect(evalMock).toHaveBeenCalledWith(
                expect.stringContaining("redis.call('GET', KEYS[1])"),
                1,
                'tokens-revoked-at:user-1',
                revokedAt.getTime().toString(),
                3600,
            );
            expect(setSpy).not.toHaveBeenCalled();
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('OBSERVABILIDADE: deve retentar 1 vez e alertar logger/Sentry em falha persistente do Redis', async () => {
            cache.shouldThrowOnSet = true;

            await expect(service.markTokensRevokedInCache('user-1', new Date())).resolves.toBeUndefined();

            expect(logger.error).toHaveBeenCalledTimes(1);
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.any(Error),
                expect.objectContaining({
                    tags: {
                        component: 'session-revocation-cache',
                        operation: 'mark-tokens-revoked',
                        stage: 'inline',
                        security_cache_failure: 'true',
                    },
                }),
            );
        });
    });

    describe('[method]: #markUserRevokedInCache', () => {
        it('deve gravar tokens-revoked-at no Redis com TTL de 3600s e permitir que getRevokedAt bloqueie usuário já excluído do banco', async () => {
            const deletedAt = new Date('2026-12-13T00:00:00.000Z');
            const spyRepo = vi.spyOn(userRepository, 'getTokensRevokedAt').mockResolvedValue(null);

            await service.markUserRevokedInCache('deleted-user-1', deletedAt);

            expect(cache.has('tokens-revoked-at:deleted-user-1')).toBe(true);
            expect(cache.getTtl('tokens-revoked-at:deleted-user-1')).toBe(3600);
            await expect(service.getRevokedAt('deleted-user-1')).resolves.toEqual(deletedAt);
            expect(spyRepo).not.toHaveBeenCalled();
        });

        it('não deve lançar erro (fail-open) quando o Redis falha ao gravar a revogação pós-exclusão', async () => {
            cache.shouldThrowOnSet = true;

            await expect(service.markUserRevokedInCache('deleted-user-1')).resolves.toBeUndefined();
            expect(logger.error).toHaveBeenCalled();
        });

        it('deve usar script Lua único (2 chaves) e cair para escrita individual se eval falhar', async () => {
            const revokedAt = new Date('2026-12-16T10:00:00.000Z');
            const evalMock = vi.fn().mockRejectedValueOnce(new Error('SCRIPT indisponível')).mockResolvedValueOnce(1);
            (cache as IRedisCache).eval = evalMock;

            await service.markUserRevokedInCache('user-eval-fallback', revokedAt);

            expect(evalMock).toHaveBeenNthCalledWith(
                1,
                expect.stringContaining("redis.call('SET', KEYS[2], '0:' .. ARGV[1]"),
                2,
                'tokens-revoked-at:user-eval-fallback',
                'user-active:user-eval-fallback',
                revokedAt.getTime().toString(),
                3600,
            );
            expect(evalMock).toHaveBeenNthCalledWith(2, expect.any(String), 1, 'tokens-revoked-at:user-eval-fallback', revokedAt.getTime().toString(), 3600);
            expect(cache.getValue('user-active:user-eval-fallback')).toBe(`0:${revokedAt.getTime()}`);
            expect(cache.getTtl('user-active:user-eval-fallback')).toBe(3600);
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('deve preferir o script Lua atômico quando eval tiver sucesso', async () => {
            const revokedAt = new Date('2026-12-16T11:00:00.000Z');
            const evalMock = vi.fn().mockResolvedValue(1);
            (cache as IRedisCache).eval = evalMock;
            const setSpy = vi.spyOn(cache, 'set');

            await service.markUserRevokedInCache('user-eval-ok', revokedAt);

            expect(evalMock).toHaveBeenCalledTimes(1);
            expect(setSpy).not.toHaveBeenCalled();
        });

        it('PENDÊNCIA: quando a escrita falha e fica pendente, getRevokedAt ignora o cache obsoleto e consulta o banco', async () => {
            const revokedAt = new Date('2026-12-16T12:00:00.000Z');
            const user = await userRepository.create(buildUser({ tokensRevokedAt: revokedAt }) as any);
            cache.seed(`tokens-revoked-at:${user.id}`, 'null');
            cache.seed(`user-active:${user.id}`, '0:1');
            cache.shouldThrowOnSet = true;

            vi.useFakeTimers();
            try {
                const pending = service.markUserRevokedInCache(user.id, revokedAt);
                await vi.advanceTimersByTimeAsync(600);
                await pending;
                expect(logger.error).toHaveBeenCalled();

                cache.shouldThrowOnSet = false;
                await expect(service.getRevokedAt(user.id)).resolves.toEqual(revokedAt);
                await expect(service.isUserActive(user.id)).resolves.toBe(true);
                // Valores antigos permanecem no Redis até a reconciliação, mas não são usados
                expect(cache.getValue(`tokens-revoked-at:${user.id}`)).toBe('null');
                expect(cache.getValue(`user-active:${user.id}`)).toBe('0:1');
            } finally {
                vi.useRealTimers();
            }
        });
    });

    describe('[method]: #revokeAllTokens', () => {
        it('deve persistir o momento da revogação no banco de dados', async () => {
            const spySetRevoked = vi.spyOn(userRepository, 'setTokensRevokedAt');

            await service.revokeAllTokens('user-1');

            expect(spySetRevoked).toHaveBeenCalledWith('user-1', expect.any(Date));
        });

        it('SEGURANÇA: deve gravar ativamente o timestamp de revogação no Redis por 3600s para refletir a revogação imediatamente', async () => {
            cache.seed('tokens-revoked-at:user-1', 'null');

            await service.revokeAllTokens('user-1');

            expect(cache.getValue('tokens-revoked-at:user-1')).not.toBe('null');
            expect(Number(cache.getValue('tokens-revoked-at:user-1'))).toBeGreaterThan(0);
            expect(cache.getTtl('tokens-revoked-at:user-1')).toBe(3600);
        });

        it('não deve lançar erro (fail-open) quando o Redis falha ao gravar o corte — a revogação no banco já é o suficiente e o erro é logado', async () => {
            cache.shouldThrowOnSet = true;
            const spySetRevoked = vi.spyOn(userRepository, 'setTokensRevokedAt');

            await expect(service.revokeAllTokens('user-1')).resolves.toBeUndefined();
            expect(spySetRevoked).toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalled();
        });
    });

    describe('[methods]: #revokeSession & #isSessionRevoked', () => {
        it('deve marcar uma sessão específica como revogada no Redis e detectá-la em isSessionRevoked', async () => {
            await service.revokeSession('session-123');

            await expect(service.isSessionRevoked('session-123')).resolves.toBe(true);
        });

        it('deve fazer fallback para o repositório de refresh tokens caso o Redis esteja fora do ar', async () => {
            const sessionId = await refreshTokenRepository.create('user-1', 'hashed-1', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            await refreshTokenRepository.revokeToken(sessionId, undefined, true);

            cache.shouldThrowOnGet = true;
            await expect(service.isSessionRevoked(sessionId)).resolves.toBe(true);
        });

        it('deve detectar sessão como revogada no fallback do banco após revokeAllTokensByUser (expiresAt expirado imediatamente)', async () => {
            const sessionId = await refreshTokenRepository.create('user-1', 'hashed-global', new Date(Date.now() + 60_000), '127.0.0.1', null, null, null, null, null);
            await refreshTokenRepository.revokeAllTokensByUser('user-1');

            cache.shouldThrowOnGet = true;
            await expect(service.isSessionRevoked(sessionId)).resolves.toBe(true);
        });
    });
});
