import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { useAppStore } from '@/shared/stores/appStore';
import { act, renderHook, waitFor } from '@testing-library/react';
import type {
    UseFormGetValues,
    UseFormSetValue,
    UseFormTrigger,
    UseFormWatch,
} from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvolutionDictationField } from '../useEvolutionDictation';
import { useEvolutionAiImprovement } from '../useEvolutionAiImprovement';

const mocks = vi.hoisted(() => ({
    improveText: vi.fn(),
}));

vi.mock('@/features/patients/api/clinicalEvolutionsApi', () => ({
    useImproveClinicalEvolutionText: () => ({ mutateAsync: mocks.improveText }),
}));

type TextFieldValues = Pick<
    ClinicalEvolutionFormValues,
    'chiefComplaint' | 'subjective' | 'objective' | 'assessment' | 'plan'
>;

type WatchCallback = (
    values: Partial<Record<EvolutionDictationField, string>>,
    info: { name?: string },
) => void;

function createFormHarness(initial: Partial<TextFieldValues> = {}) {
    const values: TextFieldValues = {
        chiefComplaint: '',
        subjective: '',
        objective: '',
        assessment: '',
        plan: '',
        ...initial,
    };
    let watchCallback: WatchCallback | null = null;
    const unsubscribe = vi.fn();

    const getValues = vi.fn((field: EvolutionDictationField) => values[field]);
    const setValue = vi.fn((field: EvolutionDictationField, value: string) => {
        values[field] = value;
    });
    const trigger = vi.fn(async () => true);
    const watch = vi.fn((callback: WatchCallback) => {
        watchCallback = callback;
        return { unsubscribe };
    });

    return {
        values,
        getValues,
        setValue,
        trigger,
        watch,
        unsubscribe,
        params: {
            patientId: 'patient-1',
            getValues: getValues as unknown as UseFormGetValues<ClinicalEvolutionFormValues>,
            setValue: setValue as unknown as UseFormSetValue<ClinicalEvolutionFormValues>,
            trigger: trigger as unknown as UseFormTrigger<ClinicalEvolutionFormValues>,
            watch: watch as unknown as UseFormWatch<ClinicalEvolutionFormValues>,
        },
        emitWatchChange(field: EvolutionDictationField, value: string) {
            values[field] = value;
            watchCallback?.({ [field]: value }, { name: field });
        },
    };
}

function latestToast() {
    const toasts = useAppStore.getState().toasts;
    return toasts[toasts.length - 1];
}

describe('[UNIT TEST]: useEvolutionAiImprovement', () => {
    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
        mocks.improveText.mockReset();
    });

    it('melhora o texto, marca o campo como alterado, valida e disponibiliza desfazer', async () => {
        const form = createFormHarness({ subjective: '  paciente relata dor há 3 dias  ' });
        mocks.improveText.mockResolvedValue({
            improvedText: 'Paciente relata cefaleia há três dias.',
        });
        const onProcessingChange = vi.fn();

        const { result } = renderHook(() =>
            useEvolutionAiImprovement({ ...form.params, onProcessingChange }),
        );
        expect(form.unsubscribe).toBeDefined();

        act(() => result.current.fields.subjective.button.onClick());

        await waitFor(() =>
            expect(form.values.subjective).toBe('Paciente relata cefaleia há três dias.'),
        );

        expect(mocks.improveText).toHaveBeenCalledWith({
            patientId: 'patient-1',
            field: 'subjective',
            text: 'paciente relata dor há 3 dias',
            signal: expect.any(AbortSignal),
        });
        expect(form.setValue).toHaveBeenCalledWith(
            'subjective',
            'Paciente relata cefaleia há três dias.',
            { shouldDirty: true, shouldValidate: true },
        );
        expect(form.trigger).toHaveBeenCalledWith('subjective');
        expect(onProcessingChange.mock.calls).toEqual([[true], [false]]);
        expect(result.current.fields.subjective.undo).toEqual({
            originalText: '  paciente relata dor há 3 dias  ',
            improvedText: 'Paciente relata cefaleia há três dias.',
        });
        expect(latestToast()).toMatchObject({
            variant: 'success',
            title: 'Texto melhorado com IA',
        });

        act(() => result.current.fields.subjective.onUndo());

        expect(form.values.subjective).toBe('  paciente relata dor há 3 dias  ');
        expect(result.current.fields.subjective.undo).toBeNull();
        expect(form.trigger).toHaveBeenLastCalledWith('subjective');
    });

    it('descarta o desfazer quando o usuário edita o texto manualmente', async () => {
        const form = createFormHarness({ subjective: 'texto original' });
        mocks.improveText.mockResolvedValue({ improvedText: 'texto melhorado' });
        const { result } = renderHook(() => useEvolutionAiImprovement(form.params));

        act(() => result.current.fields.subjective.button.onClick());
        await waitFor(() =>
            expect(result.current.fields.subjective.undo).not.toBeNull(),
        );

        act(() => form.emitWatchChange('subjective', 'texto melhorado'));
        expect(result.current.fields.subjective.undo).not.toBeNull();

        act(() => form.emitWatchChange('subjective', 'texto editado manualmente'));
        expect(result.current.fields.subjective.undo).toBeNull();
    });

    it('não altera o campo e informa quando a IA devolve o mesmo texto', async () => {
        const form = createFormHarness({ objective: 'Exame físico sem alterações.' });
        mocks.improveText.mockResolvedValue({
            improvedText: 'Exame físico sem alterações.',
        });
        const { result } = renderHook(() => useEvolutionAiImprovement(form.params));

        act(() => result.current.fields.objective.button.onClick());

        await waitFor(() =>
            expect(latestToast()).toMatchObject({
                variant: 'info',
                title: 'Texto já está adequado',
            }),
        );
        expect(form.setValue).not.toHaveBeenCalled();
        expect(form.trigger).not.toHaveBeenCalled();
        expect(result.current.fields.objective.undo).toBeNull();
    });

    it('preserva o texto original e mostra toast de erro quando a chamada falha', async () => {
        const form = createFormHarness({ assessment: 'Hipótese diagnóstica inicial.' });
        mocks.improveText.mockRejectedValue(new Error('Serviço indisponível'));
        const { result } = renderHook(() => useEvolutionAiImprovement(form.params));

        act(() => result.current.fields.assessment.button.onClick());

        await waitFor(() =>
            expect(latestToast()).toMatchObject({
                variant: 'error',
                title: 'Não foi possível melhorar o texto com IA',
            }),
        );
        expect(form.values.assessment).toBe('Hipótese diagnóstica inicial.');
        expect(form.setValue).not.toHaveBeenCalled();
        expect(result.current.fields.assessment.undo).toBeNull();
        expect(result.current.activeField).toBeNull();
    });

    it('bloqueia novas chamadas enquanto uma melhoria está em andamento', async () => {
        const form = createFormHarness({ subjective: 'texto original', plan: 'Plano inicial' });
        let resolveImprovement: (value: { improvedText: string }) => void = () => undefined;
        mocks.improveText.mockReturnValue(
            new Promise<{ improvedText: string }>((resolve) => {
                resolveImprovement = resolve;
            }),
        );
        const { result } = renderHook(() => useEvolutionAiImprovement(form.params));

        act(() => result.current.fields.subjective.button.onClick());
        await waitFor(() =>
            expect(result.current.fields.subjective.button.state).toBe('improving'),
        );

        expect(result.current.fields.plan.button.state).toBe('disabled');
        expect(result.current.fields.plan.button.disabledReason).toContain(
            'Aguarde a melhoria de texto em andamento',
        );

        act(() => result.current.fields.plan.button.onClick());
        expect(mocks.improveText).toHaveBeenCalledTimes(1);

        await act(async () => {
            resolveImprovement({ improvedText: 'Texto melhorado.' });
            await Promise.resolve();
        });
        await waitFor(() =>
            expect(result.current.fields.subjective.button.state).toBe('idle'),
        );
    });

    it('não chama a IA quando o campo está vazio, o formulário está salvando ou há ditado ativo', async () => {
        const form = createFormHarness({ subjective: '   ', plan: 'Plano inicial' });
        const { result, rerender } = renderHook(
            (props: { disabled?: boolean; dictationActive?: boolean }) =>
                useEvolutionAiImprovement({ ...form.params, ...props }),
            { initialProps: { disabled: false, dictationActive: false } },
        );

        act(() => result.current.fields.subjective.button.onClick());
        expect(mocks.improveText).not.toHaveBeenCalled();

        rerender({ disabled: true, dictationActive: false });
        expect(result.current.fields.plan.button.state).toBe('disabled');
        expect(result.current.fields.plan.button.disabledReason).toContain(
            'enquanto a evolução está sendo salva',
        );
        act(() => result.current.fields.plan.button.onClick());
        expect(mocks.improveText).not.toHaveBeenCalled();

        rerender({ disabled: false, dictationActive: true });
        expect(result.current.fields.plan.button.state).toBe('disabled');
        expect(result.current.fields.plan.button.disabledReason).toContain(
            'Finalize o ditado em andamento',
        );
        act(() => result.current.fields.plan.button.onClick());
        expect(mocks.improveText).not.toHaveBeenCalled();
    });

    it('desabilita todos os campos e informa o horário de renovação quando o limite foi atingido', () => {
        const form = createFormHarness({ plan: 'Plano inicial' });
        const resetAt = '2026-12-27T21:45:00.000Z';
        const resetLabel = new Date(resetAt).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
        });

        const { result } = renderHook(() =>
            useEvolutionAiImprovement({
                ...form.params,
                limitReached: true,
                limitResetAt: resetAt,
            }),
        );

        for (const field of Object.keys(result.current.fields) as EvolutionDictationField[]) {
            expect(result.current.fields[field].button.state).toBe('disabled');
            expect(result.current.fields[field].button.disabledReason).toBe(
                `Limite de melhorias com IA atingido. Disponível novamente às ${resetLabel}.`,
            );
            act(() => result.current.fields[field].button.onClick());
        }
        expect(mocks.improveText).not.toHaveBeenCalled();
    });

    it('bloqueia duplo clique síncrono, descarta resposta se usuário editar durante o processamento e aborta ao desmontar', async () => {
        const form = createFormHarness({ subjective: 'texto inicial' });
        let resolveFirst: (value: { improvedText: string }) => void = () => undefined;
        let receivedSignal: AbortSignal | undefined;
        mocks.improveText.mockImplementation((payload: { signal?: AbortSignal }) => {
            receivedSignal = payload.signal;
            return new Promise<{ improvedText: string }>((resolve) => {
                resolveFirst = resolve;
            });
        });

        const { result, unmount } = renderHook(() => useEvolutionAiImprovement(form.params));

        act(() => {
            result.current.fields.subjective.button.onClick();
            result.current.fields.subjective.button.onClick();
        });
        expect(mocks.improveText).toHaveBeenCalledTimes(1);

        // Simula médico editando o campo enquanto a IA responde
        form.values.subjective = 'texto mais recente digitado pelo médico';
        await act(async () => {
            resolveFirst({ improvedText: 'texto obsoleto da IA' });
            await Promise.resolve();
        });
        expect(form.values.subjective).toBe('texto mais recente digitado pelo médico');
        expect(form.setValue).not.toHaveBeenCalled();
        expect(latestToast()).toMatchObject({
            variant: 'info',
            title: 'Sugestão da IA descartada',
        });

        // Nova chamada abortada ao desmontar o formulário
        mocks.improveText.mockImplementation((payload: { signal?: AbortSignal }) => {
            receivedSignal = payload.signal;
            return new Promise<{ improvedText: string }>((resolve) => {
                resolveFirst = resolve;
            });
        });
        act(() => result.current.fields.subjective.button.onClick());
        expect(receivedSignal?.aborted).toBe(false);
        unmount();
        expect(receivedSignal?.aborted).toBe(true);
        await act(async () => {
            resolveFirst({ improvedText: 'resposta após desmontar' });
            await Promise.resolve();
        });
        expect(form.setValue).not.toHaveBeenCalled();
    });
});
