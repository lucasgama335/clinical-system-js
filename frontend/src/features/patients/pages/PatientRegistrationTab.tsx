import { buildRoute } from '@/app/router/routeMeta';
import { Button } from '@/shared/components/ui/Button';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import {
    Briefcase,
    HeartHandshake,
    MapPin,
    Pencil,
    Phone,
    ShieldCheck,
    User,
    Users,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import {
    BIOLOGICAL_SEX_LABELS,
    calculateAge,
    formatPatientAddress,
    GENDER_IDENTITY_LABELS,
    MARITAL_STATUS_LABELS,
} from '../utils/clinical';
import { PatientCommunicationConsentCard } from '@/features/whatsapp/components/PatientCommunicationConsentCard';
import { usePatientRecordContext } from './patientRecordContext';

function DetailRow({
    label,
    value,
    mono = false,
}: {
    label: string;
    value: string | null | undefined;
    mono?: boolean;
}) {
    const normalized = value?.trim();

    return (
        <div className="space-y-0.5">
            <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
            <dd
                className={
                    normalized
                        ? mono
                            ? 'font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 wrap-break-word'
                            : 'text-sm font-medium text-slate-900 dark:text-slate-100 wrap-break-word'
                        : 'text-sm text-slate-400 dark:text-slate-500'
                }
            >
                {normalized || 'Não informado'}
            </dd>
        </div>
    );
}

export function PatientRegistrationTab() {
    const navigate = useNavigate();
    const { patient, canUpdate } = usePatientRecordContext();

    const age = calculateAge(patient.birthDate);
    const formattedAddress = formatPatientAddress(patient);
    const genderIdentityLabel = patient.genderIdentity
        ? patient.genderIdentity === 'other' && patient.genderIdentityOther
            ? `${GENDER_IDENTITY_LABELS.other} (${patient.genderIdentityOther})`
            : GENDER_IDENTITY_LABELS[patient.genderIdentity]
        : null;
    const maritalStatusLabel = patient.maritalStatus
        ? MARITAL_STATUS_LABELS[patient.maritalStatus]
        : null;

    const hasGuardian = Boolean(
        patient.legalGuardianName ||
        patient.legalGuardianRelationship ||
        patient.legalGuardianPhone ||
        patient.legalGuardianCpf ||
        patient.legalGuardianBirthDate,
    );
    const hasSpouse = Boolean(
        patient.spouseName || patient.spouseCpf || patient.spouseBirthDate || patient.spousePhone,
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Resumo dos dados cadastrais
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Informações pessoais, contato, endereço, convênio e vínculos familiares do
                        paciente.
                    </p>
                </div>

                {canUpdate && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                            navigate(buildRoute('patientEdit', { patientId: patient.id }), {
                                state: {
                                    returnTo: buildRoute('patientRecordRegistration', {
                                        patientId: patient.id,
                                    }),
                                },
                            })
                        }
                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Editar cadastro
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Identificação e dados pessoais */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <User
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Identificação e dados pessoais
                        </h3>
                    </div>

                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <DetailRow label="Nome completo" value={patient.fullName} />
                        <DetailRow label="Nome social" value={patient.socialName} />
                        <DetailRow label="CPF" value={formatCpfDisplay(patient.cpf)} mono />
                        <DetailRow
                            label="Data de nascimento"
                            value={
                                age !== null
                                    ? `${formatDateBr(patient.birthDate)} (${age} ${age === 1 ? 'ano' : 'anos'})`
                                    : formatDateBr(patient.birthDate)
                            }
                            mono
                        />
                        <DetailRow
                            label="Sexo biológico"
                            value={BIOLOGICAL_SEX_LABELS[patient.biologicalSex]}
                        />
                        <DetailRow label="Identidade de gênero" value={genderIdentityLabel} />
                        <DetailRow label="Estado civil" value={maritalStatusLabel} />
                        <DetailRow
                            label="Incapacidade civil ou cognitiva"
                            value={patient.isIncapable ? 'Sim' : 'Não'}
                        />
                    </dl>
                </section>

                {/* Contato, emergência e endereço */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <Phone
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Contato, emergência e endereço
                        </h3>
                    </div>

                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <DetailRow
                            label="Telefone principal"
                            value={formatPhoneMask(patient.phone)}
                            mono
                        />
                        <DetailRow label="E-mail" value={patient.email} />
                        <DetailRow
                            label="Contato de emergência"
                            value={patient.emergencyContactName}
                        />
                        <DetailRow
                            label="Telefone de emergência"
                            value={
                                patient.emergencyContactPhone
                                    ? formatPhoneMask(patient.emergencyContactPhone)
                                    : null
                            }
                            mono
                        />
                    </dl>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1">
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Endereço residencial</span>
                        </div>
                        <p
                            className={
                                formattedAddress
                                    ? 'text-sm font-medium text-slate-900 dark:text-slate-100'
                                    : 'text-sm text-slate-400 dark:text-slate-500'
                            }
                        >
                            {formattedAddress || 'Não informado'}
                        </p>
                    </div>
                </section>

                {/* Convênio e dados administrativos */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <ShieldCheck
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Atendimento, convênio e dados complementares
                        </h3>
                    </div>

                    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <DetailRow
                            label="Tipo de atendimento"
                            value={
                                patient.coverageType === 'convenio'
                                    ? 'Convênio / Plano de saúde'
                                    : 'Particular'
                            }
                        />
                        {patient.coverageType === 'convenio' && (
                            <>
                                <DetailRow label="Convênio" value={patient.insuranceName} />
                                <DetailRow
                                    label={
                                        patient.insuranceName === 'SUS'
                                            ? 'Cartão SUS (CNS)'
                                            : 'Número da carteirinha'
                                    }
                                    value={patient.insuranceCardNumber}
                                    mono
                                />
                                <DetailRow
                                    label="Plano / categoria"
                                    value={patient.insurancePlan}
                                />
                            </>
                        )}
                        <DetailRow label="Ocupação" value={patient.occupation} />
                        <DetailRow label="Local de trabalho" value={patient.workplace} />
                    </dl>

                    {patient.administrativeNotes && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Observações administrativas</span>
                            </div>
                            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                                {patient.administrativeNotes}
                            </p>
                        </div>
                    )}
                </section>

                {/* Responsável legal e cônjuge */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <Users
                            className="h-4 w-4 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            Responsável legal e cônjuge
                        </h3>
                    </div>

                    <div className="space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Responsável legal
                        </p>
                        {hasGuardian ? (
                            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <DetailRow label="Nome" value={patient.legalGuardianName} />
                                <DetailRow
                                    label="Vínculo / parentesco"
                                    value={patient.legalGuardianRelationship}
                                />
                                <DetailRow
                                    label="Telefone"
                                    value={
                                        patient.legalGuardianPhone
                                            ? formatPhoneMask(patient.legalGuardianPhone)
                                            : null
                                    }
                                    mono
                                />
                                <DetailRow
                                    label="CPF"
                                    value={
                                        patient.legalGuardianCpf
                                            ? formatCpfDisplay(patient.legalGuardianCpf)
                                            : null
                                    }
                                    mono
                                />
                                {patient.legalGuardianBirthDate && (
                                    <DetailRow
                                        label="Data de nascimento"
                                        value={formatDateBr(patient.legalGuardianBirthDate)}
                                        mono
                                    />
                                )}
                            </dl>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Nenhum responsável legal informado.
                            </p>
                        )}
                    </div>

                    <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cônjuge</span>
                        </div>
                        {hasSpouse ? (
                            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <DetailRow label="Nome" value={patient.spouseName} />
                                <DetailRow
                                    label="Telefone"
                                    value={
                                        patient.spousePhone
                                            ? formatPhoneMask(patient.spousePhone)
                                            : null
                                    }
                                    mono
                                />
                                <DetailRow
                                    label="CPF"
                                    value={
                                        patient.spouseCpf
                                            ? formatCpfDisplay(patient.spouseCpf)
                                            : null
                                    }
                                    mono
                                />
                                {patient.spouseBirthDate && (
                                    <DetailRow
                                        label="Data de nascimento"
                                        value={formatDateBr(patient.spouseBirthDate)}
                                        mono
                                    />
                                )}
                            </dl>
                        ) : (
                            <p className="text-sm text-slate-400 dark:text-slate-500">
                                Nenhum cônjuge informado.
                            </p>
                        )}
                    </div>
                </section>
            </div>

            <PatientCommunicationConsentCard patient={patient} canUpdate={canUpdate} />

            <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 font-mono tabular-nums">
                <span>Cadastrado em {formatDateTime(patient.createdAt)}</span>
                <span>Última atualização em {formatDateTime(patient.updatedAt)}</span>
            </footer>
        </div>
    );
}
