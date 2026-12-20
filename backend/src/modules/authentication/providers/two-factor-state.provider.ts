import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import { IRedisCache } from './authentication.provider';

export interface TwoFactorChallengeState {
    userId: string;
    rememberMe: boolean;
    createdAt: number;
    passwordFingerprint?: string;
}

export interface ReserveTwoFactorAttemptResult {
    attempts: number;
    locked: boolean;
    shouldSendAlert: boolean;
}

export interface LockTwoFactorUserResult {
    shouldSendAlert: boolean;
}

export interface ITwoFactorRedisClient extends IRedisCache {
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
    eval(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
}

export interface ITwoFactorStateProvider {
    savePendingSetup(userId: string, encryptedSecret: string, ttlSeconds: number): Promise<void>;
    getPendingSetup(userId: string): Promise<string | null>;
    deletePendingSetup(userId: string): Promise<void>;

    saveLoginChallenge(challengeTokenHash: string, state: TwoFactorChallengeState, ttlSeconds: number): Promise<void>;
    getLoginChallenge(challengeTokenHash: string): Promise<TwoFactorChallengeState | null>;
    incrementChallengeAttempts(challengeTokenHash: string, ttlSeconds: number): Promise<number>;
    consumeLoginChallenge(challengeTokenHash: string): Promise<boolean>;
    deleteLoginChallenge(challengeTokenHash: string): Promise<void>;

    /**
     * Marca atomicamente o time-step TOTP como utilizado (SET ... NX).
     * Retorna true se foi o primeiro uso, ou false se o código já foi consumido.
     * Opera fail-closed (503) caso o Redis esteja indisponível.
     */
    tryMarkTotpCounterUsed(userId: string, counter: number): Promise<boolean>;

    /**
     * Libera um contador TOTP previamente marcado quando a operação de banco
     * que dependia dele falhou e sofreu rollback.
     */
    releaseTotpCounterUsed(userId: string, counter: number): Promise<void>;

    /**
     * Reserva atomicamente uma tentativa de verificação 2FA para o usuário ANTES de testar o código.
     * - Se já bloqueado: retorna { attempts: -1, locked: true, shouldSendAlert: false }.
     * - Se ultrapassar maxFailures (ex.: rajada concorrente > 10): aplica lock e retorna locked: true.
     */
    reserveUserTwoFactorAttempt(userId: string, maxFailures: number, windowSeconds: number, lockSeconds: number): Promise<ReserveTwoFactorAttemptResult>;

    /**
     * Ativa explicitamente o bloqueio da conta quando a última tentativa permitida (ex.: 10ª) falha na verificação.
     */
    lockUserTwoFactor(userId: string, lockSeconds: number): Promise<LockTwoFactorUserResult>;
    resetUserTwoFactorFailures(userId: string): Promise<void>;
}

const ANTI_REPLAY_TTL_SECONDS = 120;

// INCR + EXPIRE atômicos com auto-cura caso a chave exista sem TTL (TTL == -1)
const ATOMIC_INCR_WITH_TTL_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 or redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return current
`;

// Reserva atômica de tentativa por userId: impede bypass por rajadas paralelas em múltiplos challenges
const ATOMIC_RESERVE_USER_2FA_ATTEMPT_SCRIPT = `
if redis.call('GET', KEYS[2]) == '1' then
    return {-1, 1, 0}
end
local current = redis.call('INCR', KEYS[1])
if current == 1 or redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
if current > tonumber(ARGV[1]) then
    redis.call('SET', KEYS[2], '1', 'EX', tonumber(ARGV[3]))
    local alertSet = redis.call('SET', KEYS[3], '1', 'EX', tonumber(ARGV[3]), 'NX')
    return {current, 1, alertSet and 1 or 0}
end
return {current, 0, 0}
`;

const ATOMIC_LOCK_USER_2FA_SCRIPT = `
redis.call('SET', KEYS[1], '1', 'EX', tonumber(ARGV[1]))
local alertSet = redis.call('SET', KEYS[2], '1', 'EX', tonumber(ARGV[1]), 'NX')
return alertSet and 1 or 0
`;

export class TwoFactorStateProvider implements ITwoFactorStateProvider {
    constructor(private readonly cache: ITwoFactorRedisClient) {}

    private setupKey(userId: string): string {
        return `2fa-setup:${userId}`;
    }

    private challengeKey(challengeTokenHash: string): string {
        return `2fa-challenge:${challengeTokenHash}`;
    }

    private challengeAttemptsKey(challengeTokenHash: string): string {
        return `2fa-challenge-attempts:${challengeTokenHash}`;
    }

    private replayKey(userId: string, counter: number): string {
        return `2fa-totp-used:${userId}:${counter}`;
    }

    private userFailuresKey(userId: string): string {
        return `2fa-user-failures:${userId}`;
    }

    private userLockKey(userId: string): string {
        return `2fa-user-lock:${userId}`;
    }

    private userLockAlertKey(userId: string): string {
        return `2fa-user-lock-alert:${userId}`;
    }

    async savePendingSetup(userId: string, encryptedSecret: string, ttlSeconds: number): Promise<void> {
        try {
            await this.cache.set(this.setupKey(userId), encryptedSecret, 'EX', ttlSeconds);
        } catch (error) {
            logger.error({ err: error, userId }, '[TwoFactorState] Falha ao salvar setup 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async getPendingSetup(userId: string): Promise<string | null> {
        try {
            return await this.cache.get(this.setupKey(userId));
        } catch (error) {
            logger.error({ err: error, userId }, '[TwoFactorState] Falha ao ler setup 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async deletePendingSetup(userId: string): Promise<void> {
        try {
            await this.cache.del(this.setupKey(userId));
        } catch (error) {
            logger.warn({ err: error, userId }, '[TwoFactorState] Falha ao remover setup 2FA no Redis');
        }
    }

    async saveLoginChallenge(challengeTokenHash: string, state: TwoFactorChallengeState, ttlSeconds: number): Promise<void> {
        try {
            await this.cache.set(this.challengeKey(challengeTokenHash), JSON.stringify(state), 'EX', ttlSeconds);
            await this.cache.del(this.challengeAttemptsKey(challengeTokenHash));
        } catch (error) {
            logger.error({ err: error, userId: state.userId }, '[TwoFactorState] Falha ao salvar challenge 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async getLoginChallenge(challengeTokenHash: string): Promise<TwoFactorChallengeState | null> {
        try {
            const raw = await this.cache.get(this.challengeKey(challengeTokenHash));
            if (!raw) return null;
            return JSON.parse(raw) as TwoFactorChallengeState;
        } catch (error) {
            logger.error({ err: error }, '[TwoFactorState] Falha ao ler challenge 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async incrementChallengeAttempts(challengeTokenHash: string, ttlSeconds: number): Promise<number> {
        try {
            const result = await this.cache.eval(ATOMIC_INCR_WITH_TTL_SCRIPT, 1, this.challengeAttemptsKey(challengeTokenHash), ttlSeconds);
            return Number(result);
        } catch (error) {
            logger.error({ err: error }, '[TwoFactorState] Falha ao incrementar tentativas de challenge 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async consumeLoginChallenge(challengeTokenHash: string): Promise<boolean> {
        try {
            const deleted = await this.cache.del(this.challengeKey(challengeTokenHash));
            await this.cache.del(this.challengeAttemptsKey(challengeTokenHash)).catch(() => undefined);
            return deleted > 0;
        } catch (error) {
            logger.error({ err: error }, '[TwoFactorState] Falha ao consumir challenge 2FA no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async deleteLoginChallenge(challengeTokenHash: string): Promise<void> {
        try {
            await Promise.all([this.cache.del(this.challengeKey(challengeTokenHash)), this.cache.del(this.challengeAttemptsKey(challengeTokenHash))]);
        } catch (error) {
            logger.warn({ err: error }, '[TwoFactorState] Falha ao remover challenge 2FA no Redis');
        }
    }

    async tryMarkTotpCounterUsed(userId: string, counter: number): Promise<boolean> {
        try {
            const result = await this.cache.set(this.replayKey(userId, counter), '1', 'EX', ANTI_REPLAY_TTL_SECONDS, 'NX');
            return result === 'OK';
        } catch (error) {
            logger.error({ err: error, userId }, '[TwoFactorState] Falha ao marcar anti-replay TOTP no Redis (fail-closed)');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async releaseTotpCounterUsed(userId: string, counter: number): Promise<void> {
        try {
            await this.cache.del(this.replayKey(userId, counter));
        } catch (error) {
            logger.warn({ err: error, userId }, '[TwoFactorState] Falha ao liberar contador anti-replay TOTP após rollback');
        }
    }

    async reserveUserTwoFactorAttempt(userId: string, maxFailures: number, windowSeconds: number, lockSeconds: number): Promise<ReserveTwoFactorAttemptResult> {
        try {
            const result = (await this.cache.eval(
                ATOMIC_RESERVE_USER_2FA_ATTEMPT_SCRIPT,
                3,
                this.userFailuresKey(userId),
                this.userLockKey(userId),
                this.userLockAlertKey(userId),
                maxFailures,
                windowSeconds,
                lockSeconds,
            )) as [number, number, number];

            return {
                attempts: Number(result[0]),
                locked: Number(result[1]) === 1,
                shouldSendAlert: Number(result[2]) === 1,
            };
        } catch (error) {
            logger.error({ err: error, userId }, '[TwoFactorState] Falha ao reservar tentativa 2FA da conta no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async lockUserTwoFactor(userId: string, lockSeconds: number): Promise<LockTwoFactorUserResult> {
        try {
            const alertSet = await this.cache.eval(ATOMIC_LOCK_USER_2FA_SCRIPT, 2, this.userLockKey(userId), this.userLockAlertKey(userId), lockSeconds);
            return { shouldSendAlert: Number(alertSet) === 1 };
        } catch (error) {
            logger.error({ err: error, userId }, '[TwoFactorState] Falha ao bloquear 2FA da conta no Redis');
            throw new AppError('Serviço de autenticação em dois fatores temporariamente indisponível. Tente novamente.', 503);
        }
    }

    async resetUserTwoFactorFailures(userId: string): Promise<void> {
        try {
            await Promise.all([this.cache.del(this.userFailuresKey(userId)), this.cache.del(this.userLockKey(userId))]);
        } catch (error) {
            logger.warn({ err: error, userId }, '[TwoFactorState] Falha ao limpar contador de falhas 2FA no Redis');
        }
    }
}
