import { useImproveClinicalEvolutionText } from '@/features/patients/api/clinicalEvolutionsApi';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
    UseFormGetValues,
    UseFormSetValue,
    UseFormTrigger,
    UseFormWatch,
} from 'react-hook-form';
import {
    EVOLUTION_DICTATION_FIELDS,
    EVOLUTION_DICTATION_FIELDS_CONFIG,
    type EvolutionDictationField,
} from './useEvolutionDictation';

export interface EvolutionAiImprovementUndo {
    originalText: string;
    improvedText: string;
}

export interface EvolutionAiImprovementFieldControl {
    button: {
        label: string;
        state: 'idle' | 'improving' | 'disabled';
        disabledReason?: string;
        onClick: () => void;
    };
    undo: EvolutionAiImprovementUndo | null;
    onUndo: () => void;
}

export interface EvolutionAiImprovementController {
    activeField: EvolutionDictationField | null;
    fields: Record<EvolutionDictationField, EvolutionAiImprovementFieldControl>;
}

interface UseEvolutionAiImprovementParams {
    patientId: string;
    getValues: UseFormGetValues<ClinicalEvolutionFormValues>;
    setValue: UseFormSetValue<ClinicalEvolutionFormValues>;
    trigger: UseFormTrigger<ClinicalEvolutionFormValues>;
    watch: UseFormWatch<ClinicalEvolutionFormValues>;
    disabled?: boolean;
    dictationActive?: boolean;
    limitReached?: boolean;
    limitResetAt?: string | null;
    onProcessingChange?: (processing: boolean) => void;
}

function isImprovementField(value: string): value is EvolutionDictationField {
    return (EVOLUTION_DICTATION_FIELDS as readonly string[]).includes(value);
}

function formatResetTime(resetAt: string | null | undefined): string | null {
    if (!resetAt) return null;
    const date = new Date(resetAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function useEvolutionAiImprovement({
    patientId,
    getValues,
    setValue,
    trigger,
    watch,
    disabled = false,
    dictationActive = false,
    limitReached = false,
    limitResetAt = null,
    onProcessingChange,
}: UseEvolutionAiImprovementParams): EvolutionAiImprovementController {
    const addToast = useAppStore((state) => state.addToast);
    const { mutateAsync: improveText } = useImproveClinicalEvolutionText();
    const [activeField, setActiveField] = useState<EvolutionDictationField | null>(null);
    const [undoByField, setUndoByField] = useState<
        Partial<Record<EvolutionDictationField, EvolutionAiImprovementUndo>>
    >({});
    const inFlightRef = useRef(false);
    const requestEpochRef = useRef(0);
    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        return () => {
            requestEpochRef.current += 1;
            abortControllerRef.current?.abort();
            abortControllerRef.current = null;
            inFlightRef.current = false;
        };
    }, [patientId]);

    useEffect(() => {
        const subscription = watch((values, info) => {
            if (!info.name || !isImprovementField(info.name)) return;
            const field = info.name;
            setUndoByField((previous) => {
                const entry = previous[field];
                if (!entry) return previous;
                const currentValue = values[field];
                if (typeof currentValue === 'string' && currentValue === entry.improvedText) {
                    return previous;
                }
                const next = { ...previous };
                delete next[field];
                return next;
            });
        });
        return () => subscription.unsubscribe();
    }, [watch]);

    const improveField = useCallback(
        async (field: EvolutionDictationField) => {
            if (inFlightRef.current || disabled || dictationActive || activeField || limitReached) {
                return;
            }
            const currentValue = getValues(field) ?? '';
            if (currentValue.trim().length === 0) return;

            inFlightRef.current = true;
            const epoch = ++requestEpochRef.current;
            const controller = new AbortController();
            abortControllerRef.current = controller;
            setActiveField(field);
            onProcessingChange?.(true);
            try {
                const { improvedText } = await improveText({
                    patientId,
                    field,
                    text: currentValue.trim(),
                    signal: controller.signal,
                });

                if (epoch !== requestEpochRef.current) {
                    return;
                }

                if ((getValues(field) ?? '') !== currentValue) {
                    addToast({
                        variant: 'info',
                        title: 'Sugestão da IA descartada',
                        description:
                            'O texto foi alterado durante o processamento. Suas edições foram preservadas.',
                    });
                    return;
                }

                if (improvedText === currentValue) {
                    addToast({
                        variant: 'info',
                        title: 'Texto já está adequado',
                        description: 'A IA não sugeriu alterações para este campo.',
                    });
                    return;
                }

                const originalText = undoByField[field]?.originalText ?? currentValue;
                setValue(field, improvedText, {
                    shouldDirty: true,
                    shouldValidate: true,
                });
                void trigger(field);
                setUndoByField((previous) => ({
                    ...previous,
                    [field]: { originalText, improvedText },
                }));
                addToast({
                    variant: 'success',
                    title: 'Texto melhorado com IA',
                    description: 'Revise o conteúdo antes de salvar a evolução.',
                });
            } catch (error) {
                if (epoch !== requestEpochRef.current || controller.signal.aborted) {
                    return;
                }
                addToast({
                    variant: 'error',
                    title: 'Não foi possível melhorar o texto com IA',
                    description: getApiErrorMessage(
                        error,
                        'Tente novamente em instantes ou continue com o texto original.',
                    ),
                });
            } finally {
                if (epoch === requestEpochRef.current) {
                    inFlightRef.current = false;
                    abortControllerRef.current = null;
                    setActiveField(null);
                    onProcessingChange?.(false);
                }
            }
        },
        [
            activeField,
            addToast,
            dictationActive,
            disabled,
            getValues,
            improveText,
            limitReached,
            onProcessingChange,
            patientId,
            setValue,
            trigger,
            undoByField,
        ],
    );

    const undoField = useCallback(
        (field: EvolutionDictationField) => {
            const entry = undoByField[field];
            if (!entry) return;
            setValue(field, entry.originalText, {
                shouldDirty: true,
                shouldValidate: true,
            });
            void trigger(field);
            setUndoByField((previous) => {
                const next = { ...previous };
                delete next[field];
                return next;
            });
        },
        [setValue, trigger, undoByField],
    );

    const fields = useMemo(() => {
        const result = {} as Record<EvolutionDictationField, EvolutionAiImprovementFieldControl>;
        for (const field of EVOLUTION_DICTATION_FIELDS) {
            const config = EVOLUTION_DICTATION_FIELDS_CONFIG[field];
            let state: 'idle' | 'improving' | 'disabled' = 'idle';
            let disabledReason: string | undefined;

            if (disabled) {
                state = 'disabled';
                disabledReason = 'Melhoria com IA indisponível enquanto a evolução está sendo salva.';
            } else if (activeField === field) {
                state = 'improving';
            } else if (activeField) {
                state = 'disabled';
                disabledReason = 'Aguarde a melhoria de texto em andamento para usar a IA neste campo.';
            } else if (limitReached) {
                state = 'disabled';
                const resetTime = formatResetTime(limitResetAt);
                disabledReason = resetTime
                    ? `Limite de melhorias com IA atingido. Disponível novamente às ${resetTime}.`
                    : 'Limite de melhorias com IA atingido. Aguarde a renovação.';
            } else if (dictationActive) {
                state = 'disabled';
                disabledReason = 'Finalize o ditado em andamento para melhorar o texto com IA.';
            }

            const undo = undoByField[field] ?? null;
            result[field] = {
                button: {
                    label: config.label,
                    state,
                    disabledReason,
                    onClick: () => {
                        void improveField(field);
                    },
                },
                undo,
                onUndo: () => undoField(field),
            };
        }
        return result;
    }, [
        activeField,
        dictationActive,
        disabled,
        improveField,
        limitReached,
        limitResetAt,
        undoByField,
        undoField,
    ]);

    return {
        activeField,
        fields,
    };
}
