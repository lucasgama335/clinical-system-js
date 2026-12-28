import type { TvPanelNestedConfig } from '../types';
import { buildPatientAnnouncement } from './queuePanelUtils';

interface QueuedAnnouncement {
    panel: TvPanelNestedConfig;
    spokenText: string;
}

type AudioContextConstructor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
    if (typeof window === 'undefined') return null;
    const candidate =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
    return candidate ?? null;
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
    });
}

export class TvAnnouncer {
    private audioContext: AudioContext | null = null;
    private queue: QueuedAnnouncement[] = [];
    private processing = false;
    private armed = false;
    private disposed = false;
    private generation = 0;

    async arm(): Promise<void> {
        if (this.disposed) return;
        const Ctor = getAudioContextConstructor();
        if (Ctor) {
            try {
                if (!this.audioContext) {
                    this.audioContext = new Ctor();
                }
                if (this.audioContext.state === 'suspended') {
                    await this.audioContext.resume();
                }
                if (this.disposed) {
                    void this.audioContext.close().catch(() => undefined);
                    this.audioContext = null;
                    return;
                }
            } catch {
                // navegador/TV pode bloquear AudioContext; mantém o painel funcional em modo visual
                this.audioContext = null;
            }
        }
        if (this.disposed) return;
        this.armed = true;
    }

    isArmed(): boolean {
        return this.armed;
    }

    enqueue(
        panel: TvPanelNestedConfig,
        call: { ticketCode: string; locationName: string | null; isRecall: boolean },
    ): void {
        if (this.disposed || (!panel.soundEnabled && !panel.ttsEnabled)) return;
        this.queue.push({ panel, spokenText: buildPatientAnnouncement(call) });
        void this.processQueue();
    }

    clear(): void {
        this.generation += 1;
        this.queue = [];
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // ignore
            }
        }
    }

    dispose(): void {
        this.disposed = true;
        this.clear();
        try {
            void this.audioContext?.close();
        } catch {
            // ignore
        }
        this.audioContext = null;
        this.armed = false;
    }

    private async processQueue(): Promise<void> {
        if (this.processing || this.disposed) return;
        this.processing = true;
        try {
            while (this.queue.length > 0 && !this.disposed) {
                const runGeneration = this.generation;
                const next = this.queue.shift();
                if (!next) break;
                try {
                    if (next.panel.soundEnabled) {
                        if (this.disposed) break;
                        if (runGeneration !== this.generation) continue;
                        this.playChime();
                        await delay(950);
                    }
                    if (this.disposed) break;
                    if (runGeneration !== this.generation) continue;
                    if (next.panel.ttsEnabled) {
                        await this.speak(next.spokenText);
                        await delay(250);
                    } else {
                        await delay(350);
                    }
                } catch {
                    await delay(200);
                }
            }
        } finally {
            this.processing = false;
            if (!this.disposed && this.queue.length > 0) {
                void this.processQueue();
            }
        }
    }

    private playChime(): void {
        const context = this.audioContext;
        if (!context) return;
        try {
            const now = context.currentTime;
            const playTone = (frequency: number, start: number, duration: number) => {
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.type = 'sine';
                oscillator.frequency.setValueAtTime(frequency, start);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(0.18, start + 0.025);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.start(start);
                oscillator.stop(start + duration + 0.05);
            };
            playTone(659.25, now, 0.45);
            playTone(880, now + 0.38, 0.6);
        } catch {
            // áudio indisponível
        }
    }

    private speak(text: string): Promise<void> {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                resolve();
            };
            try {
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.lang = 'pt-BR';
                utterance.rate = 0.95;
                utterance.pitch = 1;
                utterance.onend = finish;
                utterance.onerror = finish;
                window.speechSynthesis.speak(utterance);
                window.setTimeout(finish, Math.min(12_000, 2_500 + text.length * 110));
            } catch {
                finish();
            }
        });
    }
}

export async function enterFullscreen(): Promise<void> {
    if (typeof document === 'undefined') return;
    try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            await document.documentElement.requestFullscreen();
        }
    } catch {
        // fullscreen pode ser bloqueado pelo navegador
    }
}

interface WakeLockSentinelLike {
    released: boolean;
    release(): Promise<void>;
    addEventListener?: (type: string, listener: () => void) => void;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export async function requestScreenWakeLock(): Promise<void> {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
        wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;
    try {
        if (activeWakeLock && !activeWakeLock.released) return;
        const sentinel = await nav.wakeLock.request('screen');
        activeWakeLock = sentinel;
        sentinel.addEventListener?.('release', () => {
            if (activeWakeLock === sentinel) activeWakeLock = null;
        });
    } catch {
        // Wake Lock indisponível ou negado
    }
}

export async function releaseScreenWakeLock(): Promise<void> {
    try {
        await activeWakeLock?.release();
    } catch {
        // ignore
    }
    activeWakeLock = null;
}
