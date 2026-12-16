import { Input, Select } from '@/shared/components/ui/FormFields';
import { Stethoscope } from 'lucide-react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import type { ApiClinicalEvolutionDepartmentOption } from '@/features/patients/types';
import { CONSULTATION_TYPE_OPTIONS } from '@/features/patients/utils/clinicalEvolutions';

interface EvolutionMetadataSectionProps {
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    departmentOptions: readonly ApiClinicalEvolutionDepartmentOption[];
}

export function EvolutionMetadataSection({
    register,
    errors,
    departmentOptions,
}: EvolutionMetadataSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <Stethoscope
                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                    aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Contexto do atendimento
                </h3>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Select
                    label="Tipo de atendimento"
                    requiredMark
                    error={errors.consultationType?.message}
                    {...register('consultationType')}
                >
                    {CONSULTATION_TYPE_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </Select>
                <Select
                    label="Departamento / especialidade"
                    helperText={
                        departmentOptions.length === 0
                            ? 'Você não está vinculado a nenhum departamento.'
                            : 'Define visibilidade para colegas do mesmo departamento.'
                    }
                    error={errors.departmentId?.message}
                    {...register('departmentId')}
                >
                    <option value="">Sem departamento vinculado</option>
                    {departmentOptions.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                            {dept.name}
                        </option>
                    ))}
                </Select>
                <Input
                    label="Data e hora do atendimento"
                    type="datetime-local"
                    requiredMark
                    error={errors.occurredAt?.message}
                    {...register('occurredAt')}
                />
            </div>
            <Input
                label="Queixa principal / motivo da consulta (opcional)"
                placeholder="Ex.: Cefaleia pulsátil há 3 dias, retorno para avaliação de exames..."
                maxLength={200}
                error={errors.chiefComplaint?.message}
                {...register('chiefComplaint')}
            />
        </section>
    );
}
