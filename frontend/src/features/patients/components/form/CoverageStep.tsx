import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { ShieldCheck, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '../../schemas/patientSchemas';
import { COMMON_HEALTH_PLANS, OTHER_HEALTH_PLAN_VALUE } from '../../utils/clinical';
import { createCapitalizedFieldProps } from './patientFormHelpers';

interface CoverageStepProps {
    form: UseFormReturn<PatientFormValues>;
    selectedHealthPlanOption: string;
    onSelectHealthPlanOption: (value: string) => void;
}

export function CoverageStep({
    form,
    selectedHealthPlanOption,
    onSelectHealthPlanOption,
}: CoverageStepProps) {
    const [coverageType = 'particular', insuranceName = '', isActive = true] = useWatch({
        control: form.control,
        name: ['coverageType', 'insuranceName', 'isActive'],
    });

    const { errors } = form.formState;

    const handleSelectParticular = () => {
        form.setValue('coverageType', 'particular', { shouldDirty: true });
        onSelectHealthPlanOption('');
        form.setValue('insuranceName', '', { shouldDirty: true });
        form.setValue('insuranceCardNumber', '', { shouldDirty: true });
        form.setValue('insurancePlan', '', { shouldDirty: true });
        form.clearErrors(['insuranceName', 'insuranceCardNumber']);
    };

    const handleHealthPlanOptionChange = (value: string) => {
        onSelectHealthPlanOption(value);
        if (value === OTHER_HEALTH_PLAN_VALUE) {
            const isPreset = COMMON_HEALTH_PLANS.some(
                (item) => item.value === insuranceName.trim(),
            );
            if (isPreset) {
                form.setValue('insuranceName', '', { shouldDirty: true });
            }
            form.clearErrors('insuranceName');
            return;
        }
        form.setValue('insuranceName', value, { shouldDirty: true, shouldValidate: true });
    };

    return (
        <motion.div
            key="step-2"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
        >
            <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Convênio e dados administrativos
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Escolha entre atendimento particular ou por convênio e adicione observações de
                    recepção.
                </p>
            </div>

            <div className="space-y-2.5">
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    Tipo de atendimento
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                        type="button"
                        aria-pressed={coverageType === 'particular'}
                        onClick={handleSelectParticular}
                        className={cn(
                            'flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors cursor-pointer',
                            coverageType === 'particular'
                                ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                        )}
                    >
                        <span
                            className={cn(
                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                                coverageType === 'particular'
                                    ? 'bg-brand-700 text-brand-fg'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                            )}
                        >
                            <Wallet className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                            <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                                Particular
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                                Pagamento direto na clínica, sem convênio vinculado.
                            </span>
                        </span>
                    </button>

                    <button
                        type="button"
                        aria-pressed={coverageType === 'convenio'}
                        onClick={() =>
                            form.setValue('coverageType', 'convenio', { shouldDirty: true })
                        }
                        className={cn(
                            'flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors cursor-pointer',
                            coverageType === 'convenio'
                                ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                        )}
                    >
                        <span
                            className={cn(
                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                                coverageType === 'convenio'
                                    ? 'bg-brand-700 text-brand-fg'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                            )}
                        >
                            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                            <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                                Convênio / Plano de saúde
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                                SUS, principais operadoras ou convênio alternativo.
                            </span>
                        </span>
                    </button>
                </div>
            </div>

            {coverageType === 'convenio' && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/20">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Select
                            label="Convênio / plano de saúde"
                            requiredMark
                            value={selectedHealthPlanOption}
                            helperText="Selecione na lista ou escolha a última opção para informar outro."
                            error={
                                selectedHealthPlanOption !== OTHER_HEALTH_PLAN_VALUE
                                    ? errors.insuranceName?.message
                                    : undefined
                            }
                            onChange={(e) => handleHealthPlanOptionChange(e.target.value)}
                        >
                            <option value="">Selecione um convênio...</option>
                            {COMMON_HEALTH_PLANS.map((plan) => (
                                <option key={plan.value} value={plan.value}>
                                    {plan.label}
                                </option>
                            ))}
                            <option value={OTHER_HEALTH_PLAN_VALUE}>
                                Outro convênio (informar manualmente)
                            </option>
                        </Select>

                        <Input
                            label={
                                selectedHealthPlanOption === 'SUS'
                                    ? 'Número do Cartão SUS (CNS)'
                                    : 'Número da carteirinha'
                            }
                            requiredMark
                            placeholder={
                                selectedHealthPlanOption === 'SUS'
                                    ? 'Ex.: 700 0000 0000 0000'
                                    : 'Informe o número da carteirinha'
                            }
                            error={errors.insuranceCardNumber?.message}
                            {...form.register('insuranceCardNumber')}
                        />
                    </div>

                    {selectedHealthPlanOption === OTHER_HEALTH_PLAN_VALUE && (
                        <Input
                            label="Nome do convênio alternativo"
                            requiredMark
                            placeholder="Digite o nome da operadora ou convênio"
                            helperText="Informe como aparece na carteirinha do paciente."
                            error={errors.insuranceName?.message}
                            {...form.register('insuranceName')}
                        />
                    )}

                    <Input
                        label="Plano / categoria do convênio (opcional)"
                        placeholder="Ex.: Enfermaria, Apartamento, Executivo, Nacional..."
                        error={errors.insurancePlan?.message}
                        {...createCapitalizedFieldProps(form, 'insurancePlan')}
                    />
                </div>
            )}

            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Ocupação (opcional)"
                        placeholder="Ex.: Professora, engenheiro, estudante..."
                        error={errors.occupation?.message}
                        {...createCapitalizedFieldProps(form, 'occupation')}
                    />
                    <Input
                        label="Local de trabalho (opcional)"
                        placeholder="Ex.: Empresa, escola ou instituição"
                        error={errors.workplace?.message}
                        {...createCapitalizedFieldProps(form, 'workplace')}
                    />
                </div>

                <Textarea
                    label="Observação administrativa (opcional)"
                    rows={3}
                    placeholder="Ex.: Prefere contato por WhatsApp pela manhã, precisa de sala acessível no térreo..."
                    helperText="Apenas informações operacionais de recepção. Dados clínicos devem ser registrados no prontuário."
                    error={errors.administrativeNotes?.message}
                    {...form.register('administrativeNotes')}
                />

                <div className="space-y-2 pt-1">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        Situação do cadastro
                    </span>
                    <div className="grid grid-cols-2 gap-2.5 sm:max-w-xs">
                        {(
                            [
                                { value: true, label: 'Ativo' },
                                { value: false, label: 'Inativo' },
                            ] as const
                        ).map((opt) => {
                            const selected = isActive === opt.value;
                            return (
                                <button
                                    key={opt.label}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() =>
                                        form.setValue('isActive', opt.value, { shouldDirty: true })
                                    }
                                    className={cn(
                                        'flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer',
                                        selected
                                            ? 'border-brand-700 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
