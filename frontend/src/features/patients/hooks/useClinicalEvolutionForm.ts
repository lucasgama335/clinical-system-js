import {
    useClinicalEvolutionAiLimit,
    useCreatePatientClinicalEvolution,
    useUpdatePatientClinicalEvolution,
} from '@/features/patients/api/clinicalEvolutionsApi';
import {
    getApiErrorMessage,
    getApiValidationErrors,
    isApiErrorStatus,
} from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, type FieldErrors, type FieldPath } from 'react-hook-form';
import { useBlocker } from 'react-router';
import {
    buildClinicalEvolutionFormValues,
    clinicalEvolutionFormSchema,
    toCreateClinicalEvolutionPayload,
    toUpdateClinicalEvolutionPayload,
    type ClinicalEvolutionFormValues,
} from '../schemas/clinicalEvolutionSchemas';
import { useEvolutionAiImprovement } from './useEvolutionAiImprovement';
import { useEvolutionDictation } from './useEvolutionDictation';
import type {
    ApiClinicalEvolutionDepartment,
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientClinicalEvolution,
} from '../types';
import { toDateTimeLocalInputValue } from '../utils/clinicalEvolutions';

const SIMPLE_FORM_FIELDS = new Set<keyof ClinicalEvolutionFormValues>([
    'consultationType',
    'departmentId',
    'occurredAt',
    'chiefComplaint',
    'subjective',
    'objective',
    'assessment',
    'plan',
    'diagnoses',
]);

const NESTED_FIELD_PATTERNS: readonly RegExp[] = [
    /^diagnoses\.\d+\.(code|description|isPrimary)$/,
    /^vitalSigns\.(systolicBp|diastolicBp|heartRate|respiratoryRate|temperatureCelsius|oxygenSaturation|weightKg|heightCm|capillaryGlucoseMgDl)$/,
];

function buildDepartmentOptions(
    availableDepartments: readonly ApiClinicalEvolutionDepartmentOption[],
    existingDepartment: ApiClinicalEvolutionDepartment | null | undefined,
): ApiClinicalEvolutionDepartmentOption[] {
    const byId = new Map<string, ApiClinicalEvolutionDepartmentOption>();
    for (const dept of availableDepartments) {
        byId.set(dept.id, { id: dept.id, name: dept.name });
    }
    if (existingDepartment?.id && !byId.has(existingDepartment.id)) {
        byId.set(existingDepartment.id, {
            id: existingDepartment.id,
            name: existingDepartment.name,
        });
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

interface UseClinicalEvolutionFormParams {
    patientId: string;
    currentUserId: string | undefined;
    existingEvolution: ApiPatientClinicalEvolution | null;
    availableDepartments: readonly ApiClinicalEvolutionDepartmentOption[];
    defaultDepartmentId?: string;
    onCancel: () => void;
    onSaved: () => void;
}

export function useClinicalEvolutionForm({
    patientId,
    currentUserId,
    existingEvolution,
    availableDepartments,
    defaultDepartmentId = '',
    onCancel,
    onSaved,
}: UseClinicalEvolutionFormParams) {
    const isEditing = Boolean(existingEvolution);
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreatePatientClinicalEvolution();
    const updateMutation = useUpdatePatientClinicalEvolution();
    const aiLimitQuery = useClinicalEvolutionAiLimit();
    const [initialOccurredAt] = useState<string>(() => toDateTimeLocalInputValue(new Date()));
    const [conflictMessage, setConflictMessage] = useState<string | null>(null);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);
    const [confirmingReload, setConfirmingReload] = useState(false);
    const [isImprovingAi, setIsImprovingAi] = useState(false);
    const [showVitals, setShowVitals] = useState<boolean>(() =>
        Boolean(existingEvolution?.vitalSigns),
    );
    const [initialFormValues] = useState<ClinicalEvolutionFormValues>(() =>
        buildClinicalEvolutionFormValues(existingEvolution, defaultDepartmentId, initialOccurredAt),
    );
    const editServerValues = useMemo<ClinicalEvolutionFormValues | undefined>(
        () => (existingEvolution ? buildClinicalEvolutionFormValues(existingEvolution) : undefined),
        [existingEvolution],
    );
    const form = useForm<ClinicalEvolutionFormValues>({
        resolver: zodResolver(clinicalEvolutionFormSchema),
        mode: 'onTouched',
        defaultValues: initialFormValues,
        values: editServerValues,
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });
    const { getFieldState, getValues, setValue, trigger, watch } = form;
    useEffect(() => {
        if (isEditing || !defaultDepartmentId) return;
        if (!getFieldState('departmentId').isDirty && getValues('departmentId') === '') {
            setValue('departmentId', defaultDepartmentId, { shouldDirty: false });
        }
    }, [isEditing, defaultDepartmentId, getFieldState, getValues, setValue]);
    const diagnosesArray = useFieldArray({
        control: form.control,
        name: 'diagnoses',
    });
    const departmentOptions = buildDepartmentOptions(
        availableDepartments,
        existingEvolution?.department,
    );
    const { errors, isDirty } = form.formState;
    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const dictation = useEvolutionDictation({
        getValues,
        setValue,
        trigger,
        disabled: isSubmitting || isImprovingAi,
        disabledReason: isImprovingAi
            ? 'Aguarde a melhoria de texto com IA terminar para usar o ditado.'
            : undefined,
    });
    const aiImprovement = useEvolutionAiImprovement({
        patientId,
        getValues,
        setValue,
        trigger,
        watch,
        disabled: isSubmitting,
        dictationActive: dictation.activeField !== null,
        limitReached: (aiLimitQuery.data?.remaining ?? 1) <= 0,
        limitResetAt: aiLimitQuery.data?.resetAt ?? null,
        onProcessingChange: setIsImprovingAi,
    });
    const isEditingThirdParty = Boolean(
        existingEvolution &&
        currentUserId &&
        existingEvolution.author?.id &&
        existingEvolution.author.id !== currentUserId,
    );
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            isDirty && currentLocation.pathname !== nextLocation.pathname,
    );
    useEffect(() => {
        if (!isDirty) return;
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);
    const handleMarkPrimaryDiagnosis = (targetIndex: number) => {
        const currentItems = getValues('diagnoses');
        const nextChecked = !currentItems[targetIndex]?.isPrimary;
        currentItems.forEach((_, idx) => {
            setValue(`diagnoses.${idx}.isPrimary`, idx === targetIndex ? nextChecked : false, {
                shouldDirty: true,
                shouldValidate: false,
            });
        });
        void form.trigger('diagnoses');
    };
    const applyBackendValidationErrors = (error: unknown): boolean => {
        const fieldErrors = getApiValidationErrors(error);
        if (fieldErrors.length === 0) return false;
        let mappedAny = false;
        for (const item of fieldErrors) {
            if (!item.field || !item.message) continue;
            const fieldName = item.field;
            if (fieldName.startsWith('vitalSigns.')) {
                setShowVitals(true);
            }
            if (NESTED_FIELD_PATTERNS.some((pattern) => pattern.test(fieldName))) {
                form.setError(fieldName as FieldPath<ClinicalEvolutionFormValues>, {
                    type: 'server',
                    message: item.message,
                });
                mappedAny = true;
                continue;
            }
            const field = fieldName as keyof ClinicalEvolutionFormValues;
            if (SIMPLE_FORM_FIELDS.has(field)) {
                form.setError(field, { type: 'server', message: item.message });
                mappedAny = true;
            }
        }
        return mappedAny;
    };
    const onInvalid = (fieldErrors: FieldErrors<ClinicalEvolutionFormValues>) => {
        if (fieldErrors.vitalSigns) {
            setShowVitals(true);
        }
        addToast({
            variant: 'error',
            title: 'Revise os campos da evolução clínica',
            description:
                'Existem campos obrigatórios não preenchidos ou com formato inválido destacados abaixo.',
        });
    };
    const onSubmit = async (values: ClinicalEvolutionFormValues) => {
        setConflictMessage(null);
        setConfirmingDiscard(false);
        try {
            if (isEditing && existingEvolution) {
                const patchPayload = toUpdateClinicalEvolutionPayload(values, existingEvolution);
                if (!patchPayload) {
                    addToast({
                        variant: 'info',
                        title: 'Nenhuma alteração detectada',
                        description: 'A evolução clínica já está atualizada.',
                    });
                    onSaved();
                    return;
                }
                await updateMutation.mutateAsync({
                    patientId,
                    evolutionId: existingEvolution.id,
                    payload: patchPayload,
                });
                addToast({
                    variant: 'success',
                    title: 'Evolução clínica atualizada',
                    description: 'As alterações foram salvas e registradas na timeline clínica.',
                });
                onSaved();
                return;
            }
            const payload = toCreateClinicalEvolutionPayload(values);
            await createMutation.mutateAsync({ patientId, payload });
            addToast({
                variant: 'success',
                title: 'Evolução clínica registrada',
                description: 'O atendimento SOAP foi salvo no prontuário do paciente.',
            });
            onSaved();
        } catch (err) {
            if (isEditing && isApiErrorStatus(err, 409)) {
                const message = getApiErrorMessage(
                    err,
                    'Esta evolução clínica foi alterada por outro profissional enquanto você editava. Recarregue os dados e tente novamente.',
                );
                setConflictMessage(message);
                if (typeof window !== 'undefined') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
                addToast({
                    variant: 'error',
                    title: 'Conflito de edição',
                    description: message,
                });
                return;
            }
            const mapped = applyBackendValidationErrors(err);
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar a evolução clínica'
                    : 'Não foi possível registrar a evolução clínica',
                description: mapped
                    ? 'Revise os campos destacados no formulário.'
                    : getApiErrorMessage(err),
            });
        }
    };
    const handleRequestCancel = () => {
        if (!isDirty) {
            onCancel();
            return;
        }
        setConfirmingDiscard(true);
        if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };
    return {
        isEditing,
        isEditingThirdParty,
        control: form.control,
        register: form.register,
        setValue: form.setValue,
        submitHandler: form.handleSubmit(onSubmit, onInvalid),
        errors,
        isDirty,
        isSubmitting,
        dictation,
        aiImprovement,
        aiLimit: aiLimitQuery.data,
        isAiLimitLoading: aiLimitQuery.isLoading,
        diagnosesArray,
        departmentOptions,
        blocker,
        showVitals,
        setShowVitals,
        conflictMessage,
        setConflictMessage,
        confirmingDiscard,
        setConfirmingDiscard,
        confirmingReload,
        setConfirmingReload,
        handleMarkPrimaryDiagnosis,
        handleRequestCancel,
    };
}
