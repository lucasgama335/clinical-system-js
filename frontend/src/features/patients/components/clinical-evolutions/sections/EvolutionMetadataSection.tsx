import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import type { ApiClinicalEvolutionDepartmentOption } from '@/features/patients/types';
import type { EvolutionAiImprovementController } from '@/features/patients/hooks/useEvolutionAiImprovement';
import type { EvolutionDictationController } from '@/features/patients/hooks/useEvolutionDictation';
import { CONSULTATION_TYPE_OPTIONS } from '@/features/patients/utils/clinicalEvolutions';
import { DictationButton, DictationInterimPreview } from '@/shared/components/ui/DictationButton';
import {
    EvolutionAiImprovementNotice,
    ImproveTextButton,
} from '../EvolutionAiControls';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Building2, Stethoscope } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

interface EvolutionMetadataSectionProps {
    control: Control<ClinicalEvolutionFormValues>;
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    departmentOptions: readonly ApiClinicalEvolutionDepartmentOption[];
    onDepartmentSelect: (departmentId: string) => void;
    dictation: EvolutionDictationController;
    aiImprovement: EvolutionAiImprovementController;
}

export function EvolutionMetadataSection({
    control,
    register,
    errors,
    departmentOptions,
    onDepartmentSelect,
    dictation,
    aiImprovement,
}: EvolutionMetadataSectionProps) {
    const [deptSearch, setDeptSearch] = useState('');
    const watchedDepartmentId = useWatch({ control, name: 'departmentId' }) ?? '';
    const chiefComplaintValue = useWatch({ control, name: 'chiefComplaint' }) ?? '';
    const chiefComplaintAi = aiImprovement.fields.chiefComplaint;
    const chiefComplaintAiEmpty = chiefComplaintValue.trim().length === 0;
    const chiefComplaintAiState =
        chiefComplaintAiEmpty && chiefComplaintAi.button.state === 'idle'
            ? 'disabled'
            : chiefComplaintAi.button.state;
    const chiefComplaintAiDisabledReason = chiefComplaintAiEmpty
        ? 'Digite o texto do campo para melhorar com IA.'
        : chiefComplaintAi.button.disabledReason;
    const { ref: registerChiefComplaintRef, ...chiefComplaintRegistration } =
        register('chiefComplaint');
    const chiefComplaintControl = dictation.fields.chiefComplaint.button;
    const bindChiefComplaintRef = dictation.fields.chiefComplaint.bindRef;
    const chiefComplaintInterimText = dictation.fields.chiefComplaint.interimText;
    const chiefComplaintRef = useCallback(
        (element: HTMLInputElement | null) => {
            registerChiefComplaintRef(element);
            bindChiefComplaintRef(element);
        },
        [registerChiefComplaintRef, bindChiefComplaintRef],
    );

    const selectedDepartmentOption: AsyncSearchComboboxOption | null = useMemo(() => {
        const matched = departmentOptions.find((d) => d.id === watchedDepartmentId);
        if (!matched) return null;
        return { id: matched.id, label: matched.name };
    }, [departmentOptions, watchedDepartmentId]);

    const filteredDepartmentOptions = useMemo(() => {
        const needle = normalizeTextForSearch(deptSearch);
        if (!needle) return [];
        return departmentOptions
            .filter((dept) => normalizeTextForSearch(dept.name).includes(needle))
            .map((dept) => ({ id: dept.id, label: dept.name }));
    }, [departmentOptions, deptSearch]);

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <Stethoscope
                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                    aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Contexto do atendimento
                </h3>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-start">
                <Select
                    label="Tipo de atendimento"
                    requiredMark
                    error={errors.consultationType?.message}
                    {...register('consultationType')}
                >
                    {CONSULTATION_TYPE_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </Select>
                <div className="space-y-1.5">
                    <input type="hidden" {...register('departmentId')} />
                    <AsyncSearchCombobox
                        label="Departamento / especialidade"
                        minSearchLength={1}
                        searchValue={deptSearch}
                        onSearchChange={setDeptSearch}
                        selectedOption={selectedDepartmentOption}
                        onSelect={(option) => onDepartmentSelect(option?.id ?? '')}
                        options={filteredDepartmentOptions}
                        placeholder="Digite o departamento..."
                        emptyMessage="Nenhum departamento encontrado."
                        error={errors.departmentId?.message}
                        icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {departmentOptions.length === 0
                            ? 'Você não está vinculado a nenhum departamento.'
                            : 'Define visibilidade para colegas do mesmo departamento.'}
                    </p>
                </div>
                <Input
                    label="Data e hora do atendimento"
                    type="datetime-local"
                    requiredMark
                    error={errors.occurredAt?.message}
                    {...register('occurredAt')}
                />
            </div>
            <div className="space-y-1.5">
                <Input
                    {...chiefComplaintRegistration}
                    ref={chiefComplaintRef}
                    label="Queixa principal / motivo da consulta (opcional)"
                    placeholder="Ex.: Cefaleia pulsátil há 3 dias, retorno para avaliação de exames..."
                    maxLength={200}
                    error={errors.chiefComplaint?.message}
                    labelAction={
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <DictationButton {...chiefComplaintControl} />
                            <ImproveTextButton
                                label={chiefComplaintAi.button.label}
                                state={chiefComplaintAiState}
                                disabledReason={chiefComplaintAiDisabledReason}
                                onClick={chiefComplaintAi.button.onClick}
                            />
                        </div>
                    }
                />
                <DictationInterimPreview text={chiefComplaintInterimText} />
                {chiefComplaintAi.undo && (
                    <EvolutionAiImprovementNotice onUndo={chiefComplaintAi.onUndo} />
                )}
            </div>
        </section>
    );
}
