import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
    Activity,
    AlertCircle,
    AlertTriangle,
    Check,
    FileText,
    HeartPulse,
    Pill,
    Plus,
    RefreshCw,
    Scissors,
    Trash2,
    X,
} from 'lucide-react';
import { useEffect, useId, useState, type TextareaHTMLAttributes } from 'react';
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { useBlocker } from 'react-router';
import { useUpsertPatientClinicalProfile } from '../../api/patientsQueries';
import {
    buildClinicalProfileFormValues,
    clinicalProfileFormSchema,
    toClinicalProfileApiPayload,
    type AllergyStatusMode,
    type ClinicalProfileFormValues,
} from '../../schemas/clinicalProfileSchemas';
import type { ApiPatientClinicalProfile } from '../../types';
import {
    ALCOHOL_USE_OPTIONS,
    ALLERGY_CATEGORY_OPTIONS,
    ALLERGY_SEVERITY_OPTIONS,
    BLOOD_TYPE_OPTIONS,
    CONDITION_STATUS_OPTIONS,
    PHYSICAL_ACTIVITY_OPTIONS,
    SMOKING_STATUS_OPTIONS,
} from '../../utils/clinicalProfile';

interface BackendValidationErrorItem {
    field?: string;
    message?: string;
}

interface BackendErrorResponse {
    message?: string;
    errors?: BackendValidationErrorItem[];
}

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

const ALLERGY_STATUS_CHOICES: readonly {
    value: AllergyStatusMode;
    label: string;
    description: string;
}[] = [
    {
        value: 'not_evaluated',
        label: 'Não avaliado',
        description: 'Ainda não questionado ou pendente de confirmação.',
    },
    {
        value: 'no_known',
        label: 'Nega alergias (NKDA)',
        description: 'Paciente nega alergias medicamentosas ou alimentares.',
    },
    {
        value: 'has_allergies',
        label: 'Possui alergias',
        description: 'Liste cada substância, reação e gravidade abaixo.',
    },
];

interface FieldTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    label: string;
    helperText?: string;
    error?: string;
}

function FieldTextarea({
    label,
    helperText,
    error,
    className,
    rows = 3,
    ...props
}: FieldTextareaProps) {
    const id = useId();
    const errorId = `${id}-error`;
    const helperId = `${id}-helper`;
    const describedBy = error ? errorId : helperText ? helperId : undefined;

    return (
        <div className="space-y-1.5">
            <label
                htmlFor={id}
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
                {label}
            </label>
            <textarea
                id={id}
                rows={rows}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                className={cn(
                    'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-500',
                    error
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-700'
                        : 'border-slate-200 focus:border-brand-600 focus:ring-brand-600/20 dark:border-slate-700 dark:focus:border-brand-400',
                    className,
                )}
                {...props}
            />
            {error ? (
                <p
                    id={errorId}
                    role="alert"
                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </p>
            ) : helperText ? (
                <p id={helperId} className="text-xs text-slate-500 dark:text-slate-400">
                    {helperText}
                </p>
            ) : null}
        </div>
    );
}

interface ClinicalProfileEditFormProps {
    patientId: string;
    existingProfile: ApiPatientClinicalProfile;
    isReloadingLatest: boolean;
    onReloadLatest: () => Promise<void>;
    onCancel: () => void;
    onSaved: () => void;
}

export function ClinicalProfileEditForm({
    patientId,
    existingProfile,
    isReloadingLatest,
    onReloadLatest,
    onCancel,
    onSaved,
}: ClinicalProfileEditFormProps) {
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
    const allergiesListError = errors.allergies?.message ?? errors.allergies?.root?.message;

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
        if (!axios.isAxiosError<BackendErrorResponse>(error)) return false;
        const fieldErrors = error.response?.data?.errors;
        if (!Array.isArray(fieldErrors) || fieldErrors.length === 0) return false;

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
            if (axios.isAxiosError(err) && err.response?.status === 409) {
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

    return (
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} noValidate className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        {existingProfile.exists
                            ? 'Editar perfil clínico fixo'
                            : 'Preencher perfil clínico fixo'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Alergias e alertas críticos aparecem automaticamente no cabeçalho do
                        prontuário para perfis clínicos.
                    </p>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={upsertMutation.isPending}
                        onClick={handleRequestCancel}
                        leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="submit"
                        size="sm"
                        loading={upsertMutation.isPending}
                        leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Salvar perfil
                    </Button>
                </div>
            </div>

            {confirmingDiscard && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle
                            className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                            <p className="font-semibold">Descartar alterações não salvas?</p>
                            <p className="text-xs sm:text-sm opacity-90">
                                As edições feitas neste formulário clínico serão perdidas.
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmingDiscard(false)}
                        >
                            Continuar editando
                        </Button>
                        <Button type="button" variant="danger" size="sm" onClick={onCancel}>
                            Descartar alterações
                        </Button>
                    </div>
                </div>
            )}

            {conflictMessage && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle
                            className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                            <p className="font-semibold">
                                Perfil clínico modificado por outro profissional
                            </p>
                            <p className="text-xs sm:text-sm opacity-90">{conflictMessage}</p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isReloadingLatest}
                        onClick={() => {
                            if (isDirty) {
                                setConfirmingReloadOnConflict(true);
                            } else {
                                void onReloadLatest();
                            }
                        }}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="self-start sm:self-auto shrink-0"
                    >
                        Recarregar versão atual
                    </Button>
                </div>
            )}

            {/* 1. Segurança crítica: tipo sanguíneo, alergias e alertas */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <AlertTriangle
                        className="h-4 w-4 text-rose-600 dark:text-rose-400"
                        aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Alergias, tipo sanguíneo e alertas críticos
                    </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                        label="Tipo sanguíneo (opcional)"
                        error={errors.bloodType?.message}
                        {...form.register('bloodType')}
                    >
                        <option value="">Não informado</option>
                        {BLOOD_TYPE_OPTIONS.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="space-y-2.5">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        Status de alergias
                    </span>
                    <div
                        role="group"
                        aria-label="Status de alergias do paciente"
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                    >
                        {ALLERGY_STATUS_CHOICES.map((option) => {
                            const selected = allergyStatus === option.value;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => handleSelectAllergyStatus(option.value)}
                                    className={cn(
                                        'flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer',
                                        selected
                                            ? option.value === 'has_allergies'
                                                ? 'border-rose-600 bg-rose-50/70 text-rose-950 ring-1 ring-rose-600/20 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-100'
                                                : option.value === 'no_known'
                                                  ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-600/20 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-100'
                                                  : 'border-brand-700 bg-brand-50/70 text-brand-950 ring-1 ring-brand-700/20 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span className="text-xs sm:text-sm font-semibold">
                                        {option.label}
                                    </span>
                                    <span className="mt-0.5 text-[11px] opacity-80">
                                        {option.description}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {allergyStatus === 'has_allergies' && (
                    <div className="space-y-3 rounded-xl border border-rose-200/80 bg-rose-50/30 p-4 dark:border-rose-900/50 dark:bg-rose-950/15">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                Alergias registradas ({allergiesArray.fields.length})
                            </p>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={allergiesArray.fields.length >= 50}
                                onClick={() =>
                                    allergiesArray.append({
                                        substance: '',
                                        category: 'medication',
                                        reaction: '',
                                        severity: 'moderate',
                                    })
                                }
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Adicionar alergia
                            </Button>
                        </div>

                        {allergiesListError && (
                            <p
                                role="alert"
                                className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                            >
                                <AlertCircle
                                    className="h-3.5 w-3.5 mt-0.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{allergiesListError}</span>
                            </p>
                        )}

                        <div className="space-y-3">
                            {allergiesArray.fields.map((field, index) => (
                                <div
                                    key={field.id}
                                    className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 space-y-3"
                                >
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                        <div className="sm:col-span-5">
                                            <Input
                                                label="Substância / agente"
                                                placeholder="Ex.: Dipirona, Penicilina, Látex..."
                                                maxLength={120}
                                                requiredMark
                                                error={
                                                    errors.allergies?.[index]?.substance?.message
                                                }
                                                {...form.register(`allergies.${index}.substance`)}
                                            />
                                        </div>
                                        <div className="sm:col-span-3">
                                            <Select
                                                label="Categoria"
                                                error={errors.allergies?.[index]?.category?.message}
                                                {...form.register(`allergies.${index}.category`)}
                                            >
                                                {ALLERGY_CATEGORY_OPTIONS.map(([val, lbl]) => (
                                                    <option key={val} value={val}>
                                                        {lbl}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <div className="sm:col-span-3">
                                            <Select
                                                label="Gravidade"
                                                error={errors.allergies?.[index]?.severity?.message}
                                                {...form.register(`allergies.${index}.severity`)}
                                            >
                                                {ALLERGY_SEVERITY_OPTIONS.map(([val, lbl]) => (
                                                    <option key={val} value={val}>
                                                        {lbl}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <div className="sm:col-span-1 flex items-end justify-end">
                                            <button
                                                type="button"
                                                onClick={() => allergiesArray.remove(index)}
                                                aria-label={`Remover alergia ${index + 1}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                    <Input
                                        label="Reação observada (opcional)"
                                        placeholder="Ex.: Urticária generalizada, angioedema, broncoespasmo..."
                                        maxLength={200}
                                        error={errors.allergies?.[index]?.reaction?.message}
                                        {...form.register(`allergies.${index}.reaction`)}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <FieldTextarea
                    label="Alertas clínicos de destaque (opcional)"
                    placeholder="Ex.: Uso de marcapasso, risco elevado de queda, anticoagulação plena, via aérea difícil..."
                    helperText="Exibido em destaque no cabeçalho fixo do prontuário para a equipe clínica."
                    rows={2}
                    maxLength={500}
                    error={errors.clinicalAlerts?.message}
                    {...form.register('clinicalAlerts')}
                />
            </section>

            {/* 2. Medicamentos de uso contínuo */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                        <Pill
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Medicamentos de uso contínuo ({medicationsArray.fields.length})
                        </h3>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={medicationsArray.fields.length >= 60}
                        onClick={() =>
                            medicationsArray.append({
                                name: '',
                                dosage: '',
                                frequency: '',
                                notes: '',
                            })
                        }
                        leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Adicionar medicamento
                    </Button>
                </div>

                {medicationsArray.fields.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhum medicamento contínuo adicionado.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {medicationsArray.fields.map((field, index) => (
                            <div
                                key={field.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-5">
                                        <Input
                                            label="Medicamento"
                                            placeholder="Ex.: Losartana potássica"
                                            maxLength={150}
                                            requiredMark
                                            error={
                                                errors.continuousMedications?.[index]?.name?.message
                                            }
                                            {...form.register(
                                                `continuousMedications.${index}.name`,
                                            )}
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Input
                                            label="Dosagem (opcional)"
                                            placeholder="Ex.: 50 mg"
                                            maxLength={80}
                                            error={
                                                errors.continuousMedications?.[index]?.dosage
                                                    ?.message
                                            }
                                            {...form.register(
                                                `continuousMedications.${index}.dosage`,
                                            )}
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Input
                                            label="Frequência (opcional)"
                                            placeholder="Ex.: 1x ao dia (manhã)"
                                            maxLength={100}
                                            error={
                                                errors.continuousMedications?.[index]?.frequency
                                                    ?.message
                                            }
                                            {...form.register(
                                                `continuousMedications.${index}.frequency`,
                                            )}
                                        />
                                    </div>
                                    <div className="sm:col-span-1 flex items-end justify-end">
                                        <button
                                            type="button"
                                            onClick={() => medicationsArray.remove(index)}
                                            aria-label={`Remover medicamento ${index + 1}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <Input
                                    label="Observações (opcional)"
                                    placeholder="Ex.: Tomar em jejum, ajuste recente de dose..."
                                    maxLength={300}
                                    error={errors.continuousMedications?.[index]?.notes?.message}
                                    {...form.register(`continuousMedications.${index}.notes`)}
                                />
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* 3. Condições crônicas e comorbidades */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                        <HeartPulse
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Condições crônicas e comorbidades ({conditionsArray.fields.length})
                        </h3>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={conditionsArray.fields.length >= 50}
                        onClick={() =>
                            conditionsArray.append({
                                name: '',
                                diagnosedYear: '',
                                status: 'active',
                                notes: '',
                            })
                        }
                        leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Adicionar condição
                    </Button>
                </div>

                {conditionsArray.fields.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma condição crônica adicionada.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {conditionsArray.fields.map((field, index) => (
                            <div
                                key={field.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-5">
                                        <Input
                                            label="Condição / diagnóstico"
                                            placeholder="Ex.: Hipertensão Arterial Sistêmica, DM tipo 2..."
                                            maxLength={150}
                                            requiredMark
                                            error={errors.chronicConditions?.[index]?.name?.message}
                                            {...form.register(`chronicConditions.${index}.name`)}
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Select
                                            label="Status"
                                            error={
                                                errors.chronicConditions?.[index]?.status?.message
                                            }
                                            {...form.register(`chronicConditions.${index}.status`)}
                                        >
                                            {CONDITION_STATUS_OPTIONS.map(([val, lbl]) => (
                                                <option key={val} value={val}>
                                                    {lbl}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Input
                                            label="Ano diagnóstico (opcional)"
                                            placeholder="Ex.: 2019"
                                            inputMode="numeric"
                                            maxLength={4}
                                            error={
                                                errors.chronicConditions?.[index]?.diagnosedYear
                                                    ?.message
                                            }
                                            {...form.register(
                                                `chronicConditions.${index}.diagnosedYear`,
                                            )}
                                        />
                                    </div>
                                    <div className="sm:col-span-1 flex items-end justify-end">
                                        <button
                                            type="button"
                                            onClick={() => conditionsArray.remove(index)}
                                            aria-label={`Remover condição ${index + 1}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <Input
                                    label="Observações (opcional)"
                                    placeholder="Ex.: Acompanhamento semestral com cardiologista..."
                                    maxLength={300}
                                    error={errors.chronicConditions?.[index]?.notes?.message}
                                    {...form.register(`chronicConditions.${index}.notes`)}
                                />
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* 4. Cirurgias, internações e histórico familiar */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                        <Scissors
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Cirurgias, internações e histórico familiar
                        </h3>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={surgeriesArray.fields.length >= 50}
                        onClick={() =>
                            surgeriesArray.append({
                                procedure: '',
                                year: '',
                                notes: '',
                            })
                        }
                        leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Adicionar cirurgia / internação
                    </Button>
                </div>

                {surgeriesArray.fields.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma cirurgia ou internação prévia adicionada.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {surgeriesArray.fields.map((field, index) => (
                            <div
                                key={field.id}
                                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-8">
                                        <Input
                                            label="Procedimento ou internação"
                                            placeholder="Ex.: Colecistectomia videolaparoscópica, Apendicectomia..."
                                            maxLength={160}
                                            requiredMark
                                            error={
                                                errors.pastSurgeries?.[index]?.procedure?.message
                                            }
                                            {...form.register(`pastSurgeries.${index}.procedure`)}
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Input
                                            label="Ano (opcional)"
                                            placeholder="Ex.: 2021"
                                            inputMode="numeric"
                                            maxLength={4}
                                            error={errors.pastSurgeries?.[index]?.year?.message}
                                            {...form.register(`pastSurgeries.${index}.year`)}
                                        />
                                    </div>
                                    <div className="sm:col-span-1 flex items-end justify-end">
                                        <button
                                            type="button"
                                            onClick={() => surgeriesArray.remove(index)}
                                            aria-label={`Remover cirurgia ${index + 1}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <Input
                                    label="Observações (opcional)"
                                    placeholder="Ex.: Sem intercorrências no pós-operatório..."
                                    maxLength={300}
                                    error={errors.pastSurgeries?.[index]?.notes?.message}
                                    {...form.register(`pastSurgeries.${index}.notes`)}
                                />
                            </div>
                        ))}
                    </div>
                )}

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <FieldTextarea
                        label="Histórico familiar relevante (opcional)"
                        placeholder="Ex.: Pai com IAM aos 58 anos, mãe com diabetes mellitus tipo 2..."
                        rows={3}
                        maxLength={1000}
                        error={errors.familyHistory?.message}
                        {...form.register('familyHistory')}
                    />
                </div>
            </section>

            {/* 5. Hábitos de vida e observações gerais */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <Activity
                        className="h-4 w-4 text-brand-700 dark:text-brand-400"
                        aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Hábitos de vida e observações clínicas gerais
                    </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Select
                        label="Tabagismo"
                        error={errors.smokingStatus?.message}
                        {...form.register('smokingStatus')}
                    >
                        <option value="">Não informado</option>
                        {SMOKING_STATUS_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>
                                {lbl}
                            </option>
                        ))}
                    </Select>

                    <Select
                        label="Etilismo"
                        error={errors.alcoholUse?.message}
                        {...form.register('alcoholUse')}
                    >
                        <option value="">Não informado</option>
                        {ALCOHOL_USE_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>
                                {lbl}
                            </option>
                        ))}
                    </Select>

                    <Select
                        label="Atividade física"
                        error={errors.physicalActivity?.message}
                        {...form.register('physicalActivity')}
                    >
                        <option value="">Não informado</option>
                        {PHYSICAL_ACTIVITY_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>
                                {lbl}
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Resumo permanente do acompanhamento</span>
                    </div>
                    <FieldTextarea
                        label="Observações clínicas gerais (opcional)"
                        placeholder="Informações clínicas fixas relevantes para qualquer atendimento futuro..."
                        rows={4}
                        maxLength={2000}
                        error={errors.generalClinicalNotes?.message}
                        {...form.register('generalClinicalNotes')}
                    />
                </div>
            </section>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isDirty
                        ? 'Existem alterações clínicas não salvas.'
                        : 'Nenhuma alteração pendente.'}
                </p>
                <div className="flex items-center justify-end gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={upsertMutation.isPending}
                        onClick={handleRequestCancel}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="submit"
                        size="sm"
                        loading={upsertMutation.isPending}
                        leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Salvar perfil clínico
                    </Button>
                </div>
            </div>

            <ConfirmDialog
                open={blocker.state === 'blocked'}
                onClose={() => blocker.reset?.()}
                onConfirm={() => blocker.proceed?.()}
                title="Sair sem salvar alterações clínicas?"
                description="Você possui alterações não salvas no perfil clínico do paciente. Se sair agora, o conteúdo preenchido será perdido."
                confirmLabel="Sair e descartar"
                cancelLabel="Continuar editando"
                variant="danger"
            />

            <ConfirmDialog
                open={confirmingReloadOnConflict}
                onClose={() => setConfirmingReloadOnConflict(false)}
                onConfirm={() => {
                    setConfirmingReloadOnConflict(false);
                    void onReloadLatest();
                }}
                title="Recarregar versão do servidor?"
                description="Ao recarregar a versão mais recente, as alterações digitadas nesta sessão serão substituídas."
                confirmLabel="Recarregar e descartar"
                cancelLabel="Continuar revisando"
                variant="danger"
                loading={isReloadingLatest}
            />
        </form>
    );
}
