import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { cn } from '@/shared/utils/cn';
import {
    Activity,
    AlertTriangle,
    Check,
    HeartPulse,
    Pill,
    RefreshCw,
    Scissors,
    ShieldCheck,
    Stethoscope,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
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

const SECTION_NAV = [
    { id: 'profile-allergies', label: 'Alergias e alertas', icon: AlertTriangle },
    { id: 'profile-medications', label: 'Medicamentos', icon: Pill },
    { id: 'profile-conditions', label: 'Condições crônicas', icon: HeartPulse },
    { id: 'profile-surgeries', label: 'Cirurgias e histórico', icon: Scissors },
    { id: 'profile-lifestyle', label: 'Hábitos e observações', icon: Activity },
] as const;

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
    const [activeSection, setActiveSection] = useState<string>(SECTION_NAV[0].id);

    useEffect(() => {
        if (typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            (entries) => {
                const visibleSection = entries
                    .filter((entry) => entry.isIntersecting)
                    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
                if (visibleSection?.target.id) {
                    setActiveSection(visibleSection.target.id);
                }
            },
            { rootMargin: '-120px 0px -65% 0px', threshold: 0 },
        );
        for (const item of SECTION_NAV) {
            const element = document.getElementById(item.id);
            if (element) observer.observe(element);
        }
        return () => observer.disconnect();
    }, []);

    const sectionCounts: Partial<Record<(typeof SECTION_NAV)[number]['id'], number>> = {
        'profile-allergies': allergyStatus === 'has_allergies' ? allergiesArray.fields.length : 0,
        'profile-medications': medicationsArray.fields.length,
        'profile-conditions': conditionsArray.fields.length,
        'profile-surgeries': surgeriesArray.fields.length,
    };
    const sectionNavItems = SECTION_NAV.map((item) => ({
        ...item,
        count: sectionCounts[item.id],
    }));

    const handleNavigateSection = (sectionId: string) => {
        setActiveSection(sectionId);
        document.getElementById(sectionId)?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
        });
    };

    return (
        <form onSubmit={submitHandler} noValidate className="space-y-5">
            <header className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-linear-to-r from-brand-50/90 via-sky-50/50 to-transparent dark:from-brand-500/10 dark:via-sky-500/5"
                />
                <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                        <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm dark:bg-brand-500"
                            aria-hidden="true"
                        >
                            <Stethoscope className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                                    {existingProfile.exists
                                        ? 'Editar perfil clínico fixo'
                                        : 'Preencher perfil clínico fixo'}
                                </h2>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                                        isDirty
                                            ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200'
                                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/25 dark:text-emerald-200',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'h-1.5 w-1.5 rounded-full',
                                            isDirty ? 'bg-amber-500' : 'bg-emerald-500',
                                        )}
                                        aria-hidden="true"
                                    />
                                    {isDirty
                                        ? 'Alterações não salvas'
                                        : 'Sem alterações pendentes'}
                                </span>
                            </div>
                            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                Informações de segurança e antecedentes do paciente. Alergias e
                                alertas críticos aparecem automaticamente no cabeçalho do
                                prontuário.
                            </p>
                        </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isPending}
                            onClick={handleRequestCancel}
                            leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="rounded-xl"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            loading={isPending}
                            leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="rounded-xl"
                        >
                            Salvar perfil clínico
                        </Button>
                    </div>
                </div>
            </header>

            {confirmingDiscard && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
                >
                    <div className="flex items-start gap-3">
                        <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                            aria-hidden="true"
                        >
                            <AlertTriangle className="h-4 w-4" />
                        </span>
                        <div className="space-y-0.5">
                            <p className="font-semibold">Descartar alterações não salvas?</p>
                            <p className="text-xs opacity-90 sm:text-sm">
                                As edições feitas neste formulário clínico serão perdidas.
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmingDiscard(false)}
                            className="rounded-xl"
                        >
                            Continuar editando
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={onCancel}
                            className="rounded-xl"
                        >
                            Descartar alterações
                        </Button>
                    </div>
                </div>
            )}

            {conflictMessage && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100"
                >
                    <div className="flex items-start gap-3">
                        <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                            aria-hidden="true"
                        >
                            <AlertTriangle className="h-4 w-4" />
                        </span>
                        <div className="space-y-0.5">
                            <p className="font-semibold">
                                Perfil clínico modificado por outro profissional
                            </p>
                            <p className="text-xs opacity-90 sm:text-sm">{conflictMessage}</p>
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
                        className="shrink-0 self-start rounded-xl sm:self-auto"
                    >
                        Recarregar versão atual
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[220px_minmax(0,1fr)] xl:items-start">
                <aside className="sticky top-24 hidden self-start xl:block">
                    <nav
                        aria-label="Seções do perfil clínico"
                        className="space-y-1 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900"
                    >
                        <p className="px-2.5 pt-1 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                            Seções do perfil
                        </p>
                        {sectionNavItems.map((item) => {
                            const active = activeSection === item.id;
                            const Icon = item.icon;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleNavigateSection(item.id)}
                                    aria-current={active ? 'location' : undefined}
                                    className={cn(
                                        'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors',
                                        active
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white',
                                    )}
                                >
                                    <Icon
                                        className={cn(
                                            'h-3.5 w-3.5 shrink-0',
                                            active ? '' : 'opacity-75',
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                    {typeof item.count === 'number' && item.count > 0 && (
                                        <span
                                            className={cn(
                                                'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold tabular-nums',
                                                active
                                                    ? 'bg-white/80 text-brand-700 dark:bg-slate-900/60 dark:text-brand-200'
                                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                                            )}
                                        >
                                            {item.count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                        <div className="mt-2 flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            <ShieldCheck
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                            <span>
                                Preencha apenas informações confirmadas. Alterações ficam
                                registradas na timeline e na auditoria.
                            </span>
                        </div>
                    </nav>
                </aside>

                <div className="min-w-0 space-y-5">
                    <nav
                        aria-label="Ir para seção do perfil clínico"
                        className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] xl:hidden [&::-webkit-scrollbar]:hidden"
                    >
                        <div className="flex gap-2">
                            {sectionNavItems.map((item) => {
                                const active = activeSection === item.id;
                                const Icon = item.icon;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleNavigateSection(item.id)}
                                        aria-current={active ? 'location' : undefined}
                                        className={cn(
                                            'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors',
                                            active
                                                ? 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-200'
                                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </nav>

                    <AllergiesAndAlertsSection
                        id="profile-allergies"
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

                    <LifestyleAndNotesSection
                        id="profile-lifestyle"
                        register={register}
                        errors={errors}
                    />

                    <div className="flex flex-col-reverse gap-3 rounded-3xl border border-slate-200/80 bg-white/95 px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/95">
                        <p className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span
                                className={cn(
                                    'h-2 w-2 rounded-full',
                                    isDirty ? 'bg-amber-500' : 'bg-emerald-500',
                                )}
                                aria-hidden="true"
                            />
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
                                className="rounded-xl"
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                loading={isPending}
                                leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="rounded-xl"
                            >
                                Salvar perfil clínico
                            </Button>
                        </div>
                    </div>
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
