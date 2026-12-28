import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    ClipboardList,
    History,
    Loader2,
    RefreshCw,
    Save,
    StickyNote,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    useDentalFollowupDetail,
    useUpdateDentalFollowup,
    useUpdateDentalFollowupStage,
} from '../api/dentalFollowupsApi';
import { DENTAL_FOLLOWUP_STAGES } from '../constants';
import type { DentalFollowupDetail, DentalFollowupOptions, DentalFollowupStage } from '../types';
import { FollowUpAppointmentSection } from './FollowUpAppointmentSection';
import {
    FollowUpDentalServiceSearchField,
    FollowUpProfessionalSearchField,
} from './FollowUpCatalogSearchFields';
import { FollowUpFinancialTab } from './FollowUpFinancialTab';
import { FollowUpHistorySection } from './FollowUpHistorySection';
import { FollowUpLabelField } from './FollowUpLabelField';
import { FollowUpLaboratoryField } from './FollowUpLaboratoryField';
import { FollowUpNotesSection } from './FollowUpNotesSection';
import { FollowUpStageDatesModal } from './FollowUpStageDatesModal';
import { FollowUpToothRegionPicker } from './FollowUpToothRegionPicker';
import { PatientSearchField, type PatientSelection } from './PatientSearchField';
import { stageRequiresDates } from '../utils';

type DrawerTab = 'service' | 'notes' | 'history' | 'financial';

interface ServiceFormState {
    patient: PatientSelection | null;
    professionalId: string;
    serviceId: string;
    description: string;
    labelId: string | null;
    toothCodes: string[];
    regions: string[];
    color: string;
    laboratoryId: string | null;
    labInstructions: string;
    sentDate: string;
    deliveryDueDate: string;
}

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function buildFormState(detail: DentalFollowupDetail): ServiceFormState {
    return {
        patient: detail.patientId ? { id: detail.patientId, name: detail.patientName } : null,
        professionalId: detail.professionalId ?? '',
        serviceId: detail.serviceId ?? '',
        description: detail.description,
        labelId: detail.label?.id ?? null,
        toothCodes: [...detail.toothCodes],
        regions: [...detail.regions],
        color: detail.color ?? '',
        laboratoryId: detail.laboratory?.id ?? null,
        labInstructions: detail.labInstructions ?? '',
        sentDate: detail.sentDate ?? '',
        deliveryDueDate: detail.deliveryDueDate ?? '',
    };
}

function FollowUpServiceTab({
    detail,
    options,
    canManage,
}: {
    detail: DentalFollowupDetail;
    options: DentalFollowupOptions | undefined;
    canManage: boolean;
}) {
    const addToast = useAppStore((s) => s.addToast);
    const updateMutation = useUpdateDentalFollowup();
    const [form, setForm] = useState<ServiceFormState>(() => buildFormState(detail));

    const professionals = options?.professionals ?? [];
    const services = options?.services ?? [];
    const labels = options?.labels ?? [];
    const laboratories = options?.laboratories ?? [];
    const serviceOption = services.find((service) => service.id === detail.serviceId) ?? null;
    const disabled = !canManage || updateMutation.isPending;

    const handleSave = async () => {
        if (!form.patient) {
            addToast({
                variant: 'error',
                title: 'Paciente obrigatório',
                description: 'Selecione o paciente do serviço.',
            });
            return;
        }
        if (!form.professionalId || !form.serviceId) {
            addToast({
                variant: 'error',
                title: 'Campos obrigatórios',
                description: 'Selecione o profissional e o serviço odontológico.',
            });
            return;
        }
        if (form.description.trim().length < 2) {
            addToast({
                variant: 'error',
                title: 'Descrição inválida',
                description: 'Informe a descrição do serviço com pelo menos 2 caracteres.',
            });
            return;
        }
        if (stageRequiresDates(detail.stage) && (!form.sentDate || !form.deliveryDueDate)) {
            addToast({
                variant: 'error',
                title: 'Datas obrigatórias',
                description: 'Informe a data de envio e o prazo de entrega.',
            });
            return;
        }
        if (form.sentDate && form.deliveryDueDate && form.deliveryDueDate < form.sentDate) {
            addToast({
                variant: 'error',
                title: 'Datas inválidas',
                description: 'O prazo de entrega não pode ser anterior à data de envio.',
            });
            return;
        }
        const color = form.color.trim();
        if (color.length > 0 && !HEX_COLOR_REGEX.test(color)) {
            addToast({
                variant: 'error',
                title: 'Cor inválida',
                description: 'Use uma cor hexadecimal (ex.: #F59E0B) ou deixe o campo vazio.',
            });
            return;
        }
        try {
            const updated = await updateMutation.mutateAsync({
                id: detail.id,
                payload: {
                    patientId: form.patient.id,
                    professionalId: form.professionalId,
                    serviceId: form.serviceId,
                    description: form.description.trim(),
                    labelId: form.labelId,
                    toothCodes: form.toothCodes,
                    regions: form.regions,
                    color: color.length > 0 ? color : null,
                    laboratoryId: form.laboratoryId,
                    labInstructions: form.labInstructions.trim() || null,
                    sentDate: form.sentDate || null,
                    deliveryDueDate: form.deliveryDueDate || null,
                    expectedUpdatedAt: detail.updatedAt,
                },
            });
            setForm(buildFormState(updated));
            addToast({
                variant: 'success',
                title: 'Serviço atualizado',
                description: 'As alterações foram salvas e registradas no histórico.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar as alterações',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <div className="space-y-4">
            {detail.stage === 'scheduled' && (
                <FollowUpAppointmentSection
                    detail={detail}
                    serviceOption={serviceOption}
                    canManage={canManage}
                />
            )}

            <PatientSearchField
                value={form.patient}
                disabled={disabled}
                onChange={(patient) =>
                    setForm((current) => (current ? { ...current, patient } : current))
                }
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FollowUpProfessionalSearchField
                    professionals={professionals}
                    value={form.professionalId}
                    selectedFallbackLabel={detail.professionalName}
                    disabled={disabled}
                    onChange={(professionalId) => setForm({ ...form, professionalId })}
                />
                <FollowUpDentalServiceSearchField
                    services={services}
                    value={form.serviceId}
                    selectedFallbackLabel={detail.serviceName}
                    disabled={disabled}
                    onChange={(serviceId) => setForm({ ...form, serviceId })}
                />
            </div>

            <Textarea
                label="Descrição do serviço"
                requiredMark
                value={form.description}
                rows={3}
                maxLength={5000}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
            />

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/30">
                <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        Envio e prazo de entrega
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {stageRequiresDates(detail.stage)
                            ? 'Obrigatórios nesta etapa para controle de atrasos.'
                            : 'Serão obrigatórios a partir da etapa Envio.'}
                    </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Data de envio"
                        requiredMark={stageRequiresDates(detail.stage)}
                        type="date"
                        value={form.sentDate}
                        disabled={disabled}
                        onChange={(event) => setForm({ ...form, sentDate: event.target.value })}
                    />
                    <Input
                        label="Prazo de entrega"
                        requiredMark={stageRequiresDates(detail.stage)}
                        type="date"
                        value={form.deliveryDueDate}
                        disabled={disabled}
                        onChange={(event) =>
                            setForm({ ...form, deliveryDueDate: event.target.value })
                        }
                    />
                </div>
            </div>

            <FollowUpLabelField
                labels={labels}
                value={form.labelId}
                disabled={disabled}
                onChange={(labelId) => setForm({ ...form, labelId })}
            />

            <FollowUpToothRegionPicker
                toothCodes={form.toothCodes}
                regions={form.regions}
                disabled={disabled}
                onToothCodesChange={(toothCodes) => setForm({ ...form, toothCodes })}
                onRegionsChange={(regions) => setForm({ ...form, regions })}
            />

            <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                    <Input
                        label="Cor do serviço"
                        value={form.color}
                        maxLength={7}
                        disabled={disabled}
                        placeholder="#F59E0B"
                        helperText="Opcional. Use formato hexadecimal (#RRGGBB)."
                        onChange={(event) => setForm({ ...form, color: event.target.value })}
                    />
                </div>
                <span
                    className="mb-7 h-10 w-12 shrink-0 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                    title="Pré-visualização da cor"
                    aria-hidden="true"
                >
                    <span
                        className="block h-full w-full rounded-md border border-slate-200/70 dark:border-slate-700"
                        style={{
                            backgroundColor: HEX_COLOR_REGEX.test(form.color.trim())
                                ? form.color.trim()
                                : '#e2e8f0',
                        }}
                    />
                </span>
            </div>

            <FollowUpLaboratoryField
                laboratories={laboratories}
                value={form.laboratoryId}
                disabled={disabled}
                onChange={(laboratoryId) => setForm({ ...form, laboratoryId })}
            />

            <Textarea
                label="Instruções para o laboratório"
                value={form.labInstructions}
                rows={4}
                maxLength={5000}
                disabled={disabled}
                placeholder="Orientações de material, cor, prazo ou acabamento..."
                onChange={(event) => setForm({ ...form, labInstructions: event.target.value })}
            />

            {canManage && (
                <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                    <Button
                        type="button"
                        loading={updateMutation.isPending}
                        onClick={() => void handleSave()}
                        leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
                    >
                        Salvar alterações
                    </Button>
                </div>
            )}
        </div>
    );
}

interface FollowUpDetailDrawerProps {
    caseId: string | null;
    options: DentalFollowupOptions | undefined;
    canManage: boolean;
    onClose: () => void;
}

export function FollowUpDetailDrawer({
    caseId,
    options,
    canManage,
    onClose,
}: FollowUpDetailDrawerProps) {
    const addToast = useAppStore((s) => s.addToast);
    const detailQuery = useDentalFollowupDetail(caseId);
    const stageMutation = useUpdateDentalFollowupStage();
    const [rawActiveTab, setRawActiveTab] = useState<DrawerTab>('service');
    const [serviceTabVersion, setServiceTabVersion] = useState(0);
    const [stageDatesModal, setStageDatesModal] = useState<{
        stage: DentalFollowupStage;
        sentDate: string | null;
        deliveryDueDate: string | null;
    } | null>(null);
    const [stageDatesError, setStageDatesError] = useState<string | null>(null);

    const detail = detailQuery.data ?? null;

    useEffect(() => {
        if (!caseId) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (stageDatesModal !== null || stageMutation.isPending) return;
                if (document.querySelectorAll('[role="dialog"]').length > 1) return;
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [caseId, onClose, stageDatesModal, stageMutation.isPending]);

    if (!caseId) {
        return null;
    }

    const services = options?.services ?? [];
    const serviceOption = detail
        ? (services.find((service) => service.id === detail.serviceId) ?? null)
        : null;
    const showFinancialTab = Boolean(
        detail &&
        (detail.stage === 'done' || detail.hasFinancialOrder || detail.financialOrder !== null),
    );
    const activeTab: DrawerTab =
        rawActiveTab === 'financial' && !showFinancialTab ? 'service' : rawActiveTab;

    const handleStageChange = async (stage: DentalFollowupStage) => {
        if (!detail || stage === detail.stage) return;
        try {
            await stageMutation.mutateAsync({
                id: detail.id,
                payload: { stage, expectedUpdatedAt: detail.updatedAt },
            });
            addToast({
                variant: 'success',
                title: 'Etapa atualizada',
                description: 'A movimentação foi registrada no histórico do serviço.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível alterar a etapa',
                description: getApiErrorMessage(error),
            });
            void detailQuery.refetch();
        }
    };

    const handleStageSelect = (stage: DentalFollowupStage) => {
        if (!detail || stage === detail.stage) return;
        if (stageRequiresDates(stage) && (!detail.sentDate || !detail.deliveryDueDate)) {
            setStageDatesError(null);
            setStageDatesModal({
                stage,
                sentDate: detail.sentDate,
                deliveryDueDate: detail.deliveryDueDate,
            });
            return;
        }
        void handleStageChange(stage);
    };

    const handleConfirmStageDates = async (dates: {
        sentDate: string;
        deliveryDueDate: string;
    }) => {
        if (!detail || !stageDatesModal) return;
        setStageDatesError(null);
        try {
            await stageMutation.mutateAsync({
                id: detail.id,
                payload: {
                    stage: stageDatesModal.stage,
                    sentDate: dates.sentDate,
                    deliveryDueDate: dates.deliveryDueDate,
                    expectedUpdatedAt: detail.updatedAt,
                },
            });
            await detailQuery.refetch();
            setServiceTabVersion((current) => current + 1);
            setStageDatesModal(null);
            addToast({
                variant: 'success',
                title: 'Etapa atualizada',
                description: 'As datas foram salvas e a movimentação registrada no histórico.',
            });
        } catch (error) {
            setStageDatesError(getApiErrorMessage(error));
        }
    };

    const tabs: Array<{
        key: DrawerTab;
        label: string;
        icon: typeof ClipboardList;
        count?: number;
    }> = detail
        ? [
              { key: 'service', label: 'Serviço', icon: ClipboardList },
              { key: 'notes', label: 'Anotações', icon: StickyNote, count: detail.notes.length },
              { key: 'history', label: 'Histórico', icon: History, count: detail.history.length },
              ...(showFinancialTab
                  ? [{ key: 'financial' as const, label: 'Financeiro', icon: Wallet }]
                  : []),
          ]
        : [];

    return (
        <div
            className="fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <aside
                role="dialog"
                aria-modal="true"
                aria-label="Serviço do FollowUp Odontológico"
                onMouseDown={(event) => event.stopPropagation()}
                className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
                <header className="shrink-0 border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                                FollowUp Odontológico
                            </p>
                            <h2 className="mt-0.5 truncate font-display text-lg font-bold text-slate-950 dark:text-white">
                                {detail ? detail.patientName : 'Carregando...'}
                            </h2>
                            {detail && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                    <p className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                                        {detail.serviceName} · {detail.professionalName}
                                    </p>
                                    {detail.isOverdue && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200/70 dark:bg-red-500/15 dark:text-red-200 dark:ring-red-500/30">
                                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                            Em atraso
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Fechar painel"
                            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                    </div>

                    {detail && (
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                            <div className="min-w-0 flex-1 sm:max-w-xs">
                                <Select
                                    label="Etapa atual"
                                    value={detail.stage}
                                    disabled={!canManage || stageMutation.isPending}
                                    onChange={(event) =>
                                        handleStageSelect(event.target.value as DentalFollowupStage)
                                    }
                                >
                                    {DENTAL_FOLLOWUP_STAGES.map((stage) => (
                                        <option key={stage.stage} value={stage.stage}>
                                            {stage.label}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Atualizado em {formatDateTime(detail.updatedAt)}
                            </p>
                        </div>
                    )}
                </header>

                {detailQuery.isLoading && !detail ? (
                    <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando serviço...</span>
                    </div>
                ) : detailQuery.isError && !detail ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                        <AlertTriangle className="h-8 w-8 text-amber-500" aria-hidden="true" />
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Não foi possível carregar o serviço
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {getApiErrorMessage(detailQuery.error)}
                        </p>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void detailQuery.refetch()}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                ) : detail ? (
                    <>
                        <nav
                            role="tablist"
                            aria-label="Seções do serviço"
                            className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-4 pt-3 sm:px-5 dark:border-slate-800"
                        >
                            {tabs.map((tab) => {
                                const Icon = tab.icon;
                                const active = activeTab === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setRawActiveTab(tab.key)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-lg border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                                            active
                                                ? 'border-brand-700 text-brand-700 dark:border-brand-400 dark:text-brand-300'
                                                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                                        )}
                                    >
                                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>{tab.label}</span>
                                        {typeof tab.count === 'number' && (
                                            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                {tab.count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </nav>

                        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                            {activeTab === 'service' && (
                                <FollowUpServiceTab
                                    key={`${detail.id}:${detail.updatedAt}:${serviceTabVersion}`}
                                    detail={detail}
                                    options={options}
                                    canManage={canManage}
                                />
                            )}

                            {activeTab === 'notes' && (
                                <FollowUpNotesSection
                                    caseId={detail.id}
                                    notes={detail.notes}
                                    disabled={!canManage}
                                />
                            )}

                            {activeTab === 'history' && (
                                <FollowUpHistorySection history={detail.history} />
                            )}

                            {activeTab === 'financial' && showFinancialTab && (
                                <FollowUpFinancialTab
                                    detail={detail}
                                    serviceOption={serviceOption}
                                />
                            )}
                        </div>
                    </>
                ) : null}
            </aside>

            <FollowUpStageDatesModal
                open={stageDatesModal !== null}
                stage={stageDatesModal?.stage ?? 'sent'}
                initialSentDate={stageDatesModal?.sentDate ?? null}
                initialDeliveryDueDate={stageDatesModal?.deliveryDueDate ?? null}
                isSubmitting={stageMutation.isPending}
                errorMessage={stageDatesError}
                onClose={() => {
                    if (stageMutation.isPending) return;
                    setStageDatesModal(null);
                    setStageDatesError(null);
                }}
                onConfirm={(dates) => void handleConfirmStageDates(dates)}
            />
        </div>
    );
}
