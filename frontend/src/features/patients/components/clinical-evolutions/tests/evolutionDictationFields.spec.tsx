import {
    buildClinicalEvolutionFormValues,
    type ClinicalEvolutionFormValues,
} from '@/features/patients/schemas/clinicalEvolutionSchemas';
import type { EvolutionAiImprovementController } from '@/features/patients/hooks/useEvolutionAiImprovement';
import {
    EVOLUTION_DICTATION_FIELDS,
    EVOLUTION_DICTATION_FIELDS_CONFIG,
    useEvolutionDictation,
} from '@/features/patients/hooks/useEvolutionDictation';
import { EvolutionMetadataSection } from '../sections/EvolutionMetadataSection';
import { EvolutionSoapSection } from '../sections/EvolutionSoapSection';
import {
    installSpeechRecognitionMock,
    type SpeechRecognitionMockHandle,
} from '@/test/speechRecognitionMock';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useFieldArray, useForm } from 'react-hook-form';
import { afterEach, describe, expect, it } from 'vitest';

function buildAiImprovementStub(): EvolutionAiImprovementController {
    const fields = {} as EvolutionAiImprovementController['fields'];
    for (const field of EVOLUTION_DICTATION_FIELDS) {
        fields[field] = {
            button: {
                label: EVOLUTION_DICTATION_FIELDS_CONFIG[field].label,
                state: 'idle',
                onClick: () => undefined,
            },
            undo: null,
            onUndo: () => undefined,
        };
    }
    return { activeField: null, fields };
}

function DictationHarness() {
    const form = useForm<ClinicalEvolutionFormValues>({
        defaultValues: {
            ...buildClinicalEvolutionFormValues(null, '', '2026-12-22T10:00'),
            chiefComplaint: 'Cefaleia',
        },
    });
    const dictation = useEvolutionDictation({
        getValues: form.getValues,
        setValue: form.setValue,
        trigger: form.trigger,
    });
    const diagnosesArray = useFieldArray({ control: form.control, name: 'diagnoses' });
    const aiImprovement = buildAiImprovementStub();

    return (
        <form>
            <EvolutionMetadataSection
                control={form.control}
                register={form.register}
                errors={form.formState.errors}
                departmentOptions={[]}
                onDepartmentSelect={() => undefined}
                dictation={dictation}
                aiImprovement={aiImprovement}
            />
            <EvolutionSoapSection
                control={form.control}
                register={form.register}
                errors={form.formState.errors}
                diagnosesArray={diagnosesArray}
                onMarkPrimaryDiagnosis={() => undefined}
                dictation={dictation}
                aiImprovement={aiImprovement}
            />
        </form>
    );
}

describe('[INTEGRATION TEST]: ditado por campo na evolução clínica', () => {
    let mock: SpeechRecognitionMockHandle | null = null;

    afterEach(() => {
        mock?.restore();
        mock = null;
    });

    it('exibe microfone nos cinco campos e insere o texto ditado no campo correto', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        render(<DictationHarness />);

        const subjectiveButton = await screen.findByRole('button', {
            name: 'Iniciar ditado por voz em Subjetivo',
        });
        expect(subjectiveButton).toBeEnabled();
        expect(
            screen.getByRole('button', { name: 'Iniciar ditado por voz em Queixa principal' }),
        ).toBeEnabled();
        expect(
            screen.getByRole('button', { name: 'Iniciar ditado por voz em Objetivo' }),
        ).toBeEnabled();
        expect(
            screen.getByRole('button', { name: 'Iniciar ditado por voz em Avaliação' }),
        ).toBeEnabled();
        expect(
            screen.getByRole('button', { name: 'Iniciar ditado por voz em Plano' }),
        ).toBeEnabled();

        fireEvent.click(subjectiveButton);
        await waitFor(() => expect(mock?.instances).toHaveLength(1));
        const instance = mock.instances[0];
        expect(instance.processLocally).toBe(true);

        const subjectiveField = screen.getByLabelText(/S — Subjetivo/) as HTMLTextAreaElement;
        act(() => {
            instance.emitResults(
                [
                    { transcript: 'paciente relata dor', isFinal: true },
                    { transcript: 'há três', isFinal: false },
                ],
                0,
            );
        });
        expect(subjectiveField.value).toBe('paciente relata dor');
        expect(screen.getByText('há três')).toBeInTheDocument();

        act(() => {
            instance.emitResults(
                [
                    { transcript: 'paciente relata dor', isFinal: true },
                    { transcript: 'há três dias', isFinal: true },
                ],
                1,
            );
        });
        expect(subjectiveField.value).toBe('paciente relata dor há três dias');

        const stopButton = screen.getByRole('button', {
            name: 'Parar ditado por voz em Subjetivo',
        });
        fireEvent.click(stopButton);
        expect(instance.stop).toHaveBeenCalledTimes(1);
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Finalizando ditado por voz em Subjetivo' }),
            ).toBeDisabled(),
        );

        act(() => instance.emitEnd());
        await screen.findByRole('button', { name: 'Iniciar ditado por voz em Subjetivo' });
        expect(subjectiveField.value).toBe('paciente relata dor há três dias');
        expect(
            screen.getByRole('button', { name: 'Iniciar ditado por voz em Queixa principal' }),
        ).toBeEnabled();
    });

    it('acrescenta o texto ditado à queixa principal existente', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        render(<DictationHarness />);

        const chiefButton = await screen.findByRole('button', {
            name: 'Iniciar ditado por voz em Queixa principal',
        });
        fireEvent.click(chiefButton);
        await waitFor(() => expect(mock?.instances).toHaveLength(1));

        act(() => {
            mock?.instances[0].emitResults([{ transcript: 'há três dias', isFinal: true }], 0);
        });
        const chiefField = screen.getByLabelText(
            /Queixa principal \/ motivo da consulta/,
        ) as HTMLInputElement;
        expect(chiefField.value).toBe('Cefaleia há três dias');
        expect(chiefField).toHaveAttribute('maxlength', '200');
    });

    it('deixa os microfones desabilitados em dispositivos sem suporte', async () => {
        render(<DictationHarness />);

        const disabledButton = await screen.findByRole('button', {
            name: 'Ditado por voz indisponível em Subjetivo',
        });
        expect(disabledButton).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'Ditado por voz indisponível em Queixa principal' }),
        ).toBeDisabled();
    });
});
