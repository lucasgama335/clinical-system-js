import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Droplet,
    FileText,
    HeartPulse,
    Pencil,
    Pill,
    Scissors,
    Stethoscope,
    Users,
} from 'lucide-react';
import type { ApiPatientClinicalProfile } from '@/features/patients/types';
import { PatientRecordPageHeader } from '../PatientRecordPageHeader';
import {
    ALCOHOL_USE_LABELS,
    ALLERGY_CATEGORY_LABELS,
    ALLERGY_SEVERITY_BADGE_CLASSES,
    ALLERGY_SEVERITY_LABELS,
    BLOOD_TYPE_LABELS,
    CONDITION_STATUS_BADGE_CLASSES,
    CONDITION_STATUS_LABELS,
    PHYSICAL_ACTIVITY_LABELS,
    SMOKING_STATUS_LABELS,
    sortAllergiesBySeverity,
} from '@/features/patients/utils/clinicalProfile';

interface ClinicalProfileViewProps {
    profile: ApiPatientClinicalProfile;
    canUpdateClinical: boolean;
    isPreparingEdit?: boolean;
    onStartEdit: () => void;
}

function HabitRow({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="space-y-0.5">
            <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
            <dd
                className={
                    value
                        ? 'text-sm font-medium text-slate-900 dark:text-slate-100'
                        : 'text-sm text-slate-400 dark:text-slate-500'
                }
            >
                {value ?? 'Não informado'}
            </dd>
        </div>
    );
}

export function ClinicalProfileView({
    profile,
    canUpdateClinical,
    isPreparingEdit = false,
    onStartEdit,
}: ClinicalProfileViewProps) {
    if (!profile.exists) {
        return (
            <div className="space-y-6">
                <PatientRecordPageHeader
                    icon={Stethoscope}
                    title="Perfil clínico"
                    description="Informações de segurança do paciente, antecedentes relevantes e hábitos de vida sob sigilo clínico."
                />
                <EmptyState
                    icon={<Stethoscope className="h-6 w-6" aria-hidden="true" />}
                    title="Perfil clínico ainda não preenchido"
                    description="Registre alergias, tipo sanguíneo, alertas críticos, comorbidades, medicamentos de uso contínuo e hábitos de vida para apoiar todos os atendimentos."
                    action={
                        canUpdateClinical ? (
                            <Button
                                type="button"
                                size="sm"
                                loading={isPreparingEdit}
                                onClick={onStartEdit}
                                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Preencher perfil clínico
                            </Button>
                        ) : undefined
                    }
                />
            </div>
        );
    }

    const sortedAllergies = sortAllergiesBySeverity(profile.allergies);
    const bloodTypeLabel = profile.bloodType ? BLOOD_TYPE_LABELS[profile.bloodType] : null;

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={Stethoscope}
                title="Perfil clínico"
                description="Informações de segurança do paciente, antecedentes relevantes e hábitos de vida sob sigilo clínico."
                actions={
                    canUpdateClinical ? (
                        <Button
                            type="button"
                            size="sm"
                            loading={isPreparingEdit}
                            onClick={onStartEdit}
                            leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Editar perfil clínico
                        </Button>
                    ) : undefined
                }
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Alergias e segurança crítica */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                            <AlertTriangle
                                className="h-4 w-4 text-rose-600 dark:text-rose-400"
                                aria-hidden="true"
                            />
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Alergias, tipo sanguíneo e alertas
                            </h3>
                        </div>

                        {bloodTypeLabel && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-xs font-semibold text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
                                <Droplet className="h-3 w-3" aria-hidden="true" />
                                <span>{bloodTypeLabel}</span>
                            </span>
                        )}
                    </div>

                    <div className="space-y-2.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Alergias
                        </p>

                        {profile.hasKnownAllergies === false ? (
                            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Paciente nega alergias conhecidas (NKDA).</span>
                            </div>
                        ) : profile.hasKnownAllergies === true && sortedAllergies.length > 0 ? (
                            <ul className="space-y-2.5">
                                {sortedAllergies.map((item, idx) => (
                                    <li
                                        key={`${item.substance}-${idx}`}
                                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-1"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {item.substance}
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                                <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                    {ALLERGY_CATEGORY_LABELS[item.category]}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                                        ALLERGY_SEVERITY_BADGE_CLASSES[
                                                            item.severity
                                                        ],
                                                    )}
                                                >
                                                    {ALLERGY_SEVERITY_LABELS[item.severity]}
                                                </span>
                                            </div>
                                        </div>
                                        {item.reaction && (
                                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                                Reação: {item.reaction}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Alergias ainda não avaliadas.
                            </p>
                        )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Alertas clínicos de destaque
                        </p>
                        {profile.clinicalAlerts ? (
                            <p className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-sm leading-relaxed text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-100 whitespace-pre-line">
                                {profile.clinicalAlerts}
                            </p>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Nenhum alerta clínico registrado.
                            </p>
                        )}
                    </div>
                </section>

                {/* Medicamentos de uso contínuo */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <Pill
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Medicamentos de uso contínuo
                        </h3>
                    </div>

                    {profile.continuousMedications.length > 0 ? (
                        <ul className="space-y-2.5">
                            {profile.continuousMedications.map((med, idx) => (
                                <li
                                    key={`${med.name}-${idx}`}
                                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-1"
                                >
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                            {med.name}
                                        </span>
                                        {(med.dosage || med.frequency) && (
                                            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                                                {[med.dosage, med.frequency]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </span>
                                        )}
                                    </div>
                                    {med.notes && (
                                        <p className="text-xs text-slate-600 dark:text-slate-400">
                                            {med.notes}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-sm text-slate-400 dark:text-slate-500">
                            Nenhum medicamento de uso contínuo registrado.
                        </p>
                    )}
                </section>

                {/* Condições crônicas e comorbidades */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <HeartPulse
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Condições crônicas e comorbidades
                        </h3>
                    </div>

                    {profile.chronicConditions.length > 0 ? (
                        <ul className="space-y-2.5">
                            {profile.chronicConditions.map((cond, idx) => (
                                <li
                                    key={`${cond.name}-${idx}`}
                                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-1"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                            {cond.name}
                                            {cond.diagnosedYear ? (
                                                <span className="ml-1.5 font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                                                    (desde {cond.diagnosedYear})
                                                </span>
                                            ) : null}
                                        </span>
                                        <span
                                            className={cn(
                                                'rounded-md px-2 py-0.5 text-[11px] font-semibold',
                                                CONDITION_STATUS_BADGE_CLASSES[cond.status],
                                            )}
                                        >
                                            {CONDITION_STATUS_LABELS[cond.status]}
                                        </span>
                                    </div>
                                    {cond.notes && (
                                        <p className="text-xs text-slate-600 dark:text-slate-400">
                                            {cond.notes}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-sm text-slate-400 dark:text-slate-500">
                            Nenhuma condição crônica ou comorbidade registrada.
                        </p>
                    )}
                </section>

                {/* Cirurgias, internações e histórico familiar */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <Scissors
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Cirurgias, internações e histórico familiar
                        </h3>
                    </div>

                    <div className="space-y-2.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Cirurgias e internações prévias
                        </p>
                        {profile.pastSurgeries.length > 0 ? (
                            <ul className="space-y-2">
                                {profile.pastSurgeries.map((surgery, idx) => (
                                    <li
                                        key={`${surgery.procedure}-${idx}`}
                                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40 space-y-1"
                                    >
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                {surgery.procedure}
                                            </span>
                                            {surgery.year && (
                                                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                                    {surgery.year}
                                                </span>
                                            )}
                                        </div>
                                        {surgery.notes && (
                                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                                {surgery.notes}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Nenhuma cirurgia ou internação prévia registrada.
                            </p>
                        )}
                    </div>

                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Histórico familiar</span>
                        </div>
                        {profile.familyHistory ? (
                            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                                {profile.familyHistory}
                            </p>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Não informado.
                            </p>
                        )}
                    </div>
                </section>

                {/* Hábitos de vida */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <Activity
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Hábitos de vida
                        </h3>
                    </div>

                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <HabitRow
                            label="Tabagismo"
                            value={
                                profile.smokingStatus
                                    ? SMOKING_STATUS_LABELS[profile.smokingStatus]
                                    : null
                            }
                        />
                        <HabitRow
                            label="Etilismo"
                            value={
                                profile.alcoholUse ? ALCOHOL_USE_LABELS[profile.alcoholUse] : null
                            }
                        />
                        <HabitRow
                            label="Atividade física"
                            value={
                                profile.physicalActivity
                                    ? PHYSICAL_ACTIVITY_LABELS[profile.physicalActivity]
                                    : null
                            }
                        />
                    </dl>
                </section>

                {/* Observações clínicas gerais */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <FileText
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Observações clínicas gerais
                        </h3>
                    </div>

                    {profile.generalClinicalNotes ? (
                        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                            {profile.generalClinicalNotes}
                        </p>
                    ) : (
                        <p className="text-sm text-slate-400 dark:text-slate-500">
                            Nenhuma observação clínica geral registrada.
                        </p>
                    )}
                </section>
            </div>

            {profile.updatedAt && (
                <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <span>
                        Última revisão por{' '}
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                            {profile.updatedByName ?? 'Profissional da equipe'}
                        </strong>
                    </span>
                    <span className="font-mono tabular-nums">
                        Atualizado em {formatDateTime(profile.updatedAt)}
                    </span>
                </footer>
            )}
        </div>
    );
}
