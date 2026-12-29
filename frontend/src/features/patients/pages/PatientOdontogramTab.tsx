import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useCreatePatientOdontogram,
    useDeletePatientOdontogram,
    usePatientOdontograms,
    useUpdatePatientOdontogram,
} from '@/features/patients/api/patientOdontogramApi';
import { ToothDetailModal } from '@/features/patients/components/odontogram/ToothDetailModal';
import { ToothSvg } from '@/features/patients/components/odontogram/ToothSvg';
import type {
    ApiPatientOdontogram,
    OdontogramDentitionMode,
    OdontogramSurfaceCondition,
    OdontogramSurfaceKey,
    OdontogramTeethMap,
    OdontogramToothStatus,
} from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    createDefaultToothData,
    getQuadrantsForDentition,
    getToothData,
    isToothClean,
    normalizeTeethMap,
    summarizeOdontogram,
    SURFACE_CONDITION_META,
    SURFACE_SHORT_LABELS,
    TOOTH_STATUS_META,
} from '@/features/patients/utils/odontogram';
import {
    fromLocalDateTimeInputValue,
    toLocalDateTimeInputValue,
} from '@/features/patients/utils/patientDocuments';
import { printPatientOdontogram } from '@/features/patients/utils/printPatientOdontogram';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Calendar,
    Copy,
    Eraser,
    Loader2,
    MousePointer,
    Plus,
    Printer,
    RotateCcw,
    Save,
    ShieldAlert,
    Smile,
    Trash2,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { isWebGLAvailable } from '@/features/patients/components/odontogram/three/webglSupport';
import {
    PatientRecordPageHeader,
    PatientRecordSectionHeading,
} from '../components/PatientRecordPageHeader';
import { usePatientRecordContext } from './patientRecordContext';

const Odontogram3DViewport = lazy(() =>
    import('@/features/patients/components/odontogram/Odontogram3DViewport').then((module) => ({
        default: module.Odontogram3DViewport,
    })),
);

type OdontogramViewMode = '2d' | '3d';

type BrushTool =
    | { kind: 'inspect' }
    | { kind: 'eraser' }
    | { kind: 'surface'; condition: OdontogramSurfaceCondition }
    | { kind: 'toothStatus'; status: OdontogramToothStatus };

interface EditorDraft {
    mode: 'create' | 'edit';
    sourceId: string | null;
    title: string;
    recordedAtLocal: string;
    dentitionMode: OdontogramDentitionMode;
    teeth: OdontogramTeethMap;
    generalNotes: string;
}

const SURFACE_BRUSHES: readonly { condition: OdontogramSurfaceCondition; label: string }[] = [
    { condition: 'caries', label: 'Cárie' },
    { condition: 'restoration', label: 'Restaurado' },
    { condition: 'restoration_needed', label: 'Rest. indicada' },
    { condition: 'sealant', label: 'Selante' },
    { condition: 'fracture', label: 'Fratura' },
];

const TOOTH_STATUS_BRUSHES: readonly { status: OdontogramToothStatus; label: string }[] = [
    { status: 'missing', label: 'Ausente' },
    { status: 'extraction_indicated', label: 'Exodontia' },
    { status: 'endodontics', label: 'Endodontia' },
    { status: 'crown', label: 'Coroa' },
    { status: 'implant', label: 'Implante' },
    { status: 'unerupted', label: 'Incluso' },
];

function createBlankDraft(): EditorDraft {
    return {
        mode: 'create',
        sourceId: null,
        title: '',
        recordedAtLocal: toLocalDateTimeInputValue(),
        dentitionMode: 'permanent',
        teeth: {},
        generalNotes: '',
    };
}

function createDraftFromRecord(record: ApiPatientOdontogram, mode: 'edit' | 'create'): EditorDraft {
    return {
        mode,
        sourceId: mode === 'edit' ? record.id : null,
        title: mode === 'create' ? `${record.title} (cópia)` : record.title,
        recordedAtLocal:
            mode === 'create'
                ? toLocalDateTimeInputValue()
                : toLocalDateTimeInputValue(record.recordedAt),
        dentitionMode: record.dentitionMode,
        teeth: structuredClone(record.teeth),
        generalNotes: record.generalNotes ?? '',
    };
}

export function PatientOdontogramTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { patient, canUpdateClinical } = usePatientRecordContext();
    const { data: currentUser } = useCurrentUser();
    const { can } = useMyPermissions();
    const isSuperAdmin = can(PERMISSIONS.ALL);

    const {
        data: odontograms = [],
        isLoading,
        isError,
        error,
        refetch,
    } = usePatientOdontograms(patient.id);
    const createMutation = useCreatePatientOdontogram(patient.id);
    const updateMutation = useUpdatePatientOdontogram(patient.id);
    const deleteMutation = useDeletePatientOdontogram(patient.id);

    const [searchParams] = useSearchParams();
    const requestedOdontogramId = searchParams.get('odontogramId');
    const [selectedId, setSelectedId] = useState<string | null>(requestedOdontogramId);
    const [draft, setDraft] = useState<EditorDraft | null>(null);
    const [viewMode, setViewMode] = useState<OdontogramViewMode>('2d');
    const supports3D = useMemo(() => isWebGLAvailable(), []);
    const [selectedToothCode, setSelectedToothCode] = useState<string>('11');
    const [toothModal, setToothModal] = useState<{
        code: string;
        surface: OdontogramSurfaceKey | null;
    } | null>(null);
    const [activeBrush, setActiveBrush] = useState<BrushTool>({ kind: 'inspect' });
    const [isPrinting, setIsPrinting] = useState(false);
    const [pendingAction, setPendingAction] = useState<
        | { type: 'select'; id: string }
        | { type: 'new' }
        | { type: 'duplicate'; source: ApiPatientOdontogram }
        | null
    >(null);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

    const activeRecord: ApiPatientOdontogram | null = useMemo(() => {
        if (odontograms.length === 0) return null;
        if (selectedId) {
            return odontograms.find((item) => item.id === selectedId) ?? odontograms[0];
        }
        return odontograms[0];
    }, [odontograms, selectedId]);

    const effectiveDraft: EditorDraft | null = useMemo(() => {
        if (draft) return draft;
        if (activeRecord) return createDraftFromRecord(activeRecord, 'edit');
        if (canUpdateClinical) return createBlankDraft();
        return null;
    }, [activeRecord, canUpdateClinical, draft]);

    const isCreating = effectiveDraft?.mode === 'create';

    const isDirty = useMemo(() => {
        if (!effectiveDraft) return false;
        if (effectiveDraft.mode === 'create') {
            const hasTeeth = Object.keys(normalizeTeethMap(effectiveDraft.teeth)).length > 0;
            return (
                hasTeeth ||
                effectiveDraft.title.trim() !== '' ||
                effectiveDraft.generalNotes.trim() !== '' ||
                effectiveDraft.dentitionMode !== 'permanent'
            );
        }
        if (!activeRecord) return false;
        const normalizedDraft = normalizeTeethMap(effectiveDraft.teeth);
        const normalizedServer = normalizeTeethMap(activeRecord.teeth);
        const serverLocalTime = toLocalDateTimeInputValue(activeRecord.recordedAt);
        return (
            effectiveDraft.title.trim() !== activeRecord.title.trim() ||
            effectiveDraft.recordedAtLocal !== serverLocalTime ||
            effectiveDraft.dentitionMode !== activeRecord.dentitionMode ||
            (effectiveDraft.generalNotes.trim() || null) !==
                (activeRecord.generalNotes?.trim() || null) ||
            JSON.stringify(normalizedDraft) !== JSON.stringify(normalizedServer)
        );
    }, [activeRecord, effectiveDraft]);

    const dentitionMode: OdontogramDentitionMode = effectiveDraft?.dentitionMode ?? 'permanent';
    const teeth: OdontogramTeethMap = useMemo(
        () => effectiveDraft?.teeth ?? {},
        [effectiveDraft?.teeth],
    );
    const generalNotes = effectiveDraft?.generalNotes ?? '';

    const quadrants = getQuadrantsForDentition(dentitionMode);
    const summaryItems = useMemo(() => summarizeOdontogram(teeth), [teeth]);

    const updateDraft = (updater: (current: EditorDraft) => EditorDraft) => {
        if (!canUpdateClinical) return;
        setDraft((prev) => {
            const base =
                prev ??
                (activeRecord ? createDraftFromRecord(activeRecord, 'edit') : createBlankDraft());
            return updater(base);
        });
    };

    const handleDentitionSwitch = (mode: OdontogramDentitionMode) => {
        updateDraft((curr) => ({ ...curr, dentitionMode: mode }));
        setSelectedToothCode(mode === 'deciduous' ? '51' : '11');
        setToothModal(null);
    };

    const applyToothUpdate = (
        code: string,
        mutator: (
            tooth: ReturnType<typeof createDefaultToothData>,
        ) => ReturnType<typeof createDefaultToothData>,
    ) => {
        updateDraft((curr) => {
            const existing = getToothData(curr.teeth, code);
            const nextTooth = mutator({
                status: existing.status,
                surfaces: { ...existing.surfaces },
                notes: existing.notes,
            });
            const nextMap = { ...curr.teeth };
            if (isToothClean(nextTooth)) {
                delete nextMap[code];
            } else {
                nextMap[code] = nextTooth;
            }
            return { ...curr, teeth: nextMap };
        });
    };

    const openToothDetails = (code: string, surface: OdontogramSurfaceKey | null = null) => {
        setSelectedToothCode(code);
        setToothModal({ code, surface });
    };

    const handleSelectTooth = (code: string) => {
        setSelectedToothCode(code);
        if (canUpdateClinical && activeBrush.kind !== 'inspect') {
            if (activeBrush.kind === 'toothStatus') {
                applyToothUpdate(code, (tooth) => ({
                    ...tooth,
                    status: tooth.status === activeBrush.status ? 'present' : activeBrush.status,
                }));
            } else if (activeBrush.kind === 'eraser') {
                applyToothUpdate(code, () => createDefaultToothData());
            }
            return;
        }
        openToothDetails(code);
    };

    const handleIsolateTooth = (code: string) => {
        setSelectedToothCode(code);
    };

    const handleClickSurface = (code: string, surface: OdontogramSurfaceKey) => {
        setSelectedToothCode(code);
        if (!canUpdateClinical) {
            openToothDetails(code, surface);
            return;
        }

        if (activeBrush.kind === 'surface') {
            applyToothUpdate(code, (tooth) => ({
                ...tooth,
                surfaces: {
                    ...tooth.surfaces,
                    [surface]:
                        tooth.surfaces[surface] === activeBrush.condition
                            ? 'healthy'
                            : activeBrush.condition,
                },
            }));
        } else if (activeBrush.kind === 'eraser') {
            applyToothUpdate(code, (tooth) => ({
                ...tooth,
                surfaces: {
                    ...tooth.surfaces,
                    [surface]: 'healthy',
                },
            }));
        } else if (activeBrush.kind === 'toothStatus') {
            applyToothUpdate(code, (tooth) => ({
                ...tooth,
                status: tooth.status === activeBrush.status ? 'present' : activeBrush.status,
            }));
        } else {
            openToothDetails(code, surface);
        }
    };

    const executePendingSwitch = (action: NonNullable<typeof pendingAction>) => {
        setToothModal(null);
        if (action.type === 'select') {
            setSelectedId(action.id);
            setDraft(null);
            const target = odontograms.find((item) => item.id === action.id);
            if (target) {
                setSelectedToothCode(target.dentitionMode === 'deciduous' ? '51' : '11');
            }
        } else if (action.type === 'new') {
            setDraft(createBlankDraft());
            setSelectedToothCode('11');
        } else if (action.type === 'duplicate') {
            setDraft(createDraftFromRecord(action.source, 'create'));
            setSelectedToothCode(action.source.dentitionMode === 'deciduous' ? '51' : '11');
        }
    };

    const requestSwitch = (action: NonNullable<typeof pendingAction>) => {
        if (isDirty) {
            setPendingAction(action);
            return;
        }
        executePendingSwitch(action);
    };

    const handleDiscardChanges = () => {
        setToothModal(null);
        if (activeRecord) {
            setDraft(null);
            setSelectedToothCode(activeRecord.dentitionMode === 'deciduous' ? '51' : '11');
        } else {
            setDraft(createBlankDraft());
            setSelectedToothCode('11');
        }
    };

    const isSaving = createMutation.isPending || updateMutation.isPending;
    const savingRef = useRef(false);

    const handleSave = async () => {
        if (!canUpdateClinical || !effectiveDraft || savingRef.current) return;
        savingRef.current = true;
        const payload = {
            title: effectiveDraft.title.trim() || null,
            recordedAt: fromLocalDateTimeInputValue(effectiveDraft.recordedAtLocal),
            dentitionMode: effectiveDraft.dentitionMode,
            teeth: normalizeTeethMap(effectiveDraft.teeth),
            generalNotes: effectiveDraft.generalNotes.trim() || null,
        };

        try {
            if (effectiveDraft.mode === 'create') {
                const created = await createMutation.mutateAsync(payload);
                setSelectedId(created.id);
                setDraft(null);
                setToothModal(null);
                addToast({
                    variant: 'success',
                    title: 'Odontograma criado',
                    description: `${created.title} foi registrado para ${getPatientDisplayName(patient)}.`,
                });
            } else if (effectiveDraft.sourceId) {
                const updated = await updateMutation.mutateAsync({
                    odontogramId: effectiveDraft.sourceId,
                    payload,
                });
                setSelectedId(updated.id);
                setDraft(null);
                setToothModal(null);
                addToast({
                    variant: 'success',
                    title: 'Odontograma atualizado',
                    description: `${updated.title} foi salvo com sucesso.`,
                });
            }
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o odontograma',
                description: getApiErrorMessage(err),
            });
        } finally {
            savingRef.current = false;
        }
    };

    const handleConfirmDelete = async () => {
        if (!activeRecord) return;
        try {
            await deleteMutation.mutateAsync(activeRecord.id);
            setConfirmDeleteOpen(false);
            setSelectedId(null);
            setDraft(null);
            setToothModal(null);
            addToast({
                variant: 'info',
                title: 'Odontograma excluído',
                description: `${activeRecord.title} foi removido do prontuário.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o odontograma',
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
            await printPatientOdontogram({
                patient,
                title:
                    effectiveDraft.title.trim() ||
                    (effectiveDraft.dentitionMode === 'deciduous'
                        ? 'Odontograma — Decídua'
                        : 'Odontograma — Permanente'),
                recordedAt: fromLocalDateTimeInputValue(effectiveDraft.recordedAtLocal),
                dentitionMode: effectiveDraft.dentitionMode,
                teeth: effectiveDraft.teeth,
                generalNotes: effectiveDraft.generalNotes.trim() || null,
                professionalName,
                professionalCouncil: formatProfessionalCouncilLabel(currentUser),
                updatedAt: activeRecord?.updatedAt,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir o odontograma',
                description:
                    err instanceof Error ? err.message : 'Falha ao iniciar impressão em PDF.',
            });
        } finally {
            setIsPrinting(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando odontogramas do paciente...</span>
            </div>
        );
    }

    if (isError) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Não foi possível carregar os odontogramas"
                description={getApiErrorMessage(error)}
                action={
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    if (!effectiveDraft) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                title="Nenhum odontograma registrado"
                description="Este paciente ainda não possui registros de odontograma no prontuário."
            />
        );
    }

    const modalToothCode = toothModal?.code ?? selectedToothCode;
    const modalToothData = getToothData(teeth, modalToothCode);
    const canDeleteSelected =
        Boolean(activeRecord && !isCreating && canUpdateClinical) &&
        (isSuperAdmin ||
            activeRecord?.createdBy?.id === null ||
            activeRecord?.createdBy?.id === currentUser?.id);

    const isBrushActive = (candidate: BrushTool): boolean => {
        if (activeBrush.kind !== candidate.kind) return false;
        if (activeBrush.kind === 'surface' && candidate.kind === 'surface') {
            return activeBrush.condition === candidate.condition;
        }
        if (activeBrush.kind === 'toothStatus' && candidate.kind === 'toothStatus') {
            return activeBrush.status === candidate.status;
        }
        return true;
    };

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={Smile}
                title="Odontograma"
                description={`Mapa dental interativo no padrão FDI de ${getPatientDisplayName(patient)}, com marcação por faces e condições clínicas.`}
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
                                Novo odontograma
                            </Button>
                        </>
                    ) : undefined
                }
            />

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <PatientRecordSectionHeading
                    title="Histórico de odontogramas"
                    countLabel={`${odontograms.length} ${odontograms.length === 1 ? 'registro' : 'registros'}`}
                    description="Selecione um registro anterior para visualizar/editar ou crie um novo odontograma para acompanhar a evolução do tratamento."
                    className="px-0"
                />

                {odontograms.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nenhum odontograma salvo anteriormente.
                    </p>
                )}

                {odontograms.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                        {odontograms.map((item) => {
                            const active = !isCreating && activeRecord?.id === item.id;
                            const count = Object.keys(item.teeth).length;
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
                                    <span className="text-[11px] opacity-75">
                                        {item.dentitionMode === 'deciduous'
                                            ? 'Decídua'
                                            : 'Permanente'}{' '}
                                        · {count} {count === 1 ? 'dente' : 'dentes'}
                                    </span>
                                </button>
                            );
                        })}

                        {isCreating && (
                            <div className="flex flex-col items-start justify-center gap-1 rounded-xl border border-dashed border-brand-500 bg-brand-50/40 px-3.5 py-2.5 text-left min-w-48 shrink-0 dark:border-brand-400 dark:bg-brand-500/10">
                                <span className="text-xs font-semibold text-brand-800 dark:text-brand-200">
                                    Novo odontograma (rascunho)
                                </span>
                                <span className="text-[11px] text-brand-700/80 dark:text-brand-300/80">
                                    Aguardando salvar
                                </span>
                            </div>
                        )}
                    </div>
                )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                                {isCreating
                                    ? 'Novo Odontograma (Padrão FDI)'
                                    : (activeRecord?.title ?? 'Odontograma (Padrão FDI)')}
                            </h3>
                            {isDirty && (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                                    Alterações não salvas
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Ajuste os dados do odontograma. Use a marcação rápida abaixo do mapa
                            para registrar achados diretamente no dente ou na face, ou abra um dente
                            para editar todos os detalhes.
                            {!isCreating && activeRecord?.updatedBy && (
                                <span className="ml-1">
                                    · Atualizado por {activeRecord.updatedBy.name} em{' '}
                                    {formatDateTime(activeRecord.updatedAt, {
                                        withSeconds: false,
                                    })}
                                    .
                                </span>
                            )}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div
                            role="group"
                            aria-label="Tipo de dentição"
                            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950"
                        >
                            <button
                                type="button"
                                disabled={!canUpdateClinical && dentitionMode !== 'permanent'}
                                onClick={() => handleDentitionSwitch('permanent')}
                                className={cn(
                                    'min-h-8.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer',
                                    dentitionMode === 'permanent'
                                        ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                )}
                            >
                                Permanente (32)
                            </button>
                            <button
                                type="button"
                                disabled={!canUpdateClinical && dentitionMode !== 'deciduous'}
                                onClick={() => handleDentitionSwitch('deciduous')}
                                className={cn(
                                    'min-h-8.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer',
                                    dentitionMode === 'deciduous'
                                        ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                )}
                            >
                                Decídua (20)
                            </button>
                        </div>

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
                                        onClick={handleDiscardChanges}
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
                                    {isCreating ? 'Criar odontograma' : 'Salvar alterações'}
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <Input
                        id="odontogram-title"
                        label="Título da avaliação"
                        disabled={!canUpdateClinical}
                        placeholder={
                            dentitionMode === 'deciduous'
                                ? 'Padrão: Odontograma — Decídua'
                                : 'Padrão: Odontograma — Permanente'
                        }
                        value={effectiveDraft.title}
                        onChange={(e) =>
                            updateDraft((curr) => ({ ...curr, title: e.target.value }))
                        }
                    />
                    <Input
                        id="odontogram-recorded-at"
                        label="Data e hora da avaliação"
                        type="datetime-local"
                        disabled={!canUpdateClinical}
                        value={effectiveDraft.recordedAtLocal}
                        onChange={(e) =>
                            updateDraft((curr) => ({ ...curr, recordedAtLocal: e.target.value }))
                        }
                    />
                </div>

            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                        <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                            Visualização do odontograma
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Alterne entre o mapa esquemático 2D (padrão FDI) e a arcada 3D
                            interativa.
                        </p>
                    </div>
                    <div
                        role="group"
                        aria-label="Modo de visualização do odontograma"
                        className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                        <button
                            type="button"
                            aria-pressed={viewMode === '2d'}
                            onClick={() => setViewMode('2d')}
                            className={cn(
                                'min-h-8.5 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors',
                                viewMode === '2d'
                                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                            )}
                        >
                            Mapa 2D (FDI)
                        </button>
                        <button
                            type="button"
                            aria-pressed={viewMode === '3d'}
                            disabled={!supports3D}
                            title={
                                supports3D
                                    ? 'Visualização 3D interativa'
                                    : 'WebGL indisponível neste navegador ou dispositivo'
                            }
                            onClick={() => setViewMode('3d')}
                            className={cn(
                                'min-h-8.5 rounded-lg px-3 text-xs font-semibold transition-colors',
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
                            Modelo 3D
                        </button>
                    </div>
                </div>

                {!supports3D && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                        Visualização 3D indisponível: este navegador ou dispositivo não oferece
                        suporte a WebGL. O mapa 2D permanece totalmente funcional.
                    </p>
                )}

                {viewMode === '3d' ? (
                    supports3D ? (
                        <Suspense
                            fallback={
                                <div className="flex h-[440px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-300 sm:h-[540px]">
                                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                                    <span>Carregando visualização 3D...</span>
                                </div>
                            }
                        >
                            <Odontogram3DViewport
                                dentitionMode={dentitionMode}
                                teeth={teeth}
                                selectedToothCode={selectedToothCode}
                                canEdit={canUpdateClinical}
                                isBrushing={activeBrush.kind !== 'inspect'}
                                onSelectTooth={handleSelectTooth}
                                onIsolateTooth={handleIsolateTooth}
                                onClickSurface={handleClickSurface}
                                onRequest2D={() => setViewMode('2d')}
                            />
                        </Suspense>
                    ) : (
                        <div className="flex h-[320px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                            <span>Seu dispositivo não suporta WebGL para exibir o modelo 3D.</span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setViewMode('2d')}
                            >
                                Usar mapa 2D
                            </Button>
                        </div>
                    )
                ) : (
                    <div className="overflow-x-auto">
                        <div className="min-w-170 space-y-4">
                            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2">
                                <span>Lado Direito (Paciente)</span>
                                <span>Arcada Superior</span>
                                <span>Lado Esquerdo (Paciente)</span>
                            </div>

                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                                <div className="flex justify-end gap-1">
                                    {quadrants.upperRight.map((code) => (
                                        <ToothSvg
                                            key={code}
                                            code={code}
                                            data={getToothData(teeth, code)}
                                            isSelected={selectedToothCode === code}
                                            disabled={!canUpdateClinical}
                                            onSelectTooth={handleSelectTooth}
                                            onClickSurface={handleClickSurface}
                                        />
                                    ))}
                                </div>

                                <div
                                    aria-hidden="true"
                                    className="h-20 w-0.5 rounded-full bg-slate-300 dark:bg-slate-700"
                                />

                                <div className="flex justify-start gap-1">
                                    {quadrants.upperLeft.map((code) => (
                                        <ToothSvg
                                            key={code}
                                            code={code}
                                            data={getToothData(teeth, code)}
                                            isSelected={selectedToothCode === code}
                                            disabled={!canUpdateClinical}
                                            onSelectTooth={handleSelectTooth}
                                            onClickSurface={handleClickSurface}
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="border-t border-dashed border-slate-300 dark:border-slate-700" />

                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                                <div className="flex justify-end gap-1">
                                    {quadrants.lowerRight.map((code) => (
                                        <ToothSvg
                                            key={code}
                                            code={code}
                                            data={getToothData(teeth, code)}
                                            isSelected={selectedToothCode === code}
                                            disabled={!canUpdateClinical}
                                            onSelectTooth={handleSelectTooth}
                                            onClickSurface={handleClickSurface}
                                        />
                                    ))}
                                </div>

                                <div
                                    aria-hidden="true"
                                    className="h-20 w-0.5 rounded-full bg-slate-300 dark:bg-slate-700"
                                />

                                <div className="flex justify-start gap-1">
                                    {quadrants.lowerLeft.map((code) => (
                                        <ToothSvg
                                            key={code}
                                            code={code}
                                            data={getToothData(teeth, code)}
                                            isSelected={selectedToothCode === code}
                                            disabled={!canUpdateClinical}
                                            onSelectTooth={handleSelectTooth}
                                            onClickSurface={handleClickSurface}
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2">
                                <span>Q4 / Q8</span>
                                <span>Arcada Inferior</span>
                                <span>Q3 / Q7</span>
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {canUpdateClinical && (
                <section
                    aria-label="Marcação rápida do odontograma"
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3"
                >
                    <div className="space-y-0.5">
                        <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                            Marcação rápida
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            Selecione uma condição e clique no dente ou na face para aplicar
                            diretamente no mapa. Para editar todos os detalhes, escolha{' '}
                            <strong className="font-semibold text-slate-700 dark:text-slate-300">
                                Abrir dente
                            </strong>{' '}
                            e clique no dente.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            aria-pressed={isBrushActive({ kind: 'inspect' })}
                            onClick={() => setActiveBrush({ kind: 'inspect' })}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                isBrushActive({ kind: 'inspect' })
                                    ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                            )}
                        >
                            <MousePointer className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Abrir dente</span>
                        </button>

                        {SURFACE_BRUSHES.map((b) => {
                            const meta = SURFACE_CONDITION_META[b.condition];
                            const active = isBrushActive({
                                kind: 'surface',
                                condition: b.condition,
                            });
                            return (
                                <button
                                    key={b.condition}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        setActiveBrush({
                                            kind: 'surface',
                                            condition: b.condition,
                                        })
                                    }
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? cn(meta.chipClass, 'ring-2 ring-brand-500/40')
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                                    )}
                                >
                                    <span
                                        className={cn('h-2.5 w-2.5 rounded-xs', meta.dotClass)}
                                    />
                                    <span>{b.label}</span>
                                </button>
                            );
                        })}

                        <span className="mx-1 text-slate-300 dark:text-slate-700">|</span>

                        {TOOTH_STATUS_BRUSHES.map((b) => {
                            const meta = TOOTH_STATUS_META[b.status];
                            const active = isBrushActive({
                                kind: 'toothStatus',
                                status: b.status,
                            });
                            return (
                                <button
                                    key={b.status}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        setActiveBrush({
                                            kind: 'toothStatus',
                                            status: b.status,
                                        })
                                    }
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? cn(meta.badgeClass, 'ring-2 ring-brand-500/40')
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                                    )}
                                >
                                    <span>{b.label}</span>
                                </button>
                            );
                        })}

                        <button
                            type="button"
                            aria-pressed={isBrushActive({ kind: 'eraser' })}
                            onClick={() => setActiveBrush({ kind: 'eraser' })}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                isBrushActive({ kind: 'eraser' })
                                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                            )}
                        >
                            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Limpar</span>
                        </button>
                    </div>
                </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                            Dentes com alterações ({summaryItems.length})
                        </h3>
                    </div>
                    {summaryItems.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Nenhuma alteração registrada neste odontograma.
                        </p>
                    ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto sidebar-scroll">
                            {summaryItems.map((item) => (
                                <li key={item.code}>
                                    <button
                                        type="button"
                                        onClick={() => openToothDetails(item.code)}
                                        aria-label={`Abrir detalhes do dente ${item.code} — ${item.name}`}
                                        title={`Abrir detalhes do dente ${item.code}`}
                                        className="flex w-full items-start justify-between gap-3 py-2.5 px-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                                    >
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                                    {item.code}
                                                </span>
                                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                                    {item.name}
                                                </span>
                                                {item.status !== 'present' && (
                                                    <span
                                                        className={cn(
                                                            'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                                            TOOTH_STATUS_META[item.status]
                                                                .badgeClass,
                                                        )}
                                                    >
                                                        {TOOTH_STATUS_META[item.status].label}
                                                    </span>
                                                )}
                                            </div>
                                            {item.changedSurfaces.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {item.changedSurfaces.map((s) => (
                                                        <span
                                                            key={s.surface}
                                                            className={cn(
                                                                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium',
                                                                SURFACE_CONDITION_META[s.condition]
                                                                    .chipClass,
                                                            )}
                                                        >
                                                            <span>
                                                                {SURFACE_SHORT_LABELS[s.surface]}:
                                                            </span>
                                                            <span>
                                                                {
                                                                    SURFACE_CONDITION_META[
                                                                        s.condition
                                                                    ].label
                                                                }
                                                            </span>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                            {item.notes && (
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                    {item.notes}
                                                </p>
                                            )}
                                        </div>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <Textarea
                        id="odontogram-general-notes"
                        label="Observações gerais do odontograma"
                        rows={6}
                        disabled={!canUpdateClinical}
                        placeholder="Plano de tratamento odontológico, queixas periodontais, oclusão ou recomendações gerais..."
                        value={generalNotes}
                        onChange={(e) =>
                            updateDraft((curr) => ({ ...curr, generalNotes: e.target.value }))
                        }
                    />
                </section>
            </div>

            <ToothDetailModal
                open={toothModal !== null}
                code={modalToothCode}
                data={modalToothData}
                canEdit={canUpdateClinical}
                initialSurface={toothModal?.surface ?? null}
                onChangeStatus={(status) =>
                    applyToothUpdate(modalToothCode, (tooth) => ({ ...tooth, status }))
                }
                onChangeSurface={(surface, condition) =>
                    applyToothUpdate(modalToothCode, (tooth) => ({
                        ...tooth,
                        surfaces: { ...tooth.surfaces, [surface]: condition },
                    }))
                }
                onChangeNotes={(notes) =>
                    applyToothUpdate(modalToothCode, (tooth) => ({ ...tooth, notes }))
                }
                onResetTooth={() =>
                    applyToothUpdate(modalToothCode, () => createDefaultToothData())
                }
                onClose={() => setToothModal(null)}
            />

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
                description="Você possui alterações não salvas no odontograma atual. Se continuar, elas serão perdidas."
                confirmLabel="Descartar e continuar"
                cancelLabel="Voltar ao odontograma"
                variant="danger"
            />

            <ConfirmDialog
                open={confirmDeleteOpen}
                onClose={() => setConfirmDeleteOpen(false)}
                onConfirm={handleConfirmDelete}
                title="Excluir odontograma?"
                description={
                    activeRecord
                        ? `Deseja remover "${activeRecord.title}" do prontuário de ${getPatientDisplayName(patient)}? Esta ação será registrada na trilha de auditoria.`
                        : undefined
                }
                confirmLabel="Excluir odontograma"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
