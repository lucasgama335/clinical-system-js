import { Input, Select } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfMask } from '@/shared/utils/masks';
import { AlertCircle, Info, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { useId } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import type { GenderIdentity, MaritalStatus } from '@/features/patients/types';
import {
    BIOLOGICAL_SEX_LABELS,
    BIOLOGICAL_SEX_OPTIONS,
    calculateAge,
    GENDER_IDENTITY_OPTIONS,
    getGuardianRequirementReason,
    isPatientMinor,
    MARITAL_STATUS_OPTIONS,
} from '@/features/patients/utils/clinical';
import { createCapitalizedFieldProps, createMaskedFieldProps } from './patientFormHelpers';

interface IdentificationStepProps {
    form: UseFormReturn<PatientFormValues>;
    onSuggestSpouseOpen: (open: boolean | null) => void;
}

export function IdentificationStep({ form, onSuggestSpouseOpen }: IdentificationStepProps) {
    const biologicalSexErrorId = useId();
    const [
        cpf = '',
        birthDate = '',
        biologicalSex = '',
        genderIdentity = '',
        maritalStatus = '',
        isIncapable = false,
        legalGuardianName = '',
        legalGuardianRelationship = '',
        legalGuardianCpf = '',
        legalGuardianBirthDate = '',
        legalGuardianPhone = '',
    ] = useWatch({
        control: form.control,
        name: [
            'cpf',
            'birthDate',
            'biologicalSex',
            'genderIdentity',
            'maritalStatus',
            'isIncapable',
            'legalGuardianName',
            'legalGuardianRelationship',
            'legalGuardianCpf',
            'legalGuardianBirthDate',
            'legalGuardianPhone',
        ],
    });

    const computedAge = calculateAge(birthDate);
    const isMinor = isPatientMinor(birthDate);
    const requiresLegalGuardian = isMinor || Boolean(isIncapable);
    const guardianReasonText = getGuardianRequirementReason(isMinor, Boolean(isIncapable));
    const hasResidualGuardianData =
        !requiresLegalGuardian &&
        Boolean(
            legalGuardianName.trim() ||
            legalGuardianRelationship.trim() ||
            legalGuardianCpf.trim() ||
            legalGuardianBirthDate.trim() ||
            legalGuardianPhone.trim(),
        );

    const { errors } = form.formState;

    return (
        <motion.div
            key="step-0"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5"
        >
            <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Identificação e dados pessoais
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Preencha os dados principais de identificação do paciente. Os campos com{' '}
                    <span className="text-red-600 dark:text-red-400 font-semibold">*</span> são
                    obrigatórios.
                </p>
            </div>

            <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Nome completo"
                        placeholder="Ex.: Maria Clara Souza"
                        autoComplete="name"
                        maxLength={180}
                        requiredMark
                        error={errors.fullName?.message}
                        {...createCapitalizedFieldProps(form, 'fullName')}
                    />
                    <Input
                        label="Nome social (opcional)"
                        placeholder="Como prefere ser chamado(a)"
                        maxLength={180}
                        helperText="Usado na chamada e no cabeçalho do prontuário."
                        error={errors.socialName?.message}
                        {...createCapitalizedFieldProps(form, 'socialName')}
                    />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Input
                        label="CPF"
                        placeholder="000.000.000-00"
                        inputMode="numeric"
                        maxLength={14}
                        requiredMark
                        helperText="Digite apenas os 11 números."
                        error={errors.cpf?.message}
                        value={cpf}
                        {...createMaskedFieldProps(form, 'cpf', formatCpfMask)}
                    />

                    <Input
                        label="RG (opcional)"
                        placeholder="Ex.: 12.345.678-9"
                        maxLength={20}
                        helperText="Usado no contrato de prestação de serviços."
                        error={errors.rg?.message}
                        {...form.register('rg')}
                    />

                    <Input
                        label="Data de nascimento"
                        type="date"
                        requiredMark
                        labelAction={
                            computedAge !== null ? (
                                <span
                                    className={cn(
                                        'font-mono text-xs font-semibold tabular-nums',
                                        isMinor
                                            ? 'text-amber-700 dark:text-amber-400'
                                            : 'text-brand-700 dark:text-brand-400',
                                    )}
                                >
                                    {computedAge} {computedAge === 1 ? 'ano' : 'anos'}
                                    {isMinor ? ' · Menor' : ''}
                                </span>
                            ) : null
                        }
                        helperText={
                            birthDate
                                ? `Nascido em ${formatDateBr(birthDate)}`
                                : 'Usada para calcular a idade e verificar maioridade.'
                        }
                        error={errors.birthDate?.message}
                        {...form.register('birthDate')}
                    />
                </div>

                <div className="space-y-1.5">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        Sexo biológico
                        <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                            *
                        </span>
                    </span>
                    <div
                        role="group"
                        aria-label="Sexo biológico"
                        aria-invalid={Boolean(errors.biologicalSex) || undefined}
                        aria-describedby={errors.biologicalSex ? biologicalSexErrorId : undefined}
                        className="grid grid-cols-3 gap-2.5"
                    >
                        {BIOLOGICAL_SEX_OPTIONS.map((sex) => {
                            const selected = biologicalSex === sex;
                            return (
                                <button
                                    key={sex}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() =>
                                        form.setValue('biologicalSex', sex, {
                                            shouldDirty: true,
                                            shouldTouch: true,
                                            shouldValidate: true,
                                        })
                                    }
                                    className={cn(
                                        'flex min-h-11 items-center justify-center rounded-xl border px-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selected
                                            ? 'border-brand-700 bg-brand-50 text-brand-700 font-semibold ring-1 ring-brand-700/20 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200 dark:ring-brand-400/25'
                                            : errors.biologicalSex
                                              ? 'border-red-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-red-800 dark:bg-slate-900 dark:text-slate-300'
                                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    {BIOLOGICAL_SEX_LABELS[sex]}
                                </button>
                            );
                        })}
                    </div>
                    {errors.biologicalSex?.message && (
                        <p
                            id={biologicalSexErrorId}
                            role="alert"
                            className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                        >
                            <AlertCircle
                                className="h-3.5 w-3.5 mt-0.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{errors.biologicalSex.message}</span>
                        </p>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 sm:grid-cols-2">
                    <Select
                        label="Identidade de gênero (opcional)"
                        error={errors.genderIdentity?.message}
                        value={genderIdentity}
                        onChange={(e) => {
                            const nextGender = e.target.value as GenderIdentity;
                            form.setValue('genderIdentity', nextGender, {
                                shouldDirty: true,
                                shouldTouch: true,
                            });
                            if (nextGender !== 'other') {
                                form.setValue('genderIdentityOther', '', { shouldDirty: true });
                                form.clearErrors('genderIdentityOther');
                            }
                        }}
                    >
                        <option value="">Não informado</option>
                        {GENDER_IDENTITY_OPTIONS.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>

                    <Select
                        label="Estado civil (opcional)"
                        error={errors.maritalStatus?.message}
                        value={maritalStatus}
                        onChange={(e) => {
                            const nextStatus = e.target.value as MaritalStatus;
                            form.setValue('maritalStatus', nextStatus, {
                                shouldDirty: true,
                                shouldTouch: true,
                            });
                            if (nextStatus === 'married' || nextStatus === 'common_law_marriage') {
                                onSuggestSpouseOpen(true);
                            } else {
                                onSuggestSpouseOpen(null);
                            }
                        }}
                    >
                        <option value="">Não informado</option>
                        {MARITAL_STATUS_OPTIONS.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>

                {genderIdentity === 'other' && (
                    <Input
                        label="Especificar identidade de gênero (opcional)"
                        placeholder="Informe como prefere se identificar"
                        maxLength={100}
                        error={errors.genderIdentityOther?.message}
                        {...createCapitalizedFieldProps(form, 'genderIdentityOther')}
                    />
                )}

                <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
                    <div className="space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                            Paciente com incapacidade civil ou cognitiva
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            Ative se o paciente precisar de um responsável legal para acompanhamento
                            e autorizações.
                        </p>
                    </div>
                    <Switch
                        checked={Boolean(isIncapable)}
                        onChange={(checked) =>
                            form.setValue('isIncapable', checked, { shouldDirty: true })
                        }
                        ariaLabel="Paciente com incapacidade civil ou cognitiva"
                    />
                </div>

                {requiresLegalGuardian && (
                    <div
                        role="status"
                        className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                    >
                        <ShieldAlert
                            className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <p>
                            <strong className="font-semibold">
                                Responsável legal obrigatório:
                            </strong>{' '}
                            por se tratar de {guardianReasonText}, será necessário informar os dados
                            do responsável na etapa <strong>Responsável</strong>.
                        </p>
                    </div>
                )}

                {hasResidualGuardianData && (
                    <div
                        role="status"
                        className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300"
                    >
                        <Info
                            className="h-4 w-4 shrink-0 mt-0.5 text-brand-700 dark:text-brand-400"
                            aria-hidden="true"
                        />
                        <p>
                            Existem dados de responsável legal preenchidos na etapa{' '}
                            <strong>Responsável</strong>. Eles continuarão visíveis como opcionais —
                            revise ou desative o interruptor nessa etapa se desejar removê-los antes
                            de salvar.
                        </p>
                    </div>
                )}
            </div>
        </motion.div>
    );
}
