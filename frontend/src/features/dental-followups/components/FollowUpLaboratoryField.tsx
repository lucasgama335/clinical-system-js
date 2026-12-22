import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { formatPhoneMask } from '@/shared/utils/masks';
import { ExternalLink, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useCreateDentalLaboratory } from '../api/dentalFollowupsApi';
import { getLaboratoryWhatsAppUrl } from '../constants';
import type { DentalLaboratory } from '../types';

interface FollowUpLaboratoryFieldProps {
    laboratories: readonly DentalLaboratory[];
    value: string | null;
    disabled?: boolean;
    onChange: (laboratoryId: string | null) => void;
}

export function FollowUpLaboratoryField({
    laboratories,
    value,
    disabled = false,
    onChange,
}: FollowUpLaboratoryFieldProps) {
    const addToast = useAppStore((s) => s.addToast);
    const createLaboratoryMutation = useCreateDentalLaboratory();
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [createdLocally, setCreatedLocally] = useState<DentalLaboratory[]>([]);

    const options: DentalLaboratory[] = [
        ...laboratories,
        ...createdLocally.filter(
            (local) => !laboratories.some((laboratory) => laboratory.id === local.id),
        ),
    ];
    const selected = options.find((laboratory) => laboratory.id === value) ?? null;
    const whatsappUrl = selected ? getLaboratoryWhatsAppUrl(selected.whatsappPhone) : null;

    const handleCreate = async () => {
        const trimmed = name.trim();
        const digits = phone.replace(/\D/g, '');
        if (trimmed.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres para o laboratório.',
            });
            return;
        }
        if (digits.length < 10 || digits.length > 11) {
            addToast({
                variant: 'error',
                title: 'WhatsApp inválido',
                description: 'Informe um número brasileiro com DDD (10 ou 11 dígitos).',
            });
            return;
        }
        try {
            const created = await createLaboratoryMutation.mutateAsync({
                name: trimmed,
                whatsappPhone: phone,
            });
            setCreatedLocally((current) => [...current, created]);
            onChange(created.id);
            setName('');
            setPhone('');
            setCreating(false);
            addToast({
                variant: 'success',
                title: 'Laboratório cadastrado',
                description: `"${created.name}" já foi selecionado neste serviço.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível cadastrar o laboratório',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                    <Select
                        label="Laboratório responsável"
                        value={value ?? ''}
                        disabled={disabled}
                        onChange={(event) => onChange(event.target.value || null)}
                    >
                        <option value="">Sem laboratório</option>
                        {options.map((laboratory) => (
                            <option key={laboratory.id} value={laboratory.id}>
                                {laboratory.name}
                            </option>
                        ))}
                    </Select>
                </div>
                {!disabled && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setCreating((current) => !current)}
                        leftIcon={
                            creating ? (
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )
                        }
                    >
                        {creating ? 'Cancelar' : 'Cadastrar laboratório'}
                    </Button>
                )}
            </div>

            {selected && whatsappUrl && (
                <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Abrir WhatsApp do laboratório ({formatPhoneMask(selected.whatsappPhone)})
                </a>
            )}

            {creating && (
                <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-end dark:border-slate-800 dark:bg-slate-950/30">
                    <div className="min-w-0 flex-1">
                        <Input
                            label="Nome do laboratório"
                            value={name}
                            maxLength={120}
                            placeholder="Ex.: Lab Prótese Sorriso"
                            onChange={(event) => setName(event.target.value)}
                        />
                    </div>
                    <div className="min-w-0 flex-1">
                        <Input
                            label="WhatsApp do laboratório"
                            value={phone}
                            maxLength={30}
                            placeholder="(11) 99999-9999"
                            onChange={(event) => setPhone(formatPhoneMask(event.target.value))}
                        />
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        loading={createLaboratoryMutation.isPending}
                        onClick={() => void handleCreate()}
                    >
                        Salvar
                    </Button>
                </div>
            )}
        </div>
    );
}
