import {
    getApiErrorMessage,
    getApiValidationErrors,
    isApiErrorStatus,
} from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { useBlocker } from 'react-router';
import { useUpsertPatientClinicalProfile } from '@/features/patients/api/clinicalProfileApi';
import {
    buildClinicalProfileFormValues,
    clinicalProfileFormSchema,
    toClinicalProfileApiPayload,
    type AllergyStatusMode,
    type ClinicalProfileFormValues,
} from '../schemas/clinicalProfileSchemas';
import type { ApiPatientClinicalProfile } from '../types';

const SIMPLE_FORM_FIELDS = new Set<keyof ClinicalProfileFormValues>([
    'bloodType',
    'clinicalAlerts',
    'familyHistory',
    'smokingStatus',
    'alcoholUse',
    'physicalActivity',
    'generalClinicalNotes',
]);

const ARRAY_ROOT_FIELDS = new Set<keyof ClinicalProfileFormValues>([
    'allergies',
    'chronicConditions',
    'continuousMedications',
    'pastSurgeries',
]);

const NESTED_ARRAY_FIELD_PATTERNS: readonly RegExp[] = [
    /^allergies\.\d+\.(substance|category|reaction|severity)$/,
    /^chronicConditions\.\d+\.(name|diagnosedYear|status|notes)$/,
    /^continuousMedications\.\d+\.(name|dosage|frequency|notes)$/,
    /^pastSurgeries\.\d+\.(procedure|year|notes)$/,
];

interface UseClinicalProfileFormParams {
    patientId: string;
    existingProfile: ApiPatientClinicalProfile;
    onCancel: () => void;
    onSaved: () => void;
}

export function useClinicalProfileForm({
    patientId,
    existingProfile,
    onCancel,
    onSaved,
}: UseClinicalProfileFormParams) {
    const addToast = useAppStore((s) => s.addToast);
    const upsertMutation = useUpsertPatientClinicalProfile();
    const [conflictMessage, setConflictMessage] = useState<string | null>(null);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);
    const [confirmingReloadOnConflict, setConfirmingReloadOnConflict] = useState(false);
    const [initialValues] = useState<ClinicalProfileFormValues>(() =>
        buildClinicalProfileFormValues(existingProfile),
    );

    const form = useForm<ClinicalProfileFormValues>({
        resolver: zodResolver(clinicalProfileFormSchema),
        mode: 'onTouched',
        defaultValues: initialValues,
    });

    const allergyStatus = useWatch({ control: form.control, name: 'allergyStatus' });

    const allergiesArray = useFieldArray({ control: form.control, name: 'allergies' });
    const conditionsArray = useFieldArray({ control: form.control, name: 'chronicConditions' });
    const medicationsArray = useFieldArray({
        control: form.control,
        name: 'continuousMedications',
    });
    const surgeriesArray = useFieldArray({ control: form.control, name: 'pastSurgeries' });

    const { errors, isDirty } = form.formState;

    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            isDirty && currentLocation.pathname !== nextLocation.pathname,
    );

    // Protege contra fechamento/recarregamento acidental da aba enquanto houver alterações clínicas pendentes
    useEffect(() => {
        if (!isDirty) return;

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    const handleSelectAllergyStatus = (nextStatus: AllergyStatusMode) => {
        form.setValue('allergyStatus', nextStatus, { shouldDirty: true, shouldValidate: true });
        if (nextStatus === 'has_allergies') {
            if (allergiesArray.fields.length === 0) {
                allergiesArray.append({
                    substance: '',
                    category: 'medication',
                    reaction: '',
                    severity: 'moderate',
                });
            }
            return;
        }

        // Remove rascunhos ocultos ao sair de "Possui alergias" para evitar bloqueio silencioso na submissão
        if (allergiesArray.fields.length > 0) {
            allergiesArray.replace([]);
        }
        form.clearErrors('allergies');
    };

    const applyBackendValidationErrors = (error: unknown): boolean => {
        const fieldErrors = getApiValidationErrors(error);
        if (fieldErrors.length === 0) return false;

        let mappedAny = false;
        for (const item of fieldErrors) {
            if (!item.field || !item.message) continue;

            if (item.field === 'hasKnownAllergies') {
                form.setError('allergies', { type: 'server', message: item.message });
                mappedAny = true;
                continue;
            }

            if (NESTED_ARRAY_FIELD_PATTERNS.some((pattern) => pattern.test(item.field!))) {
                form.setError(item.field as FieldPath<ClinicalProfileFormValues>, {
                    type: 'server',
                    message: item.message,
                });
                mappedAny = true;
                continue;
            }

            const field = item.field as keyof ClinicalProfileFormValues;
            if (SIMPLE_FORM_FIELDS.has(field) || ARRAY_ROOT_FIELDS.has(field)) {
                form.setError(field, { type: 'server', message: item.message });
                mappedAny = true;
            }
        }
        return mappedAny;
    };

    const onInvalid = () => {
        addToast({
            variant: 'error',
            title: 'Revise os campos do perfil clínico',
            description:
                'Existem campos obrigatórios não preenchidos ou com formato inválido destacados abaixo.',
        });
    };

    const onSubmit = async (values: ClinicalProfileFormValues) => {
        setConflictMessage(null);
        setConfirmingDiscard(false);

        if (!form.formState.isDirty) {
            addToast({
                variant: 'info',
                title: 'Nenhuma alteração detectada',
                description: 'O perfil clínico do paciente já está atualizado.',
            });
            onSaved();
            return;
        }

        try {
            const payload = toClinicalProfileApiPayload(values, existingProfile);
            const savedProfile = await upsertMutation.mutateAsync({ id: patientId, payload });

            if (savedProfile.updatedAt === existingProfile.updatedAt) {
                addToast({
                    variant: 'info',
                    title: 'Nenhuma alteração efetiva',
                    description: 'O perfil clínico do paciente já estava com esses dados.',
                });
            } else {
                addToast({
                    variant: 'success',
                    title: 'Perfil clínico atualizado',
                    description:
                        'As informações clínicas foram salvas e registradas na timeline do prontuário.',
                });
            }
            onSaved();
        } catch (err) {
            if (isApiErrorStatus(err, 409)) {
                const message = getApiErrorMessage(
                    err,
                    'O perfil clínico foi alterado por outro profissional enquanto você editava. Recarregue os dados e tente novamente.',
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
                title: 'Não foi possível salvar o perfil clínico',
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
        register: form.register,
        submitHandler: form.handleSubmit(onSubmit, onInvalid),
        errors,
        isDirty,
        isPending: upsertMutation.isPending,
        allergyStatus,
        allergiesArray,
        conditionsArray,
        medicationsArray,
        surgeriesArray,
        blocker,
        conflictMessage,
        confirmingDiscard,
        setConfirmingDiscard,
        confirmingReloadOnConflict,
        setConfirmingReloadOnConflict,
        handleSelectAllergyStatus,
        handleRequestCancel,
    };
}
