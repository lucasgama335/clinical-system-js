import { useEvolutionDictation, type EvolutionDictationField } from '../useEvolutionDictation';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { useAppStore } from '@/shared/stores/appStore';
import {
    installSpeechRecognitionMock,
    type SpeechRecognitionMockHandle,
} from '@/test/speechRecognitionMock';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { UseFormGetValues, UseFormSetValue, UseFormTrigger } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type DictationValues = Pick<
    ClinicalEvolutionFormValues,
    'chiefComplaint' | 'subjective' | 'objective' | 'assessment' | 'plan'
>;

function createFormHarness(initial: Partial<DictationValues> = {}) {
    const values: DictationValues = {
        chiefComplaint: '',
        subjective: '',
        objective: '',
        assessment: '',
        plan: '',
        ...initial,
    };
    const getValuesSpy = vi.fn((field: string) => values[field as keyof DictationValues] ?? '');
    const setValueSpy = vi.fn((field: string, value: string) => {
        if (field in values) {
            values[field as keyof DictationValues] = value;
        }
    });
    const triggerSpy = vi.fn(async () => true);
    return {
        values,
        getValuesSpy,
        setValueSpy,
        triggerSpy,
        params: {
            getValues: getValuesSpy as unknown as UseFormGetValues<ClinicalEvolutionFormValues>,
            setValue: setValueSpy as unknown as UseFormSetValue<ClinicalEvolutionFormValues>,
            trigger: triggerSpy as unknown as UseFormTrigger<ClinicalEvolutionFormValues>,
        },
    };
}

describe('[UNIT TEST]: useEvolutionDictation', () => {
    let mock: SpeechRecognitionMockHandle | null = null;

    beforeEach(() => {
        useAppStore.setState({ toasts: [] });
    });

    afterEach(() => {
        mock?.restore();
        mock = null;
    });

    it('dita no campo de Subjetivo, insere no formulário e finaliza ao parar', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const form = createFormHarness();
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));

        await waitFor(() => expect(result.current.capability).toBe('ready'));
        expect(result.current.fields.subjective.button.state).toBe('idle');
        expect(result.current.fields.chiefComplaint.button.state).toBe('idle');

        act(() => result.current.fields.subjective.button.onToggle());
        await waitFor(() =>
            expect(result.current.fields.subjective.button.state).toBe('recording'),
        );
        expect(mock.instances).toHaveLength(1);
        const instance = mock.instances[0];
        expect(instance.processLocally).toBe(true);

        act(() => {
            instance.emitResults(
                [
                    { transcript: 'paciente relata', isFinal: true },
                    { transcript: 'dor', isFinal: false },
                ],
                0,
            );
        });
        expect(form.values.subjective).toBe('paciente relata');
        expect(form.setValueSpy).toHaveBeenCalledWith('subjective', 'paciente relata', {
            shouldDirty: true,
            shouldValidate: false,
        });
        expect(result.current.fields.subjective.interimText).toBe('dor');
        expect(result.current.fields.objective.interimText).toBe('');

        act(() => {
            instance.emitResults(
                [
                    { transcript: 'paciente relata', isFinal: true },
                    { transcript: 'dor há três dias', isFinal: true },
                ],
                1,
            );
        });
        expect(form.values.subjective).toBe('paciente relata dor há três dias');
        expect(result.current.fields.subjective.interimText).toBe('');

        act(() => result.current.fields.subjective.button.onToggle());
        expect(instance.stop).toHaveBeenCalledTimes(1);
        expect(result.current.fields.subjective.button.state).toBe('stopping');
        expect(result.current.fields.objective.button.disabledReason).toMatch(
            /Aguarde a finalização/,
        );

        act(() => instance.emitEnd());
        await waitFor(() => expect(result.current.activeField).toBeNull());
        expect(result.current.status).toBe('idle');
        expect(form.triggerSpy).toHaveBeenCalledWith('subjective');
    });

    it('desabilita os outros campos enquanto um ditado está em andamento', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const form = createFormHarness();
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));
        await waitFor(() => expect(result.current.capability).toBe('ready'));

        act(() => result.current.fields.plan.button.onToggle());
        await waitFor(() => expect(result.current.fields.plan.button.state).toBe('recording'));

        expect(result.current.fields.subjective.button.state).toBe('disabled');
        expect(result.current.fields.subjective.button.disabledReason).toMatch(/Finalize o ditado/);

        act(() => result.current.fields.subjective.button.onToggle());
        expect(mock.instances).toHaveLength(1);
        expect(result.current.activeField).toBe('plan');
    });

    it('respeita o limite de 200 caracteres da queixa principal e encerra o ditado', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const initialText = 'a'.repeat(195);
        const form = createFormHarness({ chiefComplaint: initialText });
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));
        await waitFor(() => expect(result.current.capability).toBe('ready'));

        act(() => result.current.fields.chiefComplaint.button.onToggle());
        await waitFor(() =>
            expect(result.current.fields.chiefComplaint.button.state).toBe('recording'),
        );
        const instance = mock.instances[0];

        act(() => {
            instance.emitResults([{ transcript: 'abcdefghij', isFinal: true }], 0);
        });

        expect(form.values.chiefComplaint).toBe(`${initialText} abcd`);
        expect(form.values.chiefComplaint).toHaveLength(200);
        expect(instance.stop).toHaveBeenCalledTimes(1);
        const limitToasts = useAppStore
            .getState()
            .toasts.filter((toast) => toast.title === 'Limite do campo atingido');
        expect(limitToasts).toHaveLength(1);
        expect(limitToasts[0].variant).toBe('info');

        act(() => instance.emitEnd());
        await waitFor(() => expect(result.current.activeField).toBeNull());
        expect(form.triggerSpy).toHaveBeenCalledWith('chiefComplaint');
    });

    it('mantém o ditado desabilitado em dispositivos sem suporte', async () => {
        const form = createFormHarness();
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));
        await waitFor(() => expect(result.current.capability).toBe('unsupported'));

        const fields: EvolutionDictationField[] = [
            'chiefComplaint',
            'subjective',
            'objective',
            'assessment',
            'plan',
        ];
        for (const field of fields) {
            expect(result.current.fields[field].button.state).toBe('disabled');
            expect(result.current.fields[field].button.disabledReason).toMatch(/não disponível/i);
        }

        act(() => result.current.fields.chiefComplaint.button.onToggle());
        expect(result.current.activeField).toBeNull();
    });

    it('mostra erro e libera os campos quando o microfone é negado', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const form = createFormHarness();
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));
        await waitFor(() => expect(result.current.capability).toBe('ready'));

        act(() => result.current.fields.objective.button.onToggle());
        await waitFor(() => expect(result.current.fields.objective.button.state).toBe('recording'));

        act(() => mock?.instances[0].emitError('not-allowed'));
        await waitFor(() => expect(result.current.activeField).toBeNull());
        expect(result.current.status).toBe('idle');
        const toasts = useAppStore.getState().toasts;
        expect(toasts[toasts.length - 1]).toMatchObject({
            variant: 'error',
            title: 'Microfone não autorizado',
        });
        expect(form.triggerSpy).not.toHaveBeenCalled();
    });

    it('permite cancelar enquanto o pacote de idioma está sendo preparado', async () => {
        mock = installSpeechRecognitionMock({
            availability: 'downloadable',
            installImpl: () => new Promise<boolean>(() => undefined),
        });
        const form = createFormHarness();
        const { result } = renderHook(() => useEvolutionDictation({ ...form.params }));
        await waitFor(() => expect(result.current.capability).toBe('ready'));

        act(() => result.current.fields.subjective.button.onToggle());
        await waitFor(() =>
            expect(result.current.fields.subjective.button.state).toBe('preparing'),
        );
        expect(result.current.fields.objective.button.disabledReason).toMatch(/Aguarde o preparo/);

        act(() => result.current.fields.subjective.button.onToggle());
        await waitFor(() => expect(result.current.activeField).toBeNull());
        expect(result.current.status).toBe('idle');
        expect(result.current.fields.subjective.button.state).toBe('idle');
        expect(result.current.fields.objective.button.state).toBe('idle');
        expect(useAppStore.getState().toasts).toHaveLength(0);
        expect(mock?.instances).toHaveLength(0);
    });

    it('interrompe o ditado sem descartar o texto quando a evolução entra em salvamento', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const form = createFormHarness();
        const { result, rerender } = renderHook(
            ({ disabled }: { disabled: boolean }) =>
                useEvolutionDictation({ ...form.params, disabled }),
            { initialProps: { disabled: false } },
        );
        await waitFor(() => expect(result.current.capability).toBe('ready'));

        act(() => result.current.fields.subjective.button.onToggle());
        await waitFor(() =>
            expect(result.current.fields.subjective.button.state).toBe('recording'),
        );
        const instance = mock.instances[0];

        act(() => {
            instance.emitResults([{ transcript: 'texto já reconhecido', isFinal: true }], 0);
        });
        expect(form.values.subjective).toBe('texto já reconhecido');

        rerender({ disabled: true });
        await waitFor(() => expect(result.current.status).toBe('idle'));
        expect(instance.abort).toHaveBeenCalledTimes(1);
        expect(result.current.activeField).toBeNull();
        expect(result.current.fields.subjective.button.state).toBe('disabled');
        expect(form.values.subjective).toBe('texto já reconhecido');
        expect(form.triggerSpy).not.toHaveBeenCalled();
    });
});
