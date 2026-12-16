import { Input } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { formatCpfMask, formatPhoneMask } from '@/shared/utils/masks';
import { ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import {
    COMMON_RELATIONSHIPS,
    getGuardianRequirementReason,
    isPatientMinor,
} from '@/features/patients/utils/clinical';
import { createCapitalizedFieldProps, createMaskedFieldProps } from './patientFormHelpers';

interface FamilyStepProps {
    form: UseFormReturn<PatientFormValues>;
    showOptionalGuardian: boolean;
    onToggleOptionalGuardian: (checked: boolean) => void;
    showOptionalSpouse: boolean;
    onToggleOptionalSpouse: (checked: boolean) => void;
}

export function FamilyStep({
    form,
    showOptionalGuardian,
    onToggleOptionalGuardian,
    showOptionalSpouse,
    onToggleOptionalSpouse,
}: FamilyStepProps) {
    const [
        birthDate = '',
        maritalStatus = '',
        isIncapable = false,
        spouseName = '',
        spouseCpf = '',
        spouseBirthDate = '',
        spousePhone = '',
        legalGuardianName = '',
        legalGuardianRelationship = '',
        legalGuardianCpf = '',
        legalGuardianBirthDate = '',
        legalGuardianPhone = '',
    ] = useWatch({
        control: form.control,
        name: [
            'birthDate',
            'maritalStatus',
            'isIncapable',
            'spouseName',
            'spouseCpf',
            'spouseBirthDate',
            'spousePhone',
            'legalGuardianName',
            'legalGuardianRelationship',
            'legalGuardianCpf',
            'legalGuardianBirthDate',
            'legalGuardianPhone',
        ],
    });

    const hasGuardianValues = Boolean(
        legalGuardianName.trim() ||
        legalGuardianRelationship.trim() ||
        legalGuardianCpf.trim() ||
        legalGuardianBirthDate.trim() ||
        legalGuardianPhone.trim(),
    );
    const hasSpouseValues = Boolean(
        spouseName.trim() || spouseCpf.trim() || spouseBirthDate.trim() || spousePhone.trim(),
    );

    const isMinor = isPatientMinor(birthDate);
    const requiresLegalGuardian = isMinor || Boolean(isIncapable);
    // Só abre automaticamente pelos valores na montagem inicial (estado controlado em PatientFormContent),
    // evitando desmontar a seção caso o usuário limpe o último campo preenchido enquanto digita.
    const optionalGuardianChecked = showOptionalGuardian;
    const guardianSectionOpen = requiresLegalGuardian || optionalGuardianChecked;
    const optionalSpouseChecked = showOptionalSpouse || hasSpouseValues;
    const isMarriedOrUnion = maritalStatus === 'married' || maritalStatus === 'common_law_marriage';
    const guardianReasonText = getGuardianRequirementReason(isMinor, Boolean(isIncapable));

    const { errors, touchedFields, isSubmitted } = form.formState;
    const {
        ref: relRef,
        name: relName,
        onBlur: handleRelBlur,
    } = form.register('legalGuardianRelationship');

    const handleToggleGuardianSwitch = (checked: boolean) => {
        onToggleOptionalGuardian(checked);
        if (!checked) {
            form.setValue('legalGuardianName', '', { shouldDirty: true });
            form.setValue('legalGuardianRelationship', '', { shouldDirty: true });
            form.setValue('legalGuardianCpf', '', { shouldDirty: true });
            form.setValue('legalGuardianBirthDate', '', { shouldDirty: true });
            form.setValue('legalGuardianPhone', '', { shouldDirty: true });
            form.clearErrors([
                'legalGuardianName',
                'legalGuardianRelationship',
                'legalGuardianCpf',
                'legalGuardianBirthDate',
                'legalGuardianPhone',
            ]);
        }
    };

    const handleToggleSpouseSwitch = (checked: boolean) => {
        onToggleOptionalSpouse(checked);
        if (!checked) {
            form.setValue('spouseName', '', { shouldDirty: true });
            form.setValue('spouseCpf', '', { shouldDirty: true });
            form.setValue('spouseBirthDate', '', { shouldDirty: true });
            form.setValue('spousePhone', '', { shouldDirty: true });
            form.clearErrors(['spouseName', 'spouseCpf', 'spouseBirthDate', 'spousePhone']);
        }
    };

    return (
        <motion.div
            key="step-3"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
        >
            <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Responsável legal e cônjuge
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    {requiresLegalGuardian
                        ? 'Preencha os dados obrigatórios do responsável legal e, se desejar, informe também o cônjuge.'
                        : 'Estes campos são opcionais para pacientes maiores de 18 anos sem incapacidade civil/cognitiva.'}
                </p>
            </div>

            {/* Responsável Legal */}
            <div
                className={cn(
                    'rounded-xl border p-4 sm:p-5 space-y-4',
                    requiresLegalGuardian
                        ? 'border-amber-300/90 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20'
                        : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/20',
                )}
            >
                {requiresLegalGuardian ? (
                    <div className="flex items-start gap-2.5">
                        <ShieldAlert
                            className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Responsável legal (obrigatório)
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                Exigido automaticamente por se tratar de {guardianReasonText}.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-start justify-between gap-4">
                        <div className="space-y-0.5">
                            <p className="text-sm font-medium text-slate-900 dark:text-white">
                                Informar responsável legal (opcional)
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                {hasGuardianValues
                                    ? 'Dados preenchidos anteriormente. Desative o interruptor para limpá-los antes de salvar.'
                                    : 'Ative caso o paciente possua procurador, tutor ou acompanhante responsável.'}
                            </p>
                        </div>
                        <Switch
                            checked={optionalGuardianChecked}
                            onChange={handleToggleGuardianSwitch}
                            ariaLabel="Informar responsável legal"
                        />
                    </div>
                )}

                {guardianSectionOpen && (
                    <div className="space-y-4 pt-1">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Nome completo do responsável"
                                placeholder="Ex.: Fernanda Lima Souza"
                                maxLength={180}
                                requiredMark={requiresLegalGuardian}
                                error={errors.legalGuardianName?.message}
                                {...createCapitalizedFieldProps(form, 'legalGuardianName')}
                            />

                            <Input
                                label="Telefone do responsável"
                                type="tel"
                                inputMode="tel"
                                maxLength={15}
                                placeholder="(79) 99568-8563"
                                requiredMark={requiresLegalGuardian}
                                error={errors.legalGuardianPhone?.message}
                                value={legalGuardianPhone}
                                {...createMaskedFieldProps(
                                    form,
                                    'legalGuardianPhone',
                                    formatPhoneMask,
                                )}
                            />
                        </div>

                        <div className="space-y-2">
                            <Input
                                ref={relRef}
                                name={relName}
                                label="Vínculo / parentesco"
                                placeholder="Ex.: Mãe, Pai, Tutor, Curador..."
                                maxLength={80}
                                requiredMark={requiresLegalGuardian}
                                error={errors.legalGuardianRelationship?.message}
                                value={legalGuardianRelationship}
                                onChange={(e) =>
                                    form.setValue('legalGuardianRelationship', e.target.value, {
                                        shouldDirty: true,
                                        shouldTouch: true,
                                        shouldValidate: Boolean(
                                            touchedFields.legalGuardianRelationship ||
                                            errors.legalGuardianRelationship ||
                                            isSubmitted,
                                        ),
                                    })
                                }
                                onBlur={(e) => {
                                    const formatted = legalGuardianRelationship.trim()
                                        ? capitalizeWords(legalGuardianRelationship)
                                        : '';
                                    if (formatted !== legalGuardianRelationship) {
                                        form.setValue('legalGuardianRelationship', formatted, {
                                            shouldDirty: true,
                                        });
                                    }
                                    void handleRelBlur(e);
                                    void form.trigger('legalGuardianRelationship');
                                }}
                            />
                            <div className="flex flex-wrap gap-1.5">
                                {COMMON_RELATIONSHIPS.map((rel) => {
                                    const selected =
                                        legalGuardianRelationship.trim().toLowerCase() ===
                                        rel.toLowerCase();
                                    return (
                                        <button
                                            key={rel}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() =>
                                                form.setValue('legalGuardianRelationship', rel, {
                                                    shouldDirty: true,
                                                    shouldTouch: true,
                                                    shouldValidate: true,
                                                })
                                            }
                                            className={cn(
                                                'min-h-8.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                selected
                                                    ? 'border-brand-700 bg-brand-50 text-brand-700 font-semibold ring-1 ring-brand-700/20 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            {rel}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="CPF do responsável (opcional)"
                                placeholder="000.000.000-00"
                                inputMode="numeric"
                                maxLength={14}
                                error={errors.legalGuardianCpf?.message}
                                value={legalGuardianCpf}
                                {...createMaskedFieldProps(form, 'legalGuardianCpf', formatCpfMask)}
                            />
                            <Input
                                label="Data de nascimento do responsável (opcional)"
                                type="date"
                                error={errors.legalGuardianBirthDate?.message}
                                {...form.register('legalGuardianBirthDate')}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Cônjuge */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-800/20">
                <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                            Informar dados do cônjuge (opcional)
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            {hasSpouseValues
                                ? 'Dados preenchidos anteriormente. Desative o interruptor para limpá-los antes de salvar.'
                                : isMarriedOrUnion
                                  ? 'Sugerido pelo estado civil informado. Você pode desativar se não quiser preencher agora.'
                                  : 'Ative quando houver cônjuge ou companheiro(a) para vincular ao cadastro.'}
                        </p>
                    </div>
                    <Switch
                        checked={optionalSpouseChecked}
                        onChange={handleToggleSpouseSwitch}
                        ariaLabel="Informar dados do cônjuge"
                    />
                </div>

                {optionalSpouseChecked && (
                    <div className="space-y-4 pt-1">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Nome completo do cônjuge"
                                placeholder="Ex.: Rafael Augusto Mendes"
                                maxLength={180}
                                error={errors.spouseName?.message}
                                {...createCapitalizedFieldProps(form, 'spouseName')}
                            />
                            <Input
                                label="CPF do cônjuge (opcional)"
                                placeholder="000.000.000-00"
                                inputMode="numeric"
                                maxLength={14}
                                error={errors.spouseCpf?.message}
                                value={spouseCpf}
                                {...createMaskedFieldProps(form, 'spouseCpf', formatCpfMask)}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Data de nascimento do cônjuge (opcional)"
                                type="date"
                                error={errors.spouseBirthDate?.message}
                                {...form.register('spouseBirthDate')}
                            />
                            <Input
                                label="Telefone do cônjuge (opcional)"
                                type="tel"
                                inputMode="tel"
                                maxLength={15}
                                placeholder="(79) 99568-8563"
                                error={errors.spousePhone?.message}
                                value={spousePhone}
                                {...createMaskedFieldProps(form, 'spousePhone', formatPhoneMask)}
                            />
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
}
