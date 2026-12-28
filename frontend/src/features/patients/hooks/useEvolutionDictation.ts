import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { insertDictationText } from '@/features/patients/utils/evolutionDictation';
import type {
    DictationButtonProps,
    DictationButtonState,
} from '@/shared/components/ui/DictationButton';
import {
    useLocalSpeechRecognition,
    type LocalSpeechCapability,
    type LocalSpeechErrorCode,
    type LocalSpeechStatus,
} from '@/shared/hooks/useLocalSpeechRecognition';
import { useAppStore } from '@/shared/stores/appStore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { UseFormGetValues, UseFormSetValue, UseFormTrigger } from 'react-hook-form';

export const EVOLUTION_DICTATION_FIELDS = [
    'chiefComplaint',
    'subjective',
    'objective',
    'assessment',
    'plan',
] as const;

export type EvolutionDictationField = (typeof EVOLUTION_DICTATION_FIELDS)[number];

export const EVOLUTION_DICTATION_FIELDS_CONFIG: Record<
    EvolutionDictationField,
    { label: string; maxLength: number }
> = {
    chiefComplaint: { label: 'Queixa principal', maxLength: 200 },
    subjective: { label: 'Subjetivo', maxLength: 5000 },
    objective: { label: 'Objetivo', maxLength: 5000 },
    assessment: { label: 'Avaliação', maxLength: 5000 },
    plan: { label: 'Plano', maxLength: 5000 },
};

const EVOLUTION_DICTATION_MAX_DURATION_MS = 5 * 60 * 1000;

type DictationFieldElement = HTMLInputElement | HTMLTextAreaElement;

export interface EvolutionDictationFieldControl {
    button: Pick<
        DictationButtonProps,
        'label' | 'state' | 'elapsedMs' | 'disabledReason' | 'onToggle'
    >;
    bindRef: (element: DictationFieldElement | null) => void;
    interimText: string;
}

export interface EvolutionDictationController {
    capability: LocalSpeechCapability;
    status: LocalSpeechStatus;
    activeField: EvolutionDictationField | null;
    fields: Record<EvolutionDictationField, EvolutionDictationFieldControl>;
}

interface ActiveDictationSession {
    field: EvolutionDictationField;
    insertIndex: number;
    pendingReplaceEndIndex: number | null;
    insertedAny: boolean;
    limitReachedNotified: boolean;
}

interface UseEvolutionDictationParams {
    getValues: UseFormGetValues<ClinicalEvolutionFormValues>;
    setValue: UseFormSetValue<ClinicalEvolutionFormValues>;
    trigger: UseFormTrigger<ClinicalEvolutionFormValues>;
    disabled?: boolean;
    disabledReason?: string;
}

function describeSpeechError(code: LocalSpeechErrorCode): { title: string; description: string } {
    switch (code) {
        case 'permission-denied':
            return {
                title: 'Microfone não autorizado',
                description:
                    'Permita o acesso ao microfone para este site nas configurações do navegador e tente novamente.',
            };
        case 'no-microphone':
            return {
                title: 'Microfone não encontrado',
                description: 'Conecte um microfone ao dispositivo e tente novamente.',
            };
        case 'language-pack-unavailable':
            return {
                title: 'Reconhecimento de voz indisponível',
                description:
                    'Não foi possível preparar o pacote de reconhecimento de voz em português (pt-BR) neste dispositivo.',
            };
        case 'install-timeout':
            return {
                title: 'Instalação do reconhecimento de voz não concluída',
                description:
                    'O modelo de português (pt-BR) não terminou de ser preparado a tempo. Verifique sua conexão e tente novamente.',
            };
        default:
            return {
                title: 'Falha no ditado por voz',
                description: 'Não foi possível transcrever a fala. Tente novamente.',
            };
    }
}

function placeCaret(element: DictationFieldElement | null, index: number, focus: boolean): void {
    if (!element) return;
    const apply = () => {
        if (!element.isConnected) return;
        if (focus && document.activeElement !== element) {
            element.focus({ preventScroll: true });
        }
        const caret = Math.max(0, Math.min(index, element.value.length));
        try {
            element.setSelectionRange(caret, caret);
        } catch {
            // Alguns tipos de input não suportam seleção por intervalo.
        }
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(apply);
    } else {
        apply();
    }
}

export function useEvolutionDictation({
    getValues,
    setValue,
    trigger,
    disabled = false,
    disabledReason: disabledReasonOverride,
}: UseEvolutionDictationParams): EvolutionDictationController {
    const addToast = useAppStore((state) => state.addToast);
    const [activeField, setActiveField] = useState<EvolutionDictationField | null>(null);
    const activeSessionRef = useRef<ActiveDictationSession | null>(null);
    const fieldElementsRef = useRef<Map<EvolutionDictationField, DictationFieldElement>>(new Map());
    const formRef = useRef({ getValues, setValue, trigger });
    const stopSpeechRef = useRef<() => void>(() => undefined);
    const abortSpeechRef = useRef<() => void>(() => undefined);

    useEffect(() => {
        formRef.current = { getValues, setValue, trigger };
    }, [getValues, setValue, trigger]);

    const handleFinal = useCallback(
        (chunk: string) => {
            const session = activeSessionRef.current;
            if (!session) return;
            if (chunk.trim().length === 0) return;

            const config = EVOLUTION_DICTATION_FIELDS_CONFIG[session.field];
            const currentValue = formRef.current.getValues(session.field) ?? '';
            const result = insertDictationText({
                currentValue,
                index: session.insertIndex,
                replaceEndIndex: session.pendingReplaceEndIndex ?? session.insertIndex,
                chunk,
                maxLength: config.maxLength,
            });

            const notifyLimitReached = () => {
                if (session.limitReachedNotified) return;
                session.limitReachedNotified = true;
                addToast({
                    variant: 'info',
                    title: 'Limite do campo atingido',
                    description: `O campo ${config.label} aceita no máximo ${config.maxLength.toLocaleString('pt-BR')} caracteres e o restante do ditado não foi inserido.`,
                });
            };

            if (!result) {
                notifyLimitReached();
                stopSpeechRef.current();
                return;
            }

            formRef.current.setValue(session.field, result.value, {
                shouldDirty: true,
                shouldValidate: false,
            });
            session.pendingReplaceEndIndex = null;
            session.insertIndex = result.nextIndex;
            session.insertedAny = true;

            const element = fieldElementsRef.current.get(session.field) ?? null;
            if (element && document.activeElement === element) {
                placeCaret(element, result.nextIndex, false);
            }

            if (result.truncated) {
                notifyLimitReached();
                stopSpeechRef.current();
            }
        },
        [addToast],
    );

    const handleSpeechError = useCallback(
        (code: LocalSpeechErrorCode) => {
            activeSessionRef.current = null;
            setActiveField(null);
            const { title, description } = describeSpeechError(code);
            addToast({ variant: 'error', title, description });
        },
        [addToast],
    );

    const handleTimeLimit = useCallback(() => {
        addToast({
            variant: 'info',
            title: 'Tempo máximo de ditado atingido',
            description:
                'O ditado foi interrompido. O texto reconhecido foi mantido no campo e pode ser editado.',
        });
    }, [addToast]);

    const {
        capability: speechCapability,
        status: speechStatus,
        interimText,
        elapsedMs,
        start: startSpeech,
        stop: stopSpeech,
        abort: abortSpeech,
    } = useLocalSpeechRecognition({
        maxDurationMs: EVOLUTION_DICTATION_MAX_DURATION_MS,
        onFinal: handleFinal,
        onError: handleSpeechError,
        onTimeLimit: handleTimeLimit,
    });

    useEffect(() => {
        stopSpeechRef.current = stopSpeech;
        abortSpeechRef.current = abortSpeech;
    }, [stopSpeech, abortSpeech]);

    const toggleField = useCallback(
        (field: EvolutionDictationField) => {
            if (disabled) return;
            const session = activeSessionRef.current;
            if (session) {
                if (session.field !== field) return;
                if (speechStatus === 'listening') {
                    stopSpeech();
                    return;
                }
                if (speechStatus === 'preparing') {
                    activeSessionRef.current = null;
                    setActiveField(null);
                    abortSpeechRef.current();
                }
                return;
            }
            if (speechCapability !== 'ready' || speechStatus !== 'idle') return;

            const currentValue = formRef.current.getValues(field) ?? '';
            const element = fieldElementsRef.current.get(field) ?? null;
            let start = currentValue.length;
            let end = currentValue.length;
            if (element && document.activeElement === element) {
                const selectionStart = element.selectionStart;
                const selectionEnd = element.selectionEnd;
                if (typeof selectionStart === 'number') {
                    start = Math.min(Math.max(selectionStart, 0), currentValue.length);
                }
                if (typeof selectionEnd === 'number') {
                    end = Math.min(Math.max(selectionEnd, start), currentValue.length);
                } else {
                    end = start;
                }
            }

            const nextSession: ActiveDictationSession = {
                field,
                insertIndex: start,
                pendingReplaceEndIndex: end > start ? end : null,
                insertedAny: false,
                limitReachedNotified: false,
            };
            activeSessionRef.current = nextSession;
            setActiveField(field);
            void startSpeech().then((started) => {
                if (started) return;
                if (activeSessionRef.current === nextSession) {
                    activeSessionRef.current = null;
                    setActiveField(null);
                }
            });
        },
        [disabled, speechCapability, speechStatus, startSpeech, stopSpeech],
    );

    const previousStatusRef = useRef<LocalSpeechStatus>('idle');
    useEffect(() => {
        const previousStatus = previousStatusRef.current;
        previousStatusRef.current = speechStatus;
        if (previousStatus === 'idle' || speechStatus !== 'idle') return;

        const session = activeSessionRef.current;
        if (!session) return;
        activeSessionRef.current = null;
        setActiveField(null);
        if (!session.insertedAny) return;

        void formRef.current.trigger(session.field);
        placeCaret(fieldElementsRef.current.get(session.field) ?? null, session.insertIndex, true);
    }, [speechStatus]);

    useEffect(() => {
        if (!disabled) return;
        if (!activeSessionRef.current) return;
        activeSessionRef.current = null;
        setActiveField(null);
        abortSpeechRef.current();
    }, [disabled]);

    const bindFieldRef = useMemo(() => {
        const binders = {} as Record<
            EvolutionDictationField,
            (element: DictationFieldElement | null) => void
        >;
        for (const field of EVOLUTION_DICTATION_FIELDS) {
            binders[field] = (element) => {
                if (element) {
                    fieldElementsRef.current.set(field, element);
                } else {
                    fieldElementsRef.current.delete(field);
                }
            };
        }
        return binders;
    }, []);

    const fields = useMemo(() => {
        const result = {} as Record<EvolutionDictationField, EvolutionDictationFieldControl>;
        for (const field of EVOLUTION_DICTATION_FIELDS) {
            const config = EVOLUTION_DICTATION_FIELDS_CONFIG[field];
            const isActive = activeField === field;
            let state: DictationButtonState = 'idle';
            let disabledReason: string | undefined;

            if (speechCapability === 'checking') {
                state = 'checking';
            } else if (speechCapability === 'unsupported') {
                state = 'disabled';
                disabledReason = 'Ditado por voz não disponível neste navegador ou dispositivo.';
            } else if (disabled) {
                state = 'disabled';
                disabledReason =
                    disabledReasonOverride ??
                    'Ditado indisponível enquanto a evolução está sendo salva.';
            } else if (isActive) {
                if (speechStatus === 'preparing') state = 'preparing';
                else if (speechStatus === 'listening') state = 'recording';
                else if (speechStatus === 'stopping') state = 'stopping';
            } else if (activeField) {
                state = 'disabled';
                if (speechStatus === 'preparing') {
                    disabledReason =
                        'Aguarde o preparo do ditado em andamento para ditar neste campo.';
                } else if (speechStatus === 'stopping') {
                    disabledReason =
                        'Aguarde a finalização do ditado em andamento para ditar neste campo.';
                } else {
                    disabledReason = 'Finalize o ditado em andamento para ditar neste campo.';
                }
            }

            result[field] = {
                button: {
                    label: config.label,
                    state,
                    elapsedMs: state === 'recording' ? elapsedMs : undefined,
                    disabledReason,
                    onToggle: () => toggleField(field),
                },
                bindRef: bindFieldRef[field],
                interimText:
                    isActive && (speechStatus === 'listening' || speechStatus === 'stopping')
                        ? interimText
                        : '',
            };
        }
        return result;
    }, [
        activeField,
        disabled,
        disabledReasonOverride,
        elapsedMs,
        interimText,
        speechCapability,
        speechStatus,
        toggleField,
        bindFieldRef,
    ]);

    return {
        capability: speechCapability,
        status: speechStatus,
        activeField,
        fields,
    };
}
