import { useClinicalEvolutionForm } from '@/features/patients/hooks/useClinicalEvolutionForm';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientClinicalEvolution,
} from '@/features/patients/types';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { AlertTriangle, Check, RefreshCw, X } from 'lucide-react';
import { EvolutionAiUsageIndicator } from './EvolutionAiUsageIndicator';
import { EvolutionMetadataSection } from './sections/EvolutionMetadataSection';
import { EvolutionSoapSection } from './sections/EvolutionSoapSection';
import { EvolutionVitalSignsSection } from './sections/EvolutionVitalSignsSection';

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
    const {
        isEditing,
        isEditingThirdParty,
        control,
        register,
        setValue,
        submitHandler,
        errors,
        isDirty,
        isSubmitting,
        dictation,
        aiImprovement,
        aiLimit,
        isAiLimitLoading,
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
    } = useClinicalEvolutionForm({
        patientId,
        currentUserId,
        existingEvolution,
        availableDepartments,
        defaultDepartmentId,
        onCancel,
        onSaved,
    });

    return (
        <>
            <form onSubmit={submitHandler} noValidate className="space-y-6">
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
                                {existingEvolution?.author?.name}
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
                <EvolutionAiUsageIndicator limit={aiLimit} isLoading={isAiLimitLoading} />
                <EvolutionMetadataSection
                    control={control}
                    register={register}
                    errors={errors}
                    departmentOptions={departmentOptions}
                    dictation={dictation}
                    aiImprovement={aiImprovement}
                    onDepartmentSelect={(departmentId) =>
                        setValue('departmentId', departmentId, {
                            shouldDirty: true,
                            shouldValidate: true,
                        })
                    }
                />
                <EvolutionVitalSignsSection
                    control={control}
                    register={register}
                    errors={errors}
                    showVitals={showVitals}
                    onToggleVitals={() => setShowVitals((prev) => !prev)}
                />
                <EvolutionSoapSection
                    control={control}
                    register={register}
                    errors={errors}
                    diagnosesArray={diagnosesArray}
                    onMarkPrimaryDiagnosis={handleMarkPrimaryDiagnosis}
                    dictation={dictation}
                    aiImprovement={aiImprovement}
                />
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
