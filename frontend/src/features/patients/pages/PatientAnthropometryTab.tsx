import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useCreatePatientAnthropometry,
    useDeletePatientAnthropometry,
    usePatientAnthropometryList,
    useUpdatePatientAnthropometry,
} from '@/features/patients/api/patientAnthropometryApi';
import type {
    AnthropometryMeasurements,
    AnthropometrySkinfoldProtocol,
    ApiPatientAnthropometryAssessment,
} from '@/features/patients/types';
import {
    CIRCUMFERENCE_FIELD_GROUPS,
    computeAssessmentMetrics,
    createEmptyMeasurements,
    getRequiredSkinfoldKeys,
    SKINFOLD_FIELD_META,
    SKINFOLD_PROTOCOL_LABELS,
} from '@/features/patients/utils/anthropometry';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    fromLocalDateTimeInputValue,
    toLocalDateTimeInputValue,
} from '@/features/patients/utils/patientDocuments';
import { printPatientAnthropometry } from '@/features/patients/utils/printPatientAnthropometry';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Activity,
    Calendar,
    Copy,
    Flame,
    Loader2,
    Plus,
    Printer,
    RotateCcw,
    Ruler,
    Save,
    Scale,
    ShieldAlert,
    Trash2,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { AnthropometryBodySilhouette } from '../components/AnthropometryBodySilhouette';
import { isWebGLAvailable } from '../components/odontogram/three/webglSupport';
import {
    PatientRecordPageHeader,
    PatientRecordSectionHeading,
} from '../components/PatientRecordPageHeader';
import { usePatientRecordContext } from './patientRecordContext';

const Anthropometry3DViewport = lazy(() =>
    import('../components/anthropometry/Anthropometry3DViewport').then((module) => ({
        default: module.Anthropometry3DViewport,
    })),
);

type AnthropometryViewMode = '2d' | '3d';

interface EditorDraft {
    mode: 'create' | 'edit';
    sourceId: string | null;
    title: string;
    recordedAtLocal: string;
    measurements: AnthropometryMeasurements;
    notes: string;
}

function createBlankDraft(): EditorDraft {
    return {
        mode: 'create',
        sourceId: null,
        title: '',
        recordedAtLocal: toLocalDateTimeInputValue(),
        measurements: createEmptyMeasurements(),
        notes: '',
    };
}

function createDraftFromRecord(
    record: ApiPatientAnthropometryAssessment,
    mode: 'create' | 'edit',
): EditorDraft {
    return {
        mode,
        sourceId: mode === 'edit' ? record.id : null,
        title: mode === 'create' ? `${record.title} (cópia)` : record.title,
        recordedAtLocal:
            mode === 'create'
                ? toLocalDateTimeInputValue()
                : toLocalDateTimeInputValue(record.recordedAt),
        measurements: structuredClone(record.measurements),
        notes: record.notes ?? '',
    };
}

function parseOptionalNumberInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const normalized = trimmed.replace(',', '.');
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

function formatNumberInput(value: number | null): string {
    return value === null ? '' : String(value);
}

function formatDeltaBadge(
    current: number | null,
    previous: number | null,
    unit: string,
    decimals = 1,
): string | null {
    if (current === null || previous === null) return null;
    const diff = Number((current - previous).toFixed(decimals));
    if (diff === 0) return `= ${unit ? `0 ${unit}` : '0'}`.trim();
    const sign = diff > 0 ? '+' : '';
    return `${sign}${diff.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
}

const TONE_BADGE_CLASSES = {
    good: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    warn: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    alert: 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200',
} as const;

export function PatientAnthropometryTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { patient, canUpdateClinical } = usePatientRecordContext();
    const { data: currentUser } = useCurrentUser();
    const { can } = useMyPermissions();
    const isSuperAdmin = can(PERMISSIONS.ALL);

    const {
        data: assessments = [],
        isLoading,
        isError,
        error,
        refetch,
    } = usePatientAnthropometryList(patient.id);
    const createMutation = useCreatePatientAnthropometry(patient.id);
    const updateMutation = useUpdatePatientAnthropometry(patient.id);
    const deleteMutation = useDeletePatientAnthropometry(patient.id);

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draft, setDraft] = useState<EditorDraft | null>(null);
    const [viewMode, setViewMode] = useState<AnthropometryViewMode>('2d');
    const supports3D = useMemo(() => isWebGLAvailable(), []);
    const [isPrinting, setIsPrinting] = useState(false);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
    const [pendingAction, setPendingAction] = useState<
        | { type: 'select'; id: string }
        | { type: 'new' }
        | { type: 'duplicate'; source: ApiPatientAnthropometryAssessment }
        | null
    >(null);

    const activeRecord: ApiPatientAnthropometryAssessment | null = useMemo(() => {
        if (assessments.length === 0) return null;
        if (selectedId) {
            return assessments.find((item) => item.id === selectedId) ?? assessments[0];
        }
        return assessments[0];
    }, [assessments, selectedId]);

    const effectiveDraft: EditorDraft | null = useMemo(() => {
        if (draft) return draft;
        if (activeRecord) return createDraftFromRecord(activeRecord, 'edit');
        if (canUpdateClinical) return createBlankDraft();
        return null;
    }, [activeRecord, canUpdateClinical, draft]);

    const isCreating = effectiveDraft?.mode === 'create';

    const previousRecord: ApiPatientAnthropometryAssessment | null = useMemo(() => {
        if (assessments.length === 0) return null;
        if (isCreating) {
            return assessments[0] ?? null;
        }
        if (!activeRecord) return null;
        const idx = assessments.findIndex((item) => item.id === activeRecord.id);
        return idx >= 0 && idx + 1 < assessments.length ? assessments[idx + 1] : null;
    }, [activeRecord, assessments, isCreating]);

    const isDirty = useMemo(() => {
        if (!effectiveDraft) return false;
        if (effectiveDraft.mode === 'create') {
            return (
                effectiveDraft.title.trim() !== '' ||
                effectiveDraft.notes.trim() !== '' ||
                JSON.stringify(effectiveDraft.measurements) !==
                    JSON.stringify(createEmptyMeasurements())
            );
        }
        if (!activeRecord) return false;
        return (
            effectiveDraft.title.trim() !== activeRecord.title.trim() ||
            effectiveDraft.recordedAtLocal !== toLocalDateTimeInputValue(activeRecord.recordedAt) ||
            (effectiveDraft.notes.trim() || null) !== (activeRecord.notes?.trim() || null) ||
            JSON.stringify(effectiveDraft.measurements) !==
                JSON.stringify(activeRecord.measurements)
        );
    }, [activeRecord, effectiveDraft]);

    const updateDraft = (updater: (curr: EditorDraft) => EditorDraft) => {
        if (!canUpdateClinical) return;
        setDraft((prev) => {
            const base =
                prev ??
                (activeRecord ? createDraftFromRecord(activeRecord, 'edit') : createBlankDraft());
            return updater(base);
        });
    };

    const executePendingSwitch = (action: NonNullable<typeof pendingAction>) => {
        if (action.type === 'select') {
            setSelectedId(action.id);
            setDraft(null);
        } else if (action.type === 'new') {
            setDraft(createBlankDraft());
        } else if (action.type === 'duplicate') {
            setDraft(createDraftFromRecord(action.source, 'create'));
        }
    };

    const requestSwitch = (action: NonNullable<typeof pendingAction>) => {
        if (isDirty) {
            setPendingAction(action);
            return;
        }
        executePendingSwitch(action);
    };

    const handleDiscard = () => {
        if (activeRecord) {
            setDraft(null);
        } else {
            setDraft(createBlankDraft());
        }
    };

    const isSaving = createMutation.isPending || updateMutation.isPending;

    const handleSave = async () => {
        if (!canUpdateClinical || !effectiveDraft) return;
        const payload = {
            title: effectiveDraft.title.trim() || null,
            recordedAt: fromLocalDateTimeInputValue(effectiveDraft.recordedAtLocal),
            measurements: effectiveDraft.measurements,
            notes: effectiveDraft.notes.trim() || null,
        };

        try {
            if (effectiveDraft.mode === 'create') {
                const created = await createMutation.mutateAsync(payload);
                setSelectedId(created.id);
                setDraft(null);
                addToast({
                    variant: 'success',
                    title: 'Avaliação registrada',
                    description: `${created.title} foi salva para ${getPatientDisplayName(patient)}.`,
                });
            } else if (effectiveDraft.sourceId) {
                const updated = await updateMutation.mutateAsync({
                    assessmentId: effectiveDraft.sourceId,
                    payload,
                });
                setSelectedId(updated.id);
                setDraft(null);
                addToast({
                    variant: 'success',
                    title: 'Avaliação atualizada',
                    description: `${updated.title} foi salva com sucesso.`,
                });
            }
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar a avaliação',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmDelete = async () => {
        if (!activeRecord) return;
        try {
            await deleteMutation.mutateAsync(activeRecord.id);
            setConfirmDeleteOpen(false);
            setSelectedId(null);
            setDraft(null);
            addToast({
                variant: 'info',
                title: 'Avaliação excluída',
                description: `${activeRecord.title} foi removida do prontuário.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a avaliação',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handlePrint = async () => {
        if (isPrinting || !effectiveDraft) return;
        setIsPrinting(true);
        try {
            const professionalName = currentUser
                ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
                : (activeRecord?.updatedBy?.name ?? 'Profissional responsável');
            await printPatientAnthropometry({
                patient,
                title: effectiveDraft.title.trim() || 'Avaliação Antropométrica',
                recordedAt: fromLocalDateTimeInputValue(effectiveDraft.recordedAtLocal),
                measurements: effectiveDraft.measurements,
                notes: effectiveDraft.notes.trim() || null,
                professionalName,
                professionalCouncil: formatProfessionalCouncilLabel(currentUser),
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir a avaliação',
                description:
                    err instanceof Error ? err.message : 'Falha ao iniciar impressão em PDF.',
            });
        } finally {
            setIsPrinting(false);
        }
    };

    const draftMeasurements = effectiveDraft?.measurements;
    const draftRecordedAtLocal = effectiveDraft?.recordedAtLocal;
    const currentMetrics = useMemo(() => {
        if (!draftMeasurements || !draftRecordedAtLocal) return null;
        return computeAssessmentMetrics(
            draftMeasurements,
            patient,
            new Date(fromLocalDateTimeInputValue(draftRecordedAtLocal)),
        );
    }, [draftMeasurements, draftRecordedAtLocal, patient]);

    const previousMetrics = useMemo(() => {
        if (!previousRecord) return null;
        return computeAssessmentMetrics(
            previousRecord.measurements,
            patient,
            new Date(previousRecord.recordedAt),
        );
    }, [patient, previousRecord]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando avaliações antropométricas...</span>
            </div>
        );
    }

    if (isError) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Não foi possível carregar as avaliações"
                description={getApiErrorMessage(error)}
                action={
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    if (!effectiveDraft || !currentMetrics) {
        return (
            <EmptyState
                icon={<Ruler className="h-6 w-6" aria-hidden="true" />}
                title="Nenhuma avaliação antropométrica registrada"
                description="Este paciente ainda não possui avaliações antropométricas salvas no prontuário."
            />
        );
    }

    const m = effectiveDraft.measurements;
    const requiredSkinfolds = new Set(
        getRequiredSkinfoldKeys(m.skinfolds.protocol, patient.biologicalSex),
    );
    const canDeleteSelected =
        Boolean(activeRecord && !isCreating && canUpdateClinical) &&
        (isSuperAdmin ||
            activeRecord?.createdBy?.id === null ||
            activeRecord?.createdBy?.id === currentUser?.id);

    const weightDelta = formatDeltaBadge(
        m.weightKg,
        previousRecord?.measurements.weightKg ?? null,
        'kg',
    );
    const bmiDelta = formatDeltaBadge(
        currentMetrics.bmi?.value ?? null,
        previousMetrics?.bmi?.value ?? null,
        '',
    );
    const fatDelta = formatDeltaBadge(
        currentMetrics.bodyComposition?.bodyFatPercent ?? null,
        previousMetrics?.bodyComposition?.bodyFatPercent ?? null,
        '%',
    );
    const waistDelta = formatDeltaBadge(
        m.circumferences.waistCm,
        previousRecord?.measurements.circumferences.waistCm ?? null,
        'cm',
    );

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={Activity}
                title="Avaliação Antropométrica"
                description={`IMC, perímetros, dobras cutâneas, bioimpedância e evolução corporal de ${getPatientDisplayName(patient)}.`}
                actions={
                    canUpdateClinical ? (
                        <>
                            {activeRecord && !isCreating && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={() =>
                                        requestSwitch({ type: 'duplicate', source: activeRecord })
                                    }
                                >
                                    Duplicar como novo
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => requestSwitch({ type: 'new' })}
                            >
                                Nova avaliação
                            </Button>
                        </>
                    ) : undefined
                }
            />

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <PatientRecordSectionHeading
                    title="Histórico de avaliações"
                    countLabel={`${assessments.length} ${assessments.length === 1 ? 'avaliação' : 'avaliações'}`}
                    description="Acompanhe medidas corporais, composição física e evolução clínica ao longo do tempo."
                    className="px-0"
                />

                {assessments.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma avaliação antropométrica salva anteriormente.
                    </p>
                )}

                {assessments.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                        {assessments.map((item) => {
                            const active = !isCreating && activeRecord?.id === item.id;
                            const itemMetrics = computeAssessmentMetrics(
                                item.measurements,
                                patient,
                                new Date(item.recordedAt),
                            );
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => requestSwitch({ type: 'select', id: item.id })}
                                    className={cn(
                                        'flex flex-col items-start gap-1 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer min-w-52 max-w-68 shrink-0',
                                        active
                                            ? 'border-brand-600 bg-brand-50/80 text-brand-950 dark:border-brand-400 dark:bg-brand-500/15 dark:text-white'
                                            : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span className="w-full truncate text-xs font-semibold">
                                        {item.title}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums opacity-80">
                                        <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>
                                            {formatDateTime(item.recordedAt, {
                                                withSeconds: false,
                                            })}
                                        </span>
                                    </span>
                                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                                        {item.measurements.weightKg !== null
                                            ? `${item.measurements.weightKg.toFixed(1)} kg`
                                            : 'Sem peso'}
                                        {itemMetrics.bmi
                                            ? ` · IMC ${itemMetrics.bmi.value.toFixed(1)}`
                                            : ''}
                                    </span>
                                </button>
                            );
                        })}

                        {isCreating && (
                            <div className="flex flex-col items-start justify-center gap-1 rounded-xl border border-dashed border-brand-500 bg-brand-50/40 px-3.5 py-2.5 text-left min-w-48 shrink-0 dark:border-brand-400 dark:bg-brand-500/10">
                                <span className="text-xs font-semibold text-brand-800 dark:text-brand-200">
                                    Nova avaliação (rascunho)
                                </span>
                                <span className="text-[11px] text-brand-700/80 dark:text-brand-300/80">
                                    Aguardando salvar
                                </span>
                            </div>
                        )}
                    </div>
                )}
            </section>

            <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                                {isCreating
                                    ? 'Nova Avaliação Antropométrica'
                                    : (activeRecord?.title ?? 'Avaliação Antropométrica')}
                            </h3>
                            {isDirty && (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                                    Alterações não salvas
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Cálculos automáticos baseados nos dados do paciente (
                            {currentMetrics.ageYears !== null
                                ? `${currentMetrics.ageYears} anos`
                                : 'idade não informada'}
                            ).
                            {!isCreating && activeRecord?.updatedBy && (
                                <span className="ml-1">
                                    · Atualizado por {activeRecord.updatedBy.name} em{' '}
                                    {formatDateTime(activeRecord.updatedAt, { withSeconds: false })}
                                    .
                                </span>
                            )}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={isPrinting}
                            leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handlePrint()}
                        >
                            Imprimir PDF
                        </Button>

                        {canDeleteSelected && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isSaving || deleteMutation.isPending}
                                leftIcon={
                                    <Trash2
                                        className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                                        aria-hidden="true"
                                    />
                                }
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                onClick={() => setConfirmDeleteOpen(true)}
                            >
                                Excluir
                            </Button>
                        )}

                        {canUpdateClinical && (
                            <>
                                {isDirty && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={isSaving}
                                        leftIcon={
                                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={handleDiscard}
                                    >
                                        Descartar
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    disabled={!isCreating && !isDirty}
                                    loading={isSaving}
                                    leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={() => void handleSave()}
                                >
                                    {isCreating ? 'Criar avaliação' : 'Salvar alterações'}
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]">
                    <section
                        aria-label="Visualização do biotipo"
                        className="min-w-0 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div className="space-y-3">
                            <div>
                                <h4 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                                    Visualização do biotipo
                                </h4>
                                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Alterne entre a silhueta 2D e o modelo 3D interativo.
                                </p>
                            </div>
                            <div
                                role="group"
                                aria-label="Modo de visualização do biotipo"
                                className="inline-flex items-center self-start rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950"
                            >
                                <button
                                    type="button"
                                    aria-pressed={viewMode === '2d'}
                                    onClick={() => setViewMode('2d')}
                                    className={cn(
                                        'min-h-8.5 cursor-pointer rounded-lg px-2.5 text-[11px] font-semibold transition-colors',
                                        viewMode === '2d'
                                            ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    Silhueta 2D
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={viewMode === '3d'}
                                    disabled={!supports3D}
                                    title={
                                        supports3D
                                            ? 'Visualização 3D interativa do biotipo'
                                            : 'WebGL indisponível neste navegador ou dispositivo'
                                    }
                                    onClick={() => setViewMode('3d')}
                                    className={cn(
                                        'min-h-8.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors',
                                        !supports3D
                                            ? 'cursor-not-allowed text-slate-400 opacity-60 dark:text-slate-600'
                                            : 'cursor-pointer',
                                        viewMode === '3d'
                                            ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                            : supports3D
                                              ? 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                                              : '',
                                    )}
                                >
                                    Biotipo 3D
                                </button>
                            </div>
                        </div>

                        {viewMode === '3d' ? (
                            supports3D ? (
                                <Suspense
                                    fallback={
                                        <div className="flex h-[400px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-300">
                                            <Loader2
                                                className="h-5 w-5 animate-spin"
                                                aria-hidden="true"
                                            />
                                            <span>Carregando visualização 3D...</span>
                                        </div>
                                    }
                                >
                                    <Anthropometry3DViewport
                                        biologicalSex={patient.biologicalSex}
                                        bmi={currentMetrics.bmi}
                                        measurements={m}
                                        onRequest2D={() => setViewMode('2d')}
                                    />
                                </Suspense>
                            ) : (
                                <div className="flex min-h-60 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                                    <span>
                                        Seu dispositivo não suporta WebGL para exibir o biotipo em
                                        3D.
                                    </span>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => setViewMode('2d')}
                                    >
                                        Usar silhueta 2D
                                    </Button>
                                </div>
                            )
                        ) : (
                            <AnthropometryBodySilhouette
                                biologicalSex={patient.biologicalSex}
                                bmi={currentMetrics.bmi}
                            />
                        )}
                    </section>

                    <section
                        aria-label="Dados iniciais da avaliação"
                        className="min-w-0 space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div className="space-y-0.5">
                            <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                                Dados iniciais da avaliação
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Título, data, peso e estatura usados nos cálculos automáticos.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Peso / IMC</span>
                                    </span>
                                    {weightDelta && (
                                        <span className="font-mono text-[10px] rounded bg-white px-1.5 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                                            {weightDelta}
                                        </span>
                                    )}
                                </div>
                                <p className="font-mono text-lg font-bold text-slate-950 dark:text-white">
                                    {currentMetrics.bmi
                                        ? `${currentMetrics.bmi.value.toFixed(1)} kg/m²`
                                        : '—'}
                                </p>
                                {currentMetrics.bmi ? (
                                    <div className="space-y-1">
                                        <span
                                            className={cn(
                                                'inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                                                TONE_BADGE_CLASSES[currentMetrics.bmi.tone],
                                            )}
                                        >
                                            {currentMetrics.bmi.classification}
                                        </span>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Faixa eutrófica: {currentMetrics.bmi.idealWeightMinKg}–
                                            {currentMetrics.bmi.idealWeightMaxKg} kg
                                            {bmiDelta ? ` · Δ IMC ${bmiDelta}` : ''}
                                        </p>
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Informe peso e estatura
                                    </p>
                                )}
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>% Gordura Corporal</span>
                                    </span>
                                    {fatDelta && (
                                        <span className="font-mono text-[10px] rounded bg-white px-1.5 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                                            {fatDelta}
                                        </span>
                                    )}
                                </div>
                                <p className="font-mono text-lg font-bold text-slate-950 dark:text-white">
                                    {currentMetrics.bodyComposition
                                        ? `${currentMetrics.bodyComposition.bodyFatPercent.toFixed(1)}%`
                                        : '—'}
                                </p>
                                {currentMetrics.bodyComposition ? (
                                    <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                        <p className="font-medium">
                                            {currentMetrics.bodyComposition.sourceLabel}
                                        </p>
                                        {currentMetrics.bodyComposition.leanMassKg !== null &&
                                            currentMetrics.bodyComposition.fatMassKg !== null && (
                                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                                    Magra:{' '}
                                                    {currentMetrics.bodyComposition.leanMassKg} kg ·
                                                    Gorda:{' '}
                                                    {currentMetrics.bodyComposition.fatMassKg} kg
                                                </p>
                                            )}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Preencha Pollock 3/7 ou bioimpedância
                                    </p>
                                )}
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>RCQ / RCE (Cintura)</span>
                                    </span>
                                    {waistDelta && (
                                        <span className="font-mono text-[10px] rounded bg-white px-1.5 py-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                                            {waistDelta}
                                        </span>
                                    )}
                                </div>
                                <p className="font-mono text-lg font-bold text-slate-950 dark:text-white">
                                    {currentMetrics.whr ? currentMetrics.whr.value.toFixed(2) : '—'}
                                    <span className="mx-1.5 text-slate-300 dark:text-slate-700">
                                        /
                                    </span>
                                    {currentMetrics.whtr
                                        ? currentMetrics.whtr.value.toFixed(2)
                                        : '—'}
                                </p>
                                {currentMetrics.whr || currentMetrics.whtr ? (
                                    <div className="flex flex-wrap gap-1">
                                        {currentMetrics.whr && (
                                            <span
                                                className={cn(
                                                    'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                                    TONE_BADGE_CLASSES[currentMetrics.whr.tone],
                                                )}
                                            >
                                                RCQ: {currentMetrics.whr.classification}
                                            </span>
                                        )}
                                        {currentMetrics.whtr && (
                                            <span
                                                className={cn(
                                                    'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                                    TONE_BADGE_CLASSES[currentMetrics.whtr.tone],
                                                )}
                                            >
                                                RCE: {currentMetrics.whtr.classification}
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Informe cintura, quadril e estatura
                                    </p>
                                )}
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-1">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>TMB (Mifflin-St Jeor)</span>
                                </div>
                                <p className="font-mono text-lg font-bold text-slate-950 dark:text-white">
                                    {currentMetrics.bmrKcal
                                        ? `${currentMetrics.bmrKcal} kcal/dia`
                                        : '—'}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Taxa metabólica basal estimada em repouso
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-1">
                            <Input
                                id="anthro-title"
                                label="Título da avaliação"
                                disabled={!canUpdateClinical}
                                placeholder="Padrão: Avaliação Antropométrica"
                                value={effectiveDraft.title}
                                onChange={(e) =>
                                    updateDraft((curr) => ({ ...curr, title: e.target.value }))
                                }
                            />
                            <Input
                                id="anthro-recorded-at"
                                label="Data e hora da avaliação"
                                type="datetime-local"
                                disabled={!canUpdateClinical}
                                value={effectiveDraft.recordedAtLocal}
                                onChange={(e) =>
                                    updateDraft((curr) => ({
                                        ...curr,
                                        recordedAtLocal: e.target.value,
                                    }))
                                }
                            />
                            <Input
                                id="anthro-weight"
                                label="Peso corporal (kg)"
                                type="number"
                                step="0.1"
                                min={0.5}
                                max={500}
                                disabled={!canUpdateClinical}
                                placeholder="Ex.: 72.5"
                                value={formatNumberInput(m.weightKg)}
                                onChange={(e) => {
                                    const val = parseOptionalNumberInput(e.target.value);
                                    updateDraft((curr) => ({
                                        ...curr,
                                        measurements: { ...curr.measurements, weightKg: val },
                                    }));
                                }}
                            />
                            <Input
                                id="anthro-height"
                                label="Estatura (cm)"
                                type="number"
                                step="0.1"
                                min={30}
                                max={260}
                                disabled={!canUpdateClinical}
                                placeholder="Ex.: 172"
                                value={formatNumberInput(m.heightCm)}
                                onChange={(e) => {
                                    const val = parseOptionalNumberInput(e.target.value);
                                    updateDraft((curr) => ({
                                        ...curr,
                                        measurements: { ...curr.measurements, heightCm: val },
                                    }));
                                }}
                            />
                        </div>
                    </section>
                </div>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                <div>
                    <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        Perímetros / Circunferências (cm)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Preencha os segmentos avaliados na consulta.
                    </p>
                </div>

                <div className="space-y-5">
                    {CIRCUMFERENCE_FIELD_GROUPS.map((group) => (
                        <div key={group.groupLabel} className="space-y-2.5">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                {group.groupLabel}
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                                {group.fields.map((field) => (
                                    <Input
                                        key={field.key}
                                        id={`anthro-circ-${field.key}`}
                                        label={field.label}
                                        type="number"
                                        step="0.1"
                                        min={5}
                                        max={300}
                                        disabled={!canUpdateClinical}
                                        placeholder="—"
                                        value={formatNumberInput(m.circumferences[field.key])}
                                        onChange={(e) => {
                                            const val = parseOptionalNumberInput(e.target.value);
                                            updateDraft((curr) => ({
                                                ...curr,
                                                measurements: {
                                                    ...curr.measurements,
                                                    circumferences: {
                                                        ...curr.measurements.circumferences,
                                                        [field.key]: val,
                                                    },
                                                },
                                            }));
                                        }}
                                    />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                            Dobras Cutâneas (mm)
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Selecione o protocolo para destacar as dobras necessárias ao cálculo
                            automático de % de gordura (Jackson & Pollock + Siri).
                        </p>
                    </div>

                    <div className="w-full sm:w-72 shrink-0">
                        <Select
                            id="anthro-skinfold-protocol"
                            label="Protocolo"
                            disabled={!canUpdateClinical}
                            value={m.skinfolds.protocol}
                            onChange={(e) => {
                                const protocol = e.target.value as AnthropometrySkinfoldProtocol;
                                updateDraft((curr) => ({
                                    ...curr,
                                    measurements: {
                                        ...curr.measurements,
                                        skinfolds: { ...curr.measurements.skinfolds, protocol },
                                    },
                                }));
                            }}
                        >
                            {Object.entries(SKINFOLD_PROTOCOL_LABELS).map(([val, label]) => (
                                <option key={val} value={val}>
                                    {label}
                                </option>
                            ))}
                        </Select>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {SKINFOLD_FIELD_META.map((field) => {
                        const isRequiredForProtocol = requiredSkinfolds.has(field.key);
                        return (
                            <div
                                key={field.key}
                                className={cn(
                                    'rounded-xl border p-2.5 transition-colors',
                                    isRequiredForProtocol
                                        ? 'border-brand-300 bg-brand-50/40 dark:border-brand-700/70 dark:bg-brand-500/10'
                                        : 'border-transparent',
                                )}
                            >
                                <Input
                                    id={`anthro-fold-${field.key}`}
                                    label={field.label}
                                    requiredMark={isRequiredForProtocol}
                                    type="number"
                                    step="0.1"
                                    min={1}
                                    max={120}
                                    disabled={!canUpdateClinical}
                                    placeholder="—"
                                    value={formatNumberInput(m.skinfolds[field.key])}
                                    onChange={(e) => {
                                        const val = parseOptionalNumberInput(e.target.value);
                                        updateDraft((curr) => ({
                                            ...curr,
                                            measurements: {
                                                ...curr.measurements,
                                                skinfolds: {
                                                    ...curr.measurements.skinfolds,
                                                    [field.key]: val,
                                                },
                                            },
                                        }));
                                    }}
                                />
                            </div>
                        );
                    })}
                </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div>
                        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                            Bioimpedância (opcional)
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Caso utilize balança/equipamento de bioimpedância, registre os valores
                            abaixo.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                            id="anthro-bio-fat"
                            label="% de Gordura Corporal"
                            type="number"
                            step="0.1"
                            min={1}
                            max={80}
                            disabled={!canUpdateClinical}
                            placeholder="Ex.: 22.4"
                            value={formatNumberInput(m.bioimpedance.bodyFatPercent)}
                            onChange={(e) => {
                                const val = parseOptionalNumberInput(e.target.value);
                                updateDraft((curr) => ({
                                    ...curr,
                                    measurements: {
                                        ...curr.measurements,
                                        bioimpedance: {
                                            ...curr.measurements.bioimpedance,
                                            bodyFatPercent: val,
                                        },
                                    },
                                }));
                            }}
                        />
                        <Input
                            id="anthro-bio-muscle"
                            label="Massa Muscular (kg)"
                            type="number"
                            step="0.1"
                            min={1}
                            max={250}
                            disabled={!canUpdateClinical}
                            placeholder="Ex.: 31.5"
                            value={formatNumberInput(m.bioimpedance.muscleMassKg)}
                            onChange={(e) => {
                                const val = parseOptionalNumberInput(e.target.value);
                                updateDraft((curr) => ({
                                    ...curr,
                                    measurements: {
                                        ...curr.measurements,
                                        bioimpedance: {
                                            ...curr.measurements.bioimpedance,
                                            muscleMassKg: val,
                                        },
                                    },
                                }));
                            }}
                        />
                        <Input
                            id="anthro-bio-water"
                            label="% de Água Corporal"
                            type="number"
                            step="0.1"
                            min={10}
                            max={95}
                            disabled={!canUpdateClinical}
                            placeholder="Ex.: 56.0"
                            value={formatNumberInput(m.bioimpedance.bodyWaterPercent)}
                            onChange={(e) => {
                                const val = parseOptionalNumberInput(e.target.value);
                                updateDraft((curr) => ({
                                    ...curr,
                                    measurements: {
                                        ...curr.measurements,
                                        bioimpedance: {
                                            ...curr.measurements.bioimpedance,
                                            bodyWaterPercent: val,
                                        },
                                    },
                                }));
                            }}
                        />
                        <Input
                            id="anthro-bio-visceral"
                            label="Gordura Visceral (nível)"
                            type="number"
                            step="1"
                            min={1}
                            max={60}
                            disabled={!canUpdateClinical}
                            placeholder="Ex.: 7"
                            value={formatNumberInput(m.bioimpedance.visceralFatLevel)}
                            onChange={(e) => {
                                const val = parseOptionalNumberInput(e.target.value);
                                updateDraft((curr) => ({
                                    ...curr,
                                    measurements: {
                                        ...curr.measurements,
                                        bioimpedance: {
                                            ...curr.measurements.bioimpedance,
                                            visceralFatLevel: val,
                                        },
                                    },
                                }));
                            }}
                        />
                    </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                    <Textarea
                        id="anthro-notes"
                        label="Observações clínicas e metas"
                        rows={7}
                        disabled={!canUpdateClinical}
                        placeholder="Conduta nutricional, periodização de treino, metas para próxima reavaliação..."
                        value={effectiveDraft.notes}
                        onChange={(e) =>
                            updateDraft((curr) => ({ ...curr, notes: e.target.value }))
                        }
                    />
                </section>
            </div>

            <ConfirmDialog
                open={pendingAction !== null}
                onClose={() => setPendingAction(null)}
                onConfirm={() => {
                    if (!pendingAction) return;
                    const action = pendingAction;
                    setPendingAction(null);
                    executePendingSwitch(action);
                }}
                title="Descartar alterações não salvas?"
                description="Você possui alterações não salvas na avaliação atual. Se continuar, elas serão perdidas."
                confirmLabel="Descartar e continuar"
                cancelLabel="Voltar à avaliação"
                variant="danger"
            />

            <ConfirmDialog
                open={confirmDeleteOpen}
                onClose={() => setConfirmDeleteOpen(false)}
                onConfirm={handleConfirmDelete}
                title="Excluir avaliação antropométrica?"
                description={
                    activeRecord
                        ? `Deseja remover "${activeRecord.title}" do prontuário de ${getPatientDisplayName(patient)}? Esta ação será registrada na trilha de auditoria.`
                        : undefined
                }
                confirmLabel="Excluir avaliação"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
