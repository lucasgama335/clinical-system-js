import { Input } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { formatCpfMask, formatPhoneMask } from '@/shared/utils/masks';
import { CalendarPlus, ClipboardList, ShieldAlert, UserCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '../../schemas/patientSchemas';
import {
    COMMON_RELATIONSHIPS,
    getGuardianRequirementReason,
    isPatientMinor,
} from '../../utils/clinical';
import {
    createCapitalizedFieldProps,
    createMaskedFieldProps,
    type PostSaveDestination,
} from './patientFormHelpers';

interface FamilyStepProps {
    form: UseFormReturn<PatientFormValues>;
    isEditing: boolean;
    showOptionalGuardian: boolean;
    onToggleOptionalGuardian: (checked: boolean) => void;
    showOptionalSpouse: boolean;
    onToggleOptionalSpouse: (checked: boolean) => void;
    postSaveDestination: PostSaveDestination;
    onPostSaveDestinationChange: (destination: PostSaveDestination) => void;
}

const POST_SAVE_OPTIONS: readonly {
    id: PostSaveDestination;
    label: string;
    icon: typeof UserCheck;
}[] = [
    { id: 'list', label: 'Voltar para Pacientes', icon: UserCheck },
    { id: 'record', label: 'Abrir prontuário', icon: ClipboardList },
    { id: 'schedule', label: 'Agendar consulta', icon: CalendarPlus },
];

export function FamilyStep({
    form,
    isEditing,
    showOptionalGuardian,
    onToggleOptionalGuardian,
    showOptionalSpouse,
    onToggleOptionalSpouse,
    postSaveDestination,
    onPostSaveDestinationChange,
}: FamilyStepProps) {
    const [
        birthDate = '',
        maritalStatus = '',
        isIncapable = false,
        spouseCpf = '',
        spousePhone = '',
        legalGuardianRelationship = '',
        legalGuardianCpf = '',
        legalGuardianPhone = '',
    ] = useWatch({
        control: form.control,
        name: [
            'birthDate',
            'maritalStatus',
            'isIncapable',
            'spouseCpf',
            'spousePhone',
            'legalGuardianRelationship',
            'legalGuardianCpf',
            'legalGuardianPhone',
        ],
    });

    const isMinor = isPatientMinor(birthDate);
    const requiresLegalGuardian = isMinor || Boolean(isIncapable);
    const guardianSectionOpen = requiresLegalGuardian || showOptionalGuardian;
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
            form.clearErrors(['spouseName', 'spouseCpf', 'spousePhone']);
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
                                Ative caso o paciente possua procurador, tutor ou acompanhante
                                responsável.
                            </p>
                        </div>
                        <Switch
                            checked={showOptionalGuardian}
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
                            {isMarriedOrUnion
                                ? 'Sugerido pelo estado civil informado. Você pode desativar se não quiser preencher agora.'
                                : 'Ative quando houver cônjuge ou companheiro(a) para vincular ao cadastro.'}
                        </p>
                    </div>
                    <Switch
                        checked={showOptionalSpouse}
                        onChange={handleToggleSpouseSwitch}
                        ariaLabel="Informar dados do cônjuge"
                    />
                </div>

                {showOptionalSpouse && (
                    <div className="space-y-4 pt-1">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Nome completo do cônjuge"
                                placeholder="Ex.: Rafael Augusto Mendes"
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

            {!isEditing && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        Para onde ir depois de salvar?
                    </span>
                    <div
                        role="group"
                        aria-label="Destino após cadastrar paciente"
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                    >
                        {POST_SAVE_OPTIONS.map((opt) => {
                            const Icon = opt.icon;
                            const selected = postSaveDestination === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => onPostSaveDestinationChange(opt.id)}
                                    className={cn(
                                        'flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selected
                                            ? 'border-brand-700 bg-brand-50 text-brand-700 font-semibold ring-1 ring-brand-700/20 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200 dark:ring-brand-400/25'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>{opt.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </motion.div>
    );
}
