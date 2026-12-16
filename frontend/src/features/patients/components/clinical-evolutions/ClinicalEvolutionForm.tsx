import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
    Activity,
    AlertCircle,
    AlertTriangle,
    Check,
    ChevronDown,
    ChevronUp,
    Plus,
    RefreshCw,
    Star,
    Stethoscope,
    Trash2,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, useWatch, type Control, type FieldErrors, type FieldPath } from 'react-hook-form';
import { useBlocker } from 'react-router';
import {
    useCreatePatientClinicalEvolution,
    useUpdatePatientClinicalEvolution,
} from '../../api/patientsQueries';
import {
    buildClinicalEvolutionFormValues,
    clinicalEvolutionFormSchema,
    toCreateClinicalEvolutionPayload,
    toUpdateClinicalEvolutionPayload,
    type ClinicalEvolutionFormValues,
} from '../../schemas/clinicalEvolutionSchemas';
import type {
    ApiClinicalEvolutionDepartment,
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientClinicalEvolution,
} from '../../types';
import {
    calculateBmi,
    CONSULTATION_TYPE_OPTIONS,
    toDateTimeLocalInputValue,
} from '../../utils/clinicalEvolutions';

interface BackendValidationErrorItem {
    field?: string;
    message?: string;
}

interface BackendErrorResponse {
    message?: string;
    errors?: BackendValidationErrorItem[];
}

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

function parseNumericInput(raw: string): number | null {
    const normalized = raw.trim().replace(',', '.');
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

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

function BmiLiveBadge({ control }: { control: Control<ClinicalEvolutionFormValues> }) {
    const [weightRaw = '', heightRaw = ''] = useWatch({
        control,
        name: ['vitalSigns.weightKg', 'vitalSigns.heightCm'],
    });
    const bmi = calculateBmi(parseNumericInput(weightRaw), parseNumericInput(heightRaw));
    if (!bmi) {
        return null;
    }
    return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-xs font-semibold text-brand-800 dark:border-brand-700/70 dark:bg-brand-500/20 dark:text-brand-200 tabular-nums">
            <span>IMC {bmi.formatted}</span>
            <span className="font-sans font-medium opacity-80">· {bmi.classification}</span>
        </span>
    );
}

function PrimaryDiagnosisButton({
    control,
    index,
    onToggle,
}: {
    control: Control<ClinicalEvolutionFormValues>;
    index: number;
    onToggle: (index: number) => void;
}) {
    const isPrimary = Boolean(
        useWatch({
            control,
            name: `diagnoses.${index}.isPrimary`,
        }),
    );

    return (
        <button
            type="button"
            aria-pressed={isPrimary}
            onClick={() => onToggle(index)}
            className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                isPrimary
                    ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
        >
            <Star
                className={cn('h-3.5 w-3.5 shrink-0', isPrimary && 'fill-current')}
                aria-hidden="true"
            />
            <span>Principal</span>
        </button>
    );
}

interface ClinicalEvolutionFormProps {
    patientId: string;
    currentUserId: string | undefined;
    existingEvolution: ApiPatientClinicalEvolution | null;
    availableDepartments: readonly ApiClinicalEvolutionDepartmentOption[];
    defaultDepartmentId?: string;
    isReloadingLatest: boolean;
    onReloadLatest: () => Promise<void>;
    onCancel: () => void;
    onSaved: () => void;
}

export function ClinicalEvolutionForm({
    patientId,
    currentUserId,
    existingEvolution,
    availableDepartments,
    defaultDepartmentId = '',
    isReloadingLatest,
    onReloadLatest,
    onCancel,
    onSaved,
}: ClinicalEvolutionFormProps) {
    const isEditing = Boolean(existingEvolution);
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreatePatientClinicalEvolution();
    const updateMutation = useUpdatePatientClinicalEvolution();

    const [initialOccurredAt] = useState<string>(() => toDateTimeLocalInputValue(new Date()));
    const [conflictMessage, setConflictMessage] = useState<string | null>(null);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);
    const [confirmingReload, setConfirmingReload] = useState(false);
    const [showVitals, setShowVitals] = useState<boolean>(() =>
        Boolean(existingEvolution?.vitalSigns),
    );

    const [initialFormValues] = useState<ClinicalEvolutionFormValues>(() =>
        buildClinicalEvolutionFormValues(
            existingEvolution,
            defaultDepartmentId,
            initialOccurredAt,
        ),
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

    const { getFieldState, getValues, setValue } = form;

    // Aplica o departamento padrão uma única vez na criação caso useMyDepartments resolva após o mount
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
    const isEditingThirdParty = Boolean(
        existingEvolution &&
        currentUserId &&
        existingEvolution.author?.id &&
        existingEvolution.author.id !== currentUserId,
    );
    const diagnosesRootError = errors.diagnoses?.message ?? errors.diagnoses?.root?.message;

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
        if (!axios.isAxiosError<BackendErrorResponse>(error)) return false;
        const fieldErrors = error.response?.data?.errors;
        if (!Array.isArray(fieldErrors) || fieldErrors.length === 0) return false;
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
            if (isEditing && axios.isAxiosError(err) && err.response?.status === 409) {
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

    return (
        <>
            <form
                onSubmit={form.handleSubmit(onSubmit, onInvalid)}
                noValidate
                className="space-y-6"
            >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                            {isEditing
                                ? 'Editar evolução clínica (SOAP)'
                                : 'Nova evolução clínica (SOAP)'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Registre o atendimento estruturado em Subjetivo, Objetivo, Avaliação e
                            Plano.
                        </p>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isSubmitting}
                            onClick={handleRequestCancel}
                            leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            loading={isSubmitting}
                            leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            {isEditing ? 'Salvar alterações' : 'Registrar evolução'}
                        </Button>
                    </div>
                </div>

                {isEditingThirdParty && (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                    >
                        <AlertTriangle
                            className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <p>
                            Você está editando uma evolução originalmente registrada por{' '}
                            <strong className="font-semibold">
                                {existingEvolution?.author?.name ?? 'outro profissional'}
                            </strong>
                            . Esta intervenção ficará registrada na trilha de auditoria e no rodapé
                            da evolução.
                        </p>
                    </div>
                )}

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
                                    Os dados digitados nesta evolução clínica serão perdidos.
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
                                Descartar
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
                                    Evolução modificada por outro profissional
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
                                    setConfirmingReload(true);
                                    return;
                                }
                                setConflictMessage(null);
                                void onReloadLatest();
                            }}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="self-start sm:self-auto shrink-0"
                        >
                            Recarregar versão atual
                        </Button>
                    </div>
                )}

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
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <Select
                            label="Tipo de atendimento"
                            requiredMark
                            error={errors.consultationType?.message}
                            {...form.register('consultationType')}
                        >
                            {CONSULTATION_TYPE_OPTIONS.map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </Select>
                        <Select
                            label="Departamento / especialidade"
                            helperText={
                                departmentOptions.length === 0
                                    ? 'Você não está vinculado a nenhum departamento.'
                                    : 'Define visibilidade para colegas do mesmo departamento.'
                            }
                            error={errors.departmentId?.message}
                            {...form.register('departmentId')}
                        >
                            <option value="">Sem departamento vinculado</option>
                            {departmentOptions.map((dept) => (
                                <option key={dept.id} value={dept.id}>
                                    {dept.name}
                                </option>
                            ))}
                        </Select>
                        <Input
                            label="Data e hora do atendimento"
                            type="datetime-local"
                            requiredMark
                            error={errors.occurredAt?.message}
                            {...form.register('occurredAt')}
                        />
                    </div>
                    <Input
                        label="Queixa principal / motivo da consulta (opcional)"
                        placeholder="Ex.: Cefaleia pulsátil há 3 dias, retorno para avaliação de exames..."
                        maxLength={200}
                        error={errors.chiefComplaint?.message}
                        {...form.register('chiefComplaint')}
                    />
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={() => setShowVitals((prev) => !prev)}
                            aria-expanded={showVitals}
                            className="inline-flex items-center gap-2 text-left cursor-pointer"
                        >
                            <Activity
                                className="h-4 w-4 text-brand-700 dark:text-brand-400 shrink-0"
                                aria-hidden="true"
                            />
                            <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Sinais vitais e antropometria (opcional)
                            </span>
                            {showVitals ? (
                                <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                            ) : (
                                <ChevronDown
                                    className="h-4 w-4 text-slate-400"
                                    aria-hidden="true"
                                />
                            )}
                        </button>
                        <BmiLiveBadge control={form.control} />
                    </div>

                    {showVitals && (
                        <div className="grid grid-cols-2 gap-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 sm:grid-cols-3 lg:grid-cols-5">
                            <Input
                                label="PA Sistólica (mmHg)"
                                placeholder="120"
                                inputMode="numeric"
                                error={errors.vitalSigns?.systolicBp?.message}
                                {...form.register('vitalSigns.systolicBp')}
                            />
                            <Input
                                label="PA Diastólica (mmHg)"
                                placeholder="80"
                                inputMode="numeric"
                                error={errors.vitalSigns?.diastolicBp?.message}
                                {...form.register('vitalSigns.diastolicBp')}
                            />
                            <Input
                                label="FC (bpm)"
                                placeholder="72"
                                inputMode="numeric"
                                error={errors.vitalSigns?.heartRate?.message}
                                {...form.register('vitalSigns.heartRate')}
                            />
                            <Input
                                label="FR (irpm)"
                                placeholder="16"
                                inputMode="numeric"
                                error={errors.vitalSigns?.respiratoryRate?.message}
                                {...form.register('vitalSigns.respiratoryRate')}
                            />
                            <Input
                                label="Tax (°C)"
                                placeholder="36.5"
                                inputMode="decimal"
                                error={errors.vitalSigns?.temperatureCelsius?.message}
                                {...form.register('vitalSigns.temperatureCelsius')}
                            />
                            <Input
                                label="SpO₂ (%)"
                                placeholder="98"
                                inputMode="numeric"
                                error={errors.vitalSigns?.oxygenSaturation?.message}
                                {...form.register('vitalSigns.oxygenSaturation')}
                            />
                            <Input
                                label="Glicemia (mg/dL)"
                                placeholder="95"
                                inputMode="numeric"
                                error={errors.vitalSigns?.capillaryGlucoseMgDl?.message}
                                {...form.register('vitalSigns.capillaryGlucoseMgDl')}
                            />
                            <Input
                                label="Peso (kg)"
                                placeholder="72.5"
                                inputMode="decimal"
                                error={errors.vitalSigns?.weightKg?.message}
                                {...form.register('vitalSigns.weightKg')}
                            />
                            <Input
                                label="Altura (cm)"
                                placeholder="175"
                                inputMode="decimal"
                                error={errors.vitalSigns?.heightCm?.message}
                                {...form.register('vitalSigns.heightCm')}
                            />
                        </div>
                    )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                    <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Registro clínico estruturado (SOAP)
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Subjetivo, Avaliação e Plano são obrigatórios. Objetivo pode ficar em
                            branco em teleconsultas sem exame físico.
                        </p>
                    </div>

                    <Textarea
                        label="S — Subjetivo (Anamnese / HDA)"
                        requiredMark
                        rows={4}
                        maxLength={5000}
                        placeholder="Relato do paciente, início e evolução dos sintomas, fatores de melhora/piora, adesão terapêutica..."
                        error={errors.subjective?.message}
                        {...form.register('subjective')}
                    />

                    <Textarea
                        label="O — Objetivo (Exame físico e resultados de exames — opcional)"
                        rows={4}
                        maxLength={5000}
                        placeholder="Estado geral, exame físico segmentar, achados relevantes de exames laboratoriais ou de imagem..."
                        error={errors.objective?.message}
                        {...form.register('objective')}
                    />

                    <Textarea
                        label="A — Avaliação (Hipóteses diagnósticas e raciocínio clínico)"
                        requiredMark
                        rows={3}
                        maxLength={5000}
                        placeholder="Síntese diagnóstica, diagnósticos diferenciais, evolução do quadro em relação à consulta anterior..."
                        error={errors.assessment?.message}
                        {...form.register('assessment')}
                    />

                    <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    Diagnósticos codificados — CID-10 (
                                    {diagnosesArray.fields.length})
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Opcional. Adicione até 10 códigos e marque o diagnóstico
                                    principal quando aplicável.
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={diagnosesArray.fields.length >= 10}
                                onClick={() =>
                                    diagnosesArray.append({
                                        code: '',
                                        description: '',
                                        isPrimary: diagnosesArray.fields.length === 0,
                                    })
                                }
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Adicionar CID-10
                            </Button>
                        </div>

                        {diagnosesRootError && (
                            <p
                                role="alert"
                                className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                            >
                                <AlertCircle
                                    className="h-3.5 w-3.5 mt-0.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{diagnosesRootError}</span>
                            </p>
                        )}

                        {diagnosesArray.fields.length > 0 && (
                            <div className="space-y-3">
                                {diagnosesArray.fields.map((field, index) => (
                                    <div
                                        key={field.id}
                                        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-12"
                                    >
                                        <div className="sm:col-span-3">
                                            <Input
                                                label="Código CID-10"
                                                placeholder="Ex.: I10, J06.9"
                                                className="font-mono uppercase"
                                                maxLength={10}
                                                requiredMark
                                                error={errors.diagnoses?.[index]?.code?.message}
                                                {...form.register(`diagnoses.${index}.code`)}
                                            />
                                        </div>
                                        <div className="sm:col-span-6">
                                            <Input
                                                label="Descrição"
                                                placeholder="Ex.: Hipertensão essencial (primária)"
                                                maxLength={200}
                                                requiredMark
                                                error={
                                                    errors.diagnoses?.[index]?.description?.message
                                                }
                                                {...form.register(`diagnoses.${index}.description`)}
                                            />
                                        </div>
                                        <div className="sm:col-span-3 flex items-end justify-between sm:justify-end gap-2">
                                            <PrimaryDiagnosisButton
                                                control={form.control}
                                                index={index}
                                                onToggle={handleMarkPrimaryDiagnosis}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => diagnosesArray.remove(index)}
                                                aria-label={`Remover CID-10 ${index + 1}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <Textarea
                        label="P — Plano (Conduta, prescrições, exames e orientações)"
                        requiredMark
                        rows={4}
                        maxLength={5000}
                        placeholder="Conduta terapêutica, ajustes de medicação, exames solicitados, encaminhamentos, sinais de alarme e prazo de retorno..."
                        error={errors.plan?.message}
                        {...form.register('plan')}
                    />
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
                            disabled={isSubmitting}
                            onClick={handleRequestCancel}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            loading={isSubmitting}
                            leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            {isEditing ? 'Salvar alterações' : 'Registrar evolução'}
                        </Button>
                    </div>
                </div>
            </form>

            <ConfirmDialog
                open={confirmingReload}
                onClose={() => setConfirmingReload(false)}
                onConfirm={() => {
                    setConfirmingReload(false);
                    setConflictMessage(null);
                    void onReloadLatest();
                }}
                title="Recarregar versão atual do servidor?"
                description="As alterações preenchidas neste formulário podem ser sobrescritas pelos dados mais recentes gravados por outro profissional."
                cancelLabel="Continuar revisando"
                confirmLabel="Recarregar dados atuais"
                variant="danger"
                loading={isReloadingLatest}
            />

            <ConfirmDialog
                open={blocker.state === 'blocked'}
                onClose={() => blocker.reset?.()}
                onConfirm={() => blocker.proceed?.()}
                title="Sair sem salvar a evolução?"
                description="Você possui alterações não salvas nesta evolução clínica. Ao trocar de tela agora, o rascunho será descartado."
                cancelLabel="Continuar editando"
                confirmLabel="Sair e descartar"
                variant="danger"
            />
        </>
    );
}
