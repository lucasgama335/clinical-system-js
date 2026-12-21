export interface DelayRangeSeconds {
    minSeconds: number;
    maxSeconds: number;
}

export interface PacingParams {
    minDelaySeconds: number;
    maxDelaySeconds: number;
    batchPauseEveryMin: number;
    batchPauseEveryMax: number;
    batchPauseMinutesMin: number;
    batchPauseMinutesMax: number;
}

type RandomFn = () => number;

function randomIntInclusive(min: number, max: number, rng: RandomFn): number {
    const safeMin = Math.ceil(Math.min(min, max));
    const safeMax = Math.floor(Math.max(min, max));
    if (safeMin === safeMax) {
        return safeMin;
    }
    // Distribuição triangular (soma de dois uniformes) para não criar intervalos com padrão detectável
    const triangular = (rng() + rng()) / 2;
    return Math.round(safeMin + triangular * (safeMax - safeMin));
}

/** Intervalo em ms entre dois envios, aleatório entre min e max (sem padrão uniforme). */
export function pickSendDelayMs(range: DelayRangeSeconds, rng: RandomFn = Math.random): number {
    return randomIntInclusive(range.minSeconds, range.maxSeconds, rng) * 1000;
}

/** Quantidade de mensagens antes de uma pausa de lote (sorteada a cada lote). */
export function pickBatchSize(params: Pick<PacingParams, 'batchPauseEveryMin' | 'batchPauseEveryMax'>, rng: RandomFn = Math.random): number {
    return randomIntInclusive(params.batchPauseEveryMin, params.batchPauseEveryMax, rng);
}

/** Duração da pausa de lote em ms. */
export function pickBatchPauseMs(params: Pick<PacingParams, 'batchPauseMinutesMin' | 'batchPauseMinutesMax'>, rng: RandomFn = Math.random): number {
    return randomIntInclusive(params.batchPauseMinutesMin, params.batchPauseMinutesMax, rng) * 60_000;
}

/** Tempo de "digitando..." proporcional ao tamanho do texto (2 a 5 segundos). */
export function pickTypingMs(textLength: number, rng: RandomFn = Math.random): number {
    const perChar = 45;
    const raw = Math.min(5000, Math.max(2000, textLength * perChar));
    const jitter = Math.floor(rng() * 400);
    return Math.min(5000, raw + jitter);
}
