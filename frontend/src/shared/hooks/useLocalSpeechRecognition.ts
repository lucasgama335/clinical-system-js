import {
    LocalSpeechDictation,
    type LocalSpeechCapability,
    type LocalSpeechErrorCode,
    type LocalSpeechStatus,
} from '@/shared/utils/localSpeechRecognition';
import { useCallback, useEffect, useRef, useState } from 'react';

export type { LocalSpeechCapability, LocalSpeechErrorCode, LocalSpeechStatus };

export interface UseLocalSpeechRecognitionOptions {
    lang?: string;
    maxDurationMs?: number;
    onFinal?: (text: string) => void;
    onError?: (code: LocalSpeechErrorCode) => void;
    onTimeLimit?: () => void;
}

export interface UseLocalSpeechRecognitionResult {
    capability: LocalSpeechCapability;
    status: LocalSpeechStatus;
    interimText: string;
    elapsedMs: number;
    start: () => Promise<boolean>;
    stop: () => void;
    abort: () => void;
}

export function useLocalSpeechRecognition(
    options: UseLocalSpeechRecognitionOptions = {},
): UseLocalSpeechRecognitionResult {
    const { lang, maxDurationMs, onFinal, onError, onTimeLimit } = options;
    const [capability, setCapability] = useState<LocalSpeechCapability>('checking');
    const [status, setStatus] = useState<LocalSpeechStatus>('idle');
    const [interimText, setInterimText] = useState('');
    const [elapsedMs, setElapsedMs] = useState(0);
    const callbacksRef = useRef({ onFinal, onError, onTimeLimit });
    const controllerRef = useRef<LocalSpeechDictation | null>(null);

    useEffect(() => {
        callbacksRef.current = { onFinal, onError, onTimeLimit };
    }, [onFinal, onError, onTimeLimit]);

    useEffect(() => {
        const controller = new LocalSpeechDictation(
            { lang, maxDurationMs },
            {
                onCapabilityChange: setCapability,
                onStatusChange: setStatus,
                onInterim: setInterimText,
                onElapsed: setElapsedMs,
                onFinal: (text) => callbacksRef.current.onFinal?.(text),
                onError: (code) => callbacksRef.current.onError?.(code),
                onTimeLimit: () => callbacksRef.current.onTimeLimit?.(),
            },
        );
        controllerRef.current = controller;
        void controller.checkCapability();
        return () => {
            controller.dispose();
            if (controllerRef.current === controller) {
                controllerRef.current = null;
            }
        };
    }, [lang, maxDurationMs]);

    const start = useCallback(() => {
        const controller = controllerRef.current;
        return controller ? controller.start() : Promise.resolve(false);
    }, []);

    const stop = useCallback(() => {
        controllerRef.current?.stop();
    }, []);

    const abort = useCallback(() => {
        controllerRef.current?.abort();
    }, []);

    return { capability, status, interimText, elapsedMs, start, stop, abort };
}
