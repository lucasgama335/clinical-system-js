export type OnDeviceSpeechAvailability =
    'available' | 'downloadable' | 'downloading' | 'unavailable';

export type OnDeviceSpeechQuality = 'command' | 'dictation' | 'conversation';

export interface OnDeviceSpeechOptions {
    langs: string[];
    processLocally?: boolean;
    quality?: OnDeviceSpeechQuality;
}

export interface SpeechRecognitionAlternativeLike {
    transcript: string;
    confidence?: number;
}

export interface SpeechRecognitionResultLike {
    readonly isFinal: boolean;
    readonly length: number;
    readonly [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
    readonly length: number;
    readonly [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionResultEventLike extends Event {
    readonly resultIndex: number;
    readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
    readonly error: string;
    readonly message?: string;
}

export interface SpeechRecognitionLike {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    processLocally?: boolean;
    unspokenPunctuation?: boolean;
    onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
    onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
}

export interface SpeechRecognitionConstructorLike {
    new (): SpeechRecognitionLike;
    available?: (options: OnDeviceSpeechOptions) => Promise<OnDeviceSpeechAvailability>;
    install?: (options: OnDeviceSpeechOptions) => Promise<boolean>;
}

interface WindowWithSpeechRecognition extends Window {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructorLike | null {
    if (typeof window === 'undefined') return null;
    const candidate = window as WindowWithSpeechRecognition;
    const constructors = [candidate.SpeechRecognition, candidate.webkitSpeechRecognition].filter(
        (ctor): ctor is SpeechRecognitionConstructorLike => Boolean(ctor),
    );
    return (
        constructors.find((ctor) => typeof ctor.available === 'function') ?? constructors[0] ?? null
    );
}
