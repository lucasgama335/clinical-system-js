import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { AlertTriangle, Check, RefreshCw, X } from 'lucide-react';
import { useClinicalProfileForm } from '@/features/patients/hooks/useClinicalProfileForm';
import type { ApiPatientClinicalProfile } from '@/features/patients/types';
import { AllergiesAndAlertsSection } from './sections/AllergiesAndAlertsSection';
import { ChronicConditionsSection } from './sections/ChronicConditionsSection';
import { ContinuousMedicationsSection } from './sections/ContinuousMedicationsSection';
import { LifestyleAndNotesSection } from './sections/LifestyleAndNotesSection';
import { PastSurgeriesSection } from './sections/PastSurgeriesSection';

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
    const {
        register,
        submitHandler,
        errors,
        isDirty,
        isPending,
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
    } = useClinicalProfileForm({
        patientId,
        existingProfile,
        onCancel,
        onSaved,
    });

    return (
        <form onSubmit={submitHandler} noValidate className="space-y-6">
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
                        disabled={isPending}
                        onClick={handleRequestCancel}
                        leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="submit"
                        size="sm"
                        loading={isPending}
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

            <AllergiesAndAlertsSection
                register={register}
                errors={errors}
                allergyStatus={allergyStatus}
                allergiesArray={allergiesArray}
                onSelectAllergyStatus={handleSelectAllergyStatus}
            />

            <ContinuousMedicationsSection
                register={register}
                errors={errors}
                medicationsArray={medicationsArray}
            />

            <ChronicConditionsSection
                register={register}
                errors={errors}
                conditionsArray={conditionsArray}
            />

            <PastSurgeriesSection
                register={register}
                errors={errors}
                surgeriesArray={surgeriesArray}
            />

            <LifestyleAndNotesSection register={register} errors={errors} />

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
                        disabled={isPending}
                        onClick={handleRequestCancel}
                    >
                        Cancelar
                    </Button>
                    <Button
                        type="submit"
                        size="sm"
                        loading={isPending}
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
