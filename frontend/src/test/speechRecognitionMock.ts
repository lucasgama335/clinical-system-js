import type { OnDeviceSpeechOptions } from '@/shared/types/webSpeech';
import { vi } from 'vitest';

export type MockSpeechAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface EmittedRecognitionResult {
    transcript: string;
    isFinal: boolean;
}

export class MockSpeechRecognitionInstance {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    processLocally = false;
    unspokenPunctuation = false;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();

    emitResults(items: readonly EmittedRecognitionResult[], resultIndex = 0): void {
        const results = items.map(({ transcript, isFinal }) =>
            Object.assign([{ transcript, confidence: 0.9 }], { isFinal }),
        );
        this.onresult?.({ resultIndex, results });
    }

    emitError(error: string): void {
        this.onerror?.({ error });
    }

    emitEnd(): void {
        this.onend?.();
    }
}

export interface SpeechRecognitionMockConfig {
    availability?: MockSpeechAvailability;
    availableImpl?: (options: OnDeviceSpeechOptions) => Promise<MockSpeechAvailability>;
    installImpl?: (options: OnDeviceSpeechOptions) => Promise<boolean>;
    globalName?: 'SpeechRecognition' | 'webkitSpeechRecognition';
    secureContext?: boolean;
}

export interface SpeechRecognitionMockHandle {
    instances: MockSpeechRecognitionInstance[];
    available: ReturnType<typeof vi.fn>;
    install: ReturnType<typeof vi.fn>;
    restore: () => void;
}

export function installSpeechRecognitionMock(
    config: SpeechRecognitionMockConfig = {},
): SpeechRecognitionMockHandle {
    const instances: MockSpeechRecognitionInstance[] = [];
    const available = vi.fn(
        config.availableImpl ?? (async () => config.availability ?? 'available'),
    );
    const install = vi.fn(config.installImpl ?? (async () => true));

    class MockSpeechRecognitionCtor extends MockSpeechRecognitionInstance {
        static available = available;
        static install = install;

        constructor() {
            super();
            instances.push(this);
        }
    }

    const globalName = config.globalName ?? 'SpeechRecognition';
    const win = window as unknown as Record<string, unknown>;
    const hadOwnProperty = Object.prototype.hasOwnProperty.call(window, globalName);
    const previousValue = win[globalName];
    Object.defineProperty(window, globalName, {
        configurable: true,
        writable: true,
        value: MockSpeechRecognitionCtor,
    });

    const previousSecureContextDescriptor = Object.getOwnPropertyDescriptor(
        window,
        'isSecureContext',
    );
    Object.defineProperty(window, 'isSecureContext', {
        configurable: true,
        value: config.secureContext ?? true,
    });

    return {
        instances,
        available,
        install,
        restore: () => {
            if (previousSecureContextDescriptor) {
                Object.defineProperty(window, 'isSecureContext', previousSecureContextDescriptor);
            } else {
                delete win.isSecureContext;
            }
            if (hadOwnProperty) {
                Object.defineProperty(window, globalName, {
                    configurable: true,
                    writable: true,
                    value: previousValue,
                });
            } else {
                delete win[globalName];
            }
        },
    };
}
