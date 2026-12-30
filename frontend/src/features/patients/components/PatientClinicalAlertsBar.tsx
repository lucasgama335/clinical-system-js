import { buildRoute } from '@/app/router/routeMeta';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatPhoneMask } from '@/shared/utils/masks';
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { ApiPatient, ApiPatientClinicalProfile } from '../types';
import { getGuardianRequirementReason } from '../utils/clinical';
import {
    ALLERGY_SEVERITY_BADGE_CLASSES,
    ALLERGY_SEVERITY_LABELS,
    sortAllergiesBySeverity,
} from '../utils/clinicalProfile';

interface PatientClinicalAlertsBarProps {
    patient: ApiPatient;
    isMinor: boolean;
    requiresGuardian: boolean;
    canViewClinical: boolean;
    clinicalProfile: ApiPatientClinicalProfile | undefined;
    loadingClinicalProfile: boolean;
    fetchingClinicalProfile: boolean;
    clinicalProfileError: boolean;
    onRefetchClinicalProfile: () => void;
}

export function PatientClinicalAlertsBar({
    patient,
    isMinor,
    requiresGuardian,
    canViewClinical,
    clinicalProfile,
    loadingClinicalProfile,
    fetchingClinicalProfile,
    clinicalProfileError,
    onRefetchClinicalProfile,
}: PatientClinicalAlertsBarProps) {
    const sortedAllergies = clinicalProfile?.allergies
        ? sortAllergiesBySeverity(clinicalProfile.allergies)
        : [];
    const hasSevereAllergy = sortedAllergies.some((item) => item.severity === 'severe');
    const clinicalAlertsText = clinicalProfile?.clinicalAlerts?.trim() || null;

    const hasAnythingToShow =
        requiresGuardian ||
        (canViewClinical &&
            (loadingClinicalProfile ||
                clinicalProfileError ||
                !clinicalProfile ||
                (clinicalProfile.hasKnownAllergies === true && sortedAllergies.length > 0) ||
                Boolean(clinicalAlertsText)));

    if (!hasAnythingToShow) return null;

    return (
        <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
            {requiresGuardian && (
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100"
                >
                    <ShieldAlert
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                        <strong className="font-semibold">
                            Acompanhamento com responsável legal:
                        </strong>{' '}
                        {getGuardianRequirementReason(isMinor, patient.isIncapable)}
                        {patient.legalGuardianName
                            ? ` · Responsável: ${patient.legalGuardianName}${patient.legalGuardianRelationship ? ` (${patient.legalGuardianRelationship})` : ''}${patient.legalGuardianPhone ? ` · ${formatPhoneMask(patient.legalGuardianPhone)}` : ''}.`
                            : '.'}
                    </p>
                </div>
            )}
            {canViewClinical && loadingClinicalProfile && (
                <div
                    role="status"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400"
                >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Carregando alergias e alertas clínicos...</span>
                </div>
            )}
            {canViewClinical &&
                !loadingClinicalProfile &&
                (clinicalProfileError || !clinicalProfile) && (
                    <div
                        role="alert"
                        className="flex flex-col gap-2.5 rounded-xl border border-red-200/90 bg-red-50/85 px-3.5 py-2.5 text-xs text-red-950 sm:flex-row sm:items-center sm:justify-between dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100"
                    >
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                                aria-hidden="true"
                            />
                            <p className="leading-relaxed">
                                <strong className="font-semibold">
                                    Alertas clínicos indisponíveis:
                                </strong>{' '}
                                não foi possível carregar alergias e alertas. Confirme diretamente
                                antes de prescrever ou administrar medicações.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={fetchingClinicalProfile}
                            onClick={onRefetchClinicalProfile}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="shrink-0 self-start sm:self-center"
                        >
                            Tentar novamente
                        </Button>
                    </div>
                )}
            {canViewClinical &&
                !loadingClinicalProfile &&
                !clinicalProfileError &&
                clinicalProfile &&
                clinicalProfile.hasKnownAllergies === true &&
                sortedAllergies.length > 0 && (
                    <div
                        role="alert"
                        className={cn(
                            'flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between',
                            hasSevereAllergy
                                ? 'border-red-200/90 bg-red-50/85 text-red-950 dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100'
                                : 'border-amber-200/90 bg-amber-50/80 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/25 dark:text-amber-100',
                        )}
                    >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <AlertTriangle
                                className={cn(
                                    'h-4 w-4 shrink-0',
                                    hasSevereAllergy
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-amber-600 dark:text-amber-400',
                                )}
                                aria-hidden="true"
                            />
                            <span className="font-semibold">
                                Alergias ({sortedAllergies.length}):
                            </span>
                            {sortedAllergies.slice(0, 6).map((allergy, index) => (
                                <span
                                    key={`${allergy.substance}-${index}`}
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                                        ALLERGY_SEVERITY_BADGE_CLASSES[allergy.severity],
                                    )}
                                >
                                    <span className="font-semibold">{allergy.substance}</span>
                                    <span className="opacity-75">
                                        · {ALLERGY_SEVERITY_LABELS[allergy.severity]}
                                    </span>
                                </span>
                            ))}
                            {sortedAllergies.length > 6 && (
                                <span className="inline-flex items-center rounded-md bg-white/70 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-900/60">
                                    +{sortedAllergies.length - 6} mais
                                </span>
                            )}
                        </div>
                        <Link
                            to={buildRoute('patientRecordClinicalProfile', {
                                patientId: patient.id,
                            })}
                            className="shrink-0 self-start text-[11px] font-semibold underline-offset-2 hover:underline sm:self-center"
                        >
                            Ver detalhes
                        </Link>
                    </div>
                )}
            {canViewClinical &&
                !loadingClinicalProfile &&
                !clinicalProfileError &&
                clinicalProfile &&
                clinicalAlertsText && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-100"
                    >
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                            aria-hidden="true"
                        />
                        <p className="leading-relaxed">
                            <strong className="font-semibold">Alerta clínico:</strong>{' '}
                            {clinicalAlertsText}
                        </p>
                    </div>
                )}
        </div>
    );
}
