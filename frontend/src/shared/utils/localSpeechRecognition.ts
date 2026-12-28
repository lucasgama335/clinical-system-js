import {
    getSpeechRecognitionConstructor,
    type OnDeviceSpeechOptions,
    type OnDeviceSpeechQuality,
    type SpeechRecognitionConstructorLike,
    type SpeechRecognitionErrorEventLike,
    type SpeechRecognitionLike,
    type SpeechRecognitionResultEventLike,
} from '@/shared/types/webSpeech';

export type LocalSpeechCapability = 'checking' | 'ready' | 'unsupported';

export type LocalSpeechStatus = 'idle' | 'preparing' | 'listening' | 'stopping';

export type LocalSpeechErrorCode =
    | 'permission-denied'
    | 'no-microphone'
    | 'language-pack-unavailable'
    | 'install-timeout'
    | 'generic';

const DEFAULT_LANG = 'pt-BR';
const DEFAULT_QUALITY = 'dictation' as const;
/**
 * Alguns builds (ex.: Edge Dev com o modelo on-device) só expõem o pacote no
 * nível básico. Tenta o nível mais adequado para ditado e cai para `command`.
 */
const QUALITY_FALLBACKS: readonly OnDeviceSpeechQuality[] = ['dictation', 'command'];
const DEFAULT_MAX_DURATION_MS = 5 * 60 * 1000;
const DEFAULT_RESTART_DELAY_MS = 150;
const DEFAULT_STOP_FALLBACK_MS = 2500;
const DEFAULT_ELAPSED_TICK_MS = 1000;
const DEFAULT_INSTALL_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_INSTALL_POLL_INTERVAL_MS = 2000;

export interface LocalSpeechDictationOptions {
    lang?: string;
    maxDurationMs?: number;
    restartDelayMs?: number;
    stopFallbackMs?: number;
    elapsedTickMs?: number;
    installTimeoutMs?: number;
    installPollIntervalMs?: number;
}

export interface LocalSpeechDictationCallbacks {
    onCapabilityChange?: (capability: LocalSpeechCapability) => void;
    onStatusChange?: (status: LocalSpeechStatus) => void;
    onInterim?: (text: string) => void;
    onElapsed?: (elapsedMs: number) => void;
    onFinal?: (text: string) => void;
    onError?: (code: LocalSpeechErrorCode) => void;
    onTimeLimit?: () => void;
}

interface SessionRuntime {
    recognition: SpeechRecognitionLike | null;
    nextResultIndex: number;
    stopRequested: boolean;
    failed: boolean;
    consecutiveAbortedErrors: number;
}

type TimerKey = 'elapsed' | 'restart' | 'stopFallback';

/**
 * Controla uma sessão de ditado usando o reconhecimento de fala do navegador
 * sempre em modo local (`processLocally = true`). Não há fallback para
 * reconhecimento remoto: quando o dispositivo não suporta o modo local, a
 * capacidade fica como `unsupported`.
 */
export class LocalSpeechDictation {
    private readonly lang: string;
    private quality: OnDeviceSpeechQuality = DEFAULT_QUALITY;
    private readonly maxDurationMs: number;
    private readonly restartDelayMs: number;
    private readonly stopFallbackMs: number;
    private readonly elapsedTickMs: number;
    private readonly installTimeoutMs: number;
    private readonly installPollIntervalMs: number;
    private readonly callbacks: LocalSpeechDictationCallbacks;

    private ctor: SpeechRecognitionConstructorLike | null = null;
    private needsInstall = false;
    private cancelInstallWait: (() => void) | null = null;
    private capability: LocalSpeechCapability = 'checking';
    private status: LocalSpeechStatus = 'idle';
    private disposed = false;
    private generation = 0;
    private runtime: SessionRuntime | null = null;
    private startedAt: number | null = null;
    private lastInterim = '';
    private readonly timers: Record<TimerKey, number | null> = {
        elapsed: null,
        restart: null,
        stopFallback: null,
    };

    constructor(
        options: LocalSpeechDictationOptions = {},
        callbacks: LocalSpeechDictationCallbacks = {},
    ) {
        this.lang = options.lang ?? DEFAULT_LANG;
        this.maxDurationMs = options.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;
        this.restartDelayMs = options.restartDelayMs ?? DEFAULT_RESTART_DELAY_MS;
        this.stopFallbackMs = options.stopFallbackMs ?? DEFAULT_STOP_FALLBACK_MS;
        this.elapsedTickMs = options.elapsedTickMs ?? DEFAULT_ELAPSED_TICK_MS;
        this.installTimeoutMs = options.installTimeoutMs ?? DEFAULT_INSTALL_TIMEOUT_MS;
        this.installPollIntervalMs =
            options.installPollIntervalMs ?? DEFAULT_INSTALL_POLL_INTERVAL_MS;
        this.callbacks = callbacks;
    }

    async checkCapability(): Promise<void> {
        this.setCapability('checking');
        if (this.disposed) return;
        if (typeof window === 'undefined' || window.isSecureContext === false) {
            this.setCapability('unsupported');
            return;
        }
        const Ctor = getSpeechRecognitionConstructor();
        if (!Ctor || typeof Ctor.available !== 'function') {
            this.setCapability('unsupported');
            return;
        }
        let selected: {
            quality: OnDeviceSpeechQuality;
            availability: 'available' | 'downloadable' | 'downloading';
        } | null = null;
        for (const quality of QUALITY_FALLBACKS) {
            try {
                const availability = await Ctor.available(this.buildOptions(quality));
                if (this.disposed) return;
                if (
                    availability === 'available' ||
                    availability === 'downloadable' ||
                    availability === 'downloading'
                ) {
                    selected = { quality, availability };
                    break;
                }
            } catch {
                // Tenta a próxima qualidade antes de considerar o dispositivo sem suporte.
            }
            if (this.disposed) return;
        }
        if (this.disposed) return;
        if (!selected) {
            this.setCapability('unsupported');
            return;
        }
        if (selected.availability !== 'available' && typeof Ctor.install !== 'function') {
            this.setCapability('unsupported');
            return;
        }
        this.ctor = Ctor;
        this.quality = selected.quality;
        this.needsInstall = selected.availability !== 'available';
        this.setCapability('ready');
    }

    async start(): Promise<boolean> {
        if (this.disposed || this.status !== 'idle' || this.capability !== 'ready') {
            return false;
        }
        if (!this.ctor) return false;

        const generation = ++this.generation;
        this.setStatus('preparing');

        if (this.needsInstall) {
            const outcome = await this.waitForLanguagePackInstall(generation);
            if (this.disposed || generation !== this.generation) return false;
            if (outcome === 'timeout') {
                this.failStart(generation, 'install-timeout');
                return false;
            }
            if (outcome !== 'installed') {
                this.failStart(generation, 'language-pack-unavailable');
                return false;
            }
            this.needsInstall = false;
        }

        if (this.disposed || generation !== this.generation) return false;

        const runtime: SessionRuntime = {
            recognition: null,
            nextResultIndex: 0,
            stopRequested: false,
            failed: false,
            consecutiveAbortedErrors: 0,
        };
        this.runtime = runtime;
        if (!this.startRecognitionInstance(runtime)) {
            this.runtime = null;
            this.failStart(generation, 'generic');
            return false;
        }
        this.startedAt = Date.now();
        this.callbacks.onElapsed?.(0);
        this.setStatus('listening');
        this.startElapsedTimer(runtime);
        return true;
    }

    stop(): void {
        const runtime = this.runtime;
        if (this.disposed || !runtime || this.status !== 'listening') return;
        runtime.stopRequested = true;
        this.setStatus('stopping');
        this.clearTimer('elapsed');
        this.clearTimer('restart');

        const recognition = runtime.recognition;
        if (!recognition) {
            this.finalizeSession();
            return;
        }
        try {
            recognition.stop();
        } catch {
            this.finalizeSession();
            return;
        }
        this.clearTimer('stopFallback');
        this.timers.stopFallback = window.setTimeout(() => {
            this.timers.stopFallback = null;
            if (this.runtime === runtime) {
                this.finalizeSession();
            }
        }, this.stopFallbackMs);
    }

    abort(): void {
        this.generation += 1;
        this.cancelInstallWait?.();
        this.releaseRuntime();
        this.resetInterim();
        this.callbacks.onElapsed?.(0);
        if (!this.disposed) this.setStatus('idle');
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.generation += 1;
        this.cancelInstallWait?.();
        this.releaseRuntime();
        this.ctor = null;
    }

    private buildOptions(quality: OnDeviceSpeechQuality = this.quality): OnDeviceSpeechOptions {
        return {
            langs: [this.lang],
            quality,
            processLocally: true,
        };
    }

    /**
     * Para `command` (padrão do spec) omite `quality`, seguindo exatamente o
     * formato documentado pela Microsoft para o Edge.
     */
    private buildInstallOptions(): OnDeviceSpeechOptions {
        const options: OnDeviceSpeechOptions = {
            langs: [this.lang],
            processLocally: true,
        };
        if (this.quality !== 'command') {
            options.quality = this.quality;
        }
        return options;
    }

    /**
     * Instala o pacote de idioma aguardando o promise de `install()` OU a
     * confirmação via `available()`. Alguns builds deixam o promise pendente
     * mesmo depois de o modelo ficar disponível.
     */
    private waitForLanguagePackInstall(
        generation: number,
    ): Promise<'installed' | 'failed' | 'timeout' | 'cancelled'> {
        const Ctor = this.ctor;
        const install = Ctor?.install;
        if (!Ctor || !install) return Promise.resolve('failed');
        const available = Ctor.available;
        return new Promise((resolve) => {
            let settled = false;
            let pollInFlight = false;
            let pollTimer: number | null = null;
            let timeoutTimer: number | null = null;
            const finish = (outcome: 'installed' | 'failed' | 'timeout' | 'cancelled') => {
                if (settled) return;
                settled = true;
                if (pollTimer !== null) window.clearInterval(pollTimer);
                if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
                this.cancelInstallWait = null;
                resolve(outcome);
            };
            this.cancelInstallWait = () => finish('cancelled');
            timeoutTimer = window.setTimeout(() => finish('timeout'), this.installTimeoutMs);

            if (typeof available === 'function') {
                pollTimer = window.setInterval(() => {
                    if (settled || pollInFlight) return;
                    if (this.disposed || generation !== this.generation) {
                        finish('cancelled');
                        return;
                    }
                    pollInFlight = true;
                    void available.call(Ctor, this.buildOptions()).then(
                        (availability) => {
                            pollInFlight = false;
                            if (availability === 'available') finish('installed');
                        },
                        () => {
                            pollInFlight = false;
                        },
                    );
                }, this.installPollIntervalMs);
            }

            try {
                // Invocado antes de qualquer await para permanecer dentro do gesto do usuário.
                const installPromise = install.call(Ctor, this.buildInstallOptions());
                void Promise.resolve(installPromise).then(
                    (installed) => finish(installed ? 'installed' : 'failed'),
                    () => finish('failed'),
                );
            } catch {
                finish('failed');
            }
        });
    }

    private failStart(generation: number, code: LocalSpeechErrorCode): void {
        if (this.disposed || generation !== this.generation) return;
        this.setStatus('idle');
        this.callbacks.onError?.(code);
    }

    private startRecognitionInstance(runtime: SessionRuntime): boolean {
        const Ctor = this.ctor;
        if (!Ctor) return false;
        let recognition: SpeechRecognitionLike;
        try {
            recognition = new Ctor();
        } catch {
            return false;
        }
        runtime.nextResultIndex = 0;
        recognition.lang = this.lang;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.processLocally = true;
        if ('unspokenPunctuation' in recognition) {
            recognition.unspokenPunctuation = true;
        }
        runtime.recognition = recognition;
        recognition.onresult = (event) => this.handleResult(runtime, recognition, event);
        recognition.onerror = (event) => this.handleError(runtime, recognition, event);
        recognition.onend = () => this.handleEnd(runtime, recognition);
        try {
            recognition.start();
        } catch {
            runtime.recognition = null;
            this.detachRecognition(recognition);
            return false;
        }
        return true;
    }

    private isCurrentSession(runtime: SessionRuntime, recognition: SpeechRecognitionLike): boolean {
        return !this.disposed && this.runtime === runtime && runtime.recognition === recognition;
    }

    private handleResult(
        runtime: SessionRuntime,
        recognition: SpeechRecognitionLike,
        event: SpeechRecognitionResultEventLike,
    ): void {
        if (!this.isCurrentSession(runtime, recognition)) return;
        const results = event.results;
        const startIndex = Math.max(event.resultIndex, runtime.nextResultIndex);
        let interim = '';
        for (let index = startIndex; index < results.length; index += 1) {
            const result = results[index];
            const transcript = result?.[0]?.transcript ?? '';
            if (result?.isFinal) {
                runtime.nextResultIndex = index + 1;
                runtime.consecutiveAbortedErrors = 0;
                const normalized = transcript.trim();
                if (normalized.length > 0) {
                    this.callbacks.onFinal?.(normalized);
                }
            } else {
                interim += transcript;
            }
        }
        this.emitInterim(interim.trim());
    }

    private handleError(
        runtime: SessionRuntime,
        recognition: SpeechRecognitionLike,
        event: SpeechRecognitionErrorEventLike,
    ): void {
        if (!this.isCurrentSession(runtime, recognition)) return;
        const error = event.error;
        if (error === 'no-speech' || error === 'aborted') {
            // Eventos não fatais: se não estamos parando, retoma a escuta sem depender do `end`.
            if (runtime.stopRequested) return;
            this.detachRecognition(recognition);
            try {
                recognition.abort();
            } catch {
                // ignore
            }
            runtime.recognition = null;
            this.resetInterim();
            if (error === 'aborted') {
                runtime.consecutiveAbortedErrors += 1;
                if (runtime.consecutiveAbortedErrors >= 5) {
                    runtime.failed = true;
                    this.finalizeSession();
                    this.callbacks.onError?.('generic');
                    return;
                }
            } else {
                runtime.consecutiveAbortedErrors = 0;
            }
            this.scheduleRestart(runtime);
            return;
        }
        runtime.failed = true;
        let code: LocalSpeechErrorCode = 'generic';
        if (error === 'not-allowed') {
            code = 'permission-denied';
        } else if (error === 'audio-capture') {
            code = 'no-microphone';
        } else if (error === 'service-not-allowed' || error === 'language-not-supported') {
            code = 'language-pack-unavailable';
        }
        this.finalizeSession();
        this.callbacks.onError?.(code);
    }

    private handleEnd(runtime: SessionRuntime, recognition: SpeechRecognitionLike): void {
        if (!this.isCurrentSession(runtime, recognition)) return;
        this.detachRecognition(recognition);
        runtime.recognition = null;
        if (runtime.failed) return;
        if (runtime.stopRequested) {
            this.finalizeSession();
            return;
        }
        this.resetInterim();
        this.scheduleRestart(runtime);
    }

    private scheduleRestart(runtime: SessionRuntime): void {
        this.clearTimer('restart');
        const backoffDelay =
            runtime.consecutiveAbortedErrors > 0
                ? Math.min(this.restartDelayMs * Math.pow(2, runtime.consecutiveAbortedErrors), 2000)
                : this.restartDelayMs;
        this.timers.restart = window.setTimeout(() => {
            this.timers.restart = null;
            if (this.disposed || this.runtime !== runtime) return;
            if (runtime.stopRequested || runtime.failed) return;
            if (!this.startRecognitionInstance(runtime)) {
                this.finalizeSession();
                this.callbacks.onError?.('generic');
            }
        }, backoffDelay);
    }

    private startElapsedTimer(runtime: SessionRuntime): void {
        this.clearTimer('elapsed');
        this.timers.elapsed = window.setInterval(() => {
            if (this.disposed || this.runtime !== runtime || this.startedAt === null) return;
            const elapsed = Date.now() - this.startedAt;
            this.callbacks.onElapsed?.(elapsed);
            if (elapsed >= this.maxDurationMs) {
                this.clearTimer('elapsed');
                this.callbacks.onTimeLimit?.();
                this.stop();
            }
        }, this.elapsedTickMs);
    }

    private finalizeSession(): void {
        this.releaseRuntime();
        this.resetInterim();
        this.callbacks.onElapsed?.(0);
        this.setStatus('idle');
    }

    private releaseRuntime(): void {
        const runtime = this.runtime;
        this.runtime = null;
        this.clearAllTimers();
        this.startedAt = null;
        if (!runtime?.recognition) return;
        const recognition = runtime.recognition;
        runtime.recognition = null;
        this.detachRecognition(recognition);
        try {
            recognition.abort();
        } catch {
            // ignore
        }
    }

    private emitInterim(text: string): void {
        if (text === this.lastInterim) return;
        this.lastInterim = text;
        this.callbacks.onInterim?.(text);
    }

    private resetInterim(): void {
        this.emitInterim('');
    }

    private detachRecognition(recognition: SpeechRecognitionLike): void {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
    }

    private setCapability(next: LocalSpeechCapability): void {
        if (this.capability === next) return;
        this.capability = next;
        this.callbacks.onCapabilityChange?.(next);
    }

    private setStatus(next: LocalSpeechStatus): void {
        if (this.status === next) return;
        this.status = next;
        this.callbacks.onStatusChange?.(next);
    }

    private clearTimer(key: TimerKey): void {
        const timerId = this.timers[key];
        if (timerId === null) return;
        if (key === 'elapsed') {
            window.clearInterval(timerId);
        } else {
            window.clearTimeout(timerId);
        }
        this.timers[key] = null;
    }

    private clearAllTimers(): void {
        this.clearTimer('elapsed');
        this.clearTimer('restart');
        this.clearTimer('stopFallback');
    }
}
