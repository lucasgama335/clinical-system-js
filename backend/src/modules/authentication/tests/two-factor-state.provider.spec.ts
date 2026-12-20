import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ITwoFactorRedisClient, TwoFactorStateProvider } from '../providers/two-factor-state.provider';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
    },
}));

class InMemoryTwoFactorRedis implements ITwoFactorRedisClient {
    public store = new Map<string, string>();
    public ttls = new Map<string, number>();
    public shouldThrow = false;

    async get(key: string): Promise<string | null> {
        if (this.shouldThrow) throw new Error('Redis indisponível (simulado)');
        return this.store.get(key) ?? null;
    }

    async set(key: string, value: string, _mode: 'EX', seconds: number, nx?: 'NX'): Promise<'OK' | null> {
        if (this.shouldThrow) throw new Error('Redis indisponível (simulado)');
        if (nx === 'NX' && this.store.has(key)) {
            return null;
        }
        this.store.set(key, value);
        this.ttls.set(key, seconds);
        return 'OK';
    }

    async del(key: string): Promise<number> {
        if (this.shouldThrow) throw new Error('Redis indisponível (simulado)');
        const existed = this.store.delete(key);
        this.ttls.delete(key);
        return existed ? 1 : 0;
    }

    async eval(_script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown> {
        if (this.shouldThrow) throw new Error('Redis indisponível (simulado)');

        // 1. ATOMIC_INCR_WITH_TTL_SCRIPT
        if (numkeys === 1) {
            const [key, ttlSeconds] = args as [string, number];
            const current = Number(this.store.get(key) ?? '0') + 1;
            this.store.set(key, String(current));
            if (current === 1 || !this.ttls.has(key) || this.ttls.get(key) === -1) {
                this.ttls.set(key, Number(ttlSeconds));
            }
            return current;
        }

        // 2. ATOMIC_LOCK_USER_2FA_SCRIPT
        if (numkeys === 2) {
            const [lockKey, alertKey, lockSeconds] = args as [string, string, number];
            this.store.set(lockKey, '1');
            this.ttls.set(lockKey, Number(lockSeconds));
            const alertSet = !this.store.has(alertKey);
            if (alertSet) {
                this.store.set(alertKey, '1');
                this.ttls.set(alertKey, Number(lockSeconds));
            }
            return alertSet ? 1 : 0;
        }

        // 3. ATOMIC_RESERVE_USER_2FA_ATTEMPT_SCRIPT
        if (numkeys === 3) {
            const [failuresKey, lockKey, alertKey, maxFailures, windowSeconds, lockSeconds] = args as [string, string, string, number, number, number];

            if (this.store.get(lockKey) === '1') {
                return [-1, 1, 0];
            }

            const current = Number(this.store.get(failuresKey) ?? '0') + 1;
            this.store.set(failuresKey, String(current));
            if (current === 1 || !this.ttls.has(failuresKey) || this.ttls.get(failuresKey) === -1) {
                this.ttls.set(failuresKey, Number(windowSeconds));
            }

            if (current > Number(maxFailures)) {
                this.store.set(lockKey, '1');
                this.ttls.set(lockKey, Number(lockSeconds));
                const alertSet = !this.store.has(alertKey);
                if (alertSet) {
                    this.store.set(alertKey, '1');
                    this.ttls.set(alertKey, Number(lockSeconds));
                }
                return [current, 1, alertSet ? 1 : 0];
            }

            return [current, 0, 0];
        }

        throw new Error(`Script Lua não mapeado no mock (numkeys=${numkeys})`);
    }
}

describe('[UNIT TEST]: TwoFactorStateProvider', () => {
    let cache: InMemoryTwoFactorRedis;
    let provider: TwoFactorStateProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        cache = new InMemoryTwoFactorRedis();
        provider = new TwoFactorStateProvider(cache);
    });

    it('deve salvar, recuperar e remover pending setup no Redis', async () => {
        await provider.savePendingSetup('user-1', 'enc-secret', 600);
        expect(await provider.getPendingSetup('user-1')).toBe('enc-secret');
        expect(cache.ttls.get('2fa-setup:user-1')).toBe(600);

        await provider.deletePendingSetup('user-1');
        expect(await provider.getPendingSetup('user-1')).toBeNull();
    });

    it('deve incrementar tentativas atomicamente, definir TTL na 1ª tentativa (com auto-cura para TTL -1) e consumir o challenge apenas uma vez', async () => {
        await provider.saveLoginChallenge('challenge-hash-1', { userId: 'user-1', rememberMe: true, createdAt: Date.now() }, 300);

        expect(await provider.incrementChallengeAttempts('challenge-hash-1', 300)).toBe(1);
        expect(cache.ttls.get('2fa-challenge-attempts:challenge-hash-1')).toBe(300);

        // Simula chave legada sem TTL (TTL == -1) e garante auto-cura no script Lua
        cache.ttls.set('2fa-challenge-attempts:challenge-hash-1', -1);
        expect(await provider.incrementChallengeAttempts('challenge-hash-1', 300)).toBe(2);
        expect(cache.ttls.get('2fa-challenge-attempts:challenge-hash-1')).toBe(300);

        expect(await provider.consumeLoginChallenge('challenge-hash-1')).toBe(true);
        expect(await provider.consumeLoginChallenge('challenge-hash-1')).toBe(false);
        expect(await provider.getLoginChallenge('challenge-hash-1')).toBeNull();
    });

    it('deve impedir reuso do mesmo time-step TOTP (anti-replay), liberar em rollback e operar fail-closed (503) se o Redis cair', async () => {
        expect(await provider.tryMarkTotpCounterUsed('user-1', 123456)).toBe(true);
        expect(await provider.tryMarkTotpCounterUsed('user-1', 123456)).toBe(false);

        await provider.releaseTotpCounterUsed('user-1', 123456);
        expect(await provider.tryMarkTotpCounterUsed('user-1', 123456)).toBe(true);

        cache.shouldThrow = true;
        await expect(provider.tryMarkTotpCounterUsed('user-1', 999999)).rejects.toMatchObject({ statusCode: 503 });
    });

    it('deve reservar tentativas por userId atomicamente, bloquear ao ultrapassar maxFailures e deduplicar o alerta', async () => {
        for (let i = 1; i <= 3; i++) {
            expect(await provider.reserveUserTwoFactorAttempt('user-1', 3, 1800, 1800)).toEqual({
                attempts: i,
                locked: false,
                shouldSendAlert: false,
            });
        }
        expect(cache.ttls.get('2fa-user-failures:user-1')).toBe(1800);

        // 4ª tentativa ultrapassa o limite: ativa lock e dispara alerta uma única vez
        expect(await provider.reserveUserTwoFactorAttempt('user-1', 3, 1800, 1800)).toEqual({
            attempts: 4,
            locked: true,
            shouldSendAlert: true,
        });

        // Tentativas subsequentes enquanto bloqueado não reenviam alerta
        expect(await provider.reserveUserTwoFactorAttempt('user-1', 3, 1800, 1800)).toEqual({
            attempts: -1,
            locked: true,
            shouldSendAlert: false,
        });

        // Reset no sucesso libera o usuário novamente
        await provider.resetUserTwoFactorFailures('user-1');
        expect(await provider.reserveUserTwoFactorAttempt('user-1', 3, 1800, 1800)).toEqual({
            attempts: 1,
            locked: false,
            shouldSendAlert: false,
        });
    });

    it('lockUserTwoFactor deve travar a conta com TTL e deduplicar alerta via NX', async () => {
        expect(await provider.lockUserTwoFactor('user-2', 1800)).toEqual({ shouldSendAlert: true });
        expect(await provider.lockUserTwoFactor('user-2', 1800)).toEqual({ shouldSendAlert: false });
        expect(cache.ttls.get('2fa-user-lock:user-2')).toBe(1800);
    });

    it('FAIL-CLOSED: deve lançar AppError 503 quando o Redis falhar nas operações críticas de 2FA', async () => {
        cache.shouldThrow = true;

        await expect(provider.savePendingSetup('user-1', 'enc', 600)).rejects.toMatchObject({ statusCode: 503 });
        await expect(provider.getPendingSetup('user-1')).rejects.toMatchObject({ statusCode: 503 });
        await expect(provider.incrementChallengeAttempts('hash-1', 300)).rejects.toMatchObject({ statusCode: 503 });
        await expect(provider.tryMarkTotpCounterUsed('user-1', 123456)).rejects.toMatchObject({ statusCode: 503 });
        await expect(provider.reserveUserTwoFactorAttempt('user-1', 10, 1800, 1800)).rejects.toMatchObject({ statusCode: 503 });
        await expect(provider.lockUserTwoFactor('user-1', 1800)).rejects.toMatchObject({ statusCode: 503 });
    });
});
