import { Input, Select } from '@/shared/components/ui/FormFields';
import { formatPhoneMask, formatZipCodeMask } from '@/shared/utils/masks';
import { HeartHandshake, MapPin } from 'lucide-react';
import { motion } from 'motion/react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import { BRAZILIAN_STATES } from '@/features/patients/utils/clinical';
import { createCapitalizedFieldProps, createMaskedFieldProps } from './patientFormHelpers';

interface ContactStepProps {
    form: UseFormReturn<PatientFormValues>;
}

export function ContactStep({ form }: ContactStepProps) {
    const [phone = '', emergencyContactPhone = '', zipCode = ''] = useWatch({
        control: form.control,
        name: ['phone', 'emergencyContactPhone', 'zipCode'],
    });

    const { errors } = form.formState;

    return (
        <motion.div
            key="step-1"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
        >
            <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Contato, emergência e endereço
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                    Apenas o telefone principal é obrigatório. Os demais dados agilizam avisos e
                    documentos.
                </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                    label="Telefone principal"
                    type="tel"
                    inputMode="tel"
                    maxLength={15}
                    placeholder="(79) 99568-8563"
                    requiredMark
                    helperText="Inclua o DDD para ligações ou WhatsApp."
                    error={errors.phone?.message}
                    value={phone}
                    {...createMaskedFieldProps(form, 'phone', formatPhoneMask)}
                />

                <Input
                    label="E-mail (opcional)"
                    type="email"
                    maxLength={254}
                    placeholder="paciente@email.com.br"
                    helperText="Para envio de recibos e confirmações."
                    error={errors.email?.message}
                    {...form.register('email')}
                />
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <HeartHandshake className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    <span>Contato de emergência (opcional)</span>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Nome do contato de emergência"
                        maxLength={180}
                        placeholder="Ex.: Ana Paula Souza (mãe)"
                        error={errors.emergencyContactName?.message}
                        {...createCapitalizedFieldProps(form, 'emergencyContactName')}
                    />
                    <Input
                        label="Telefone do contato de emergência"
                        type="tel"
                        inputMode="tel"
                        maxLength={15}
                        placeholder="(79) 99568-8563"
                        error={errors.emergencyContactPhone?.message}
                        value={emergencyContactPhone}
                        {...createMaskedFieldProps(form, 'emergencyContactPhone', formatPhoneMask)}
                    />
                </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    <span>Endereço residencial (opcional)</span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                        <Input
                            label="CEP"
                            placeholder="00000-000"
                            inputMode="numeric"
                            maxLength={9}
                            error={errors.zipCode?.message}
                            value={zipCode}
                            {...createMaskedFieldProps(form, 'zipCode', formatZipCodeMask)}
                        />
                    </div>
                    <div className="sm:col-span-6">
                        <Input
                            label="Logradouro / endereço"
                            maxLength={200}
                            placeholder="Rua, avenida ou travessa"
                            error={errors.street?.message}
                            {...createCapitalizedFieldProps(form, 'street')}
                        />
                    </div>
                    <div className="sm:col-span-3">
                        <Input
                            label="Número"
                            maxLength={20}
                            placeholder="120, 12A, S/N"
                            error={errors.streetNumber?.message}
                            {...form.register('streetNumber')}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                        <Input
                            label="Bairro"
                            maxLength={120}
                            placeholder="Ex.: Jardins"
                            error={errors.neighborhood?.message}
                            {...createCapitalizedFieldProps(form, 'neighborhood')}
                        />
                    </div>
                    <div className="sm:col-span-5">
                        <Input
                            label="Cidade"
                            maxLength={120}
                            placeholder="Ex.: Aracaju"
                            error={errors.city?.message}
                            {...createCapitalizedFieldProps(form, 'city')}
                        />
                    </div>
                    <div className="sm:col-span-3">
                        <Select
                            label="Estado (UF)"
                            error={errors.state?.message}
                            {...form.register('state')}
                        >
                            <option value="">UF</option>
                            {BRAZILIAN_STATES.map((uf) => (
                                <option key={uf.uf} value={uf.uf}>
                                    {uf.uf} — {uf.name}
                                </option>
                            ))}
                        </Select>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
