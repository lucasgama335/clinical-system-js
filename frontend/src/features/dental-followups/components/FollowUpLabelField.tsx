import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useCreateDentalLabel } from '../api/dentalFollowupsApi';
import type { DentalLabel } from '../types';

interface FollowUpLabelFieldProps {
    labels: readonly DentalLabel[];
    value: string | null;
    disabled?: boolean;
    onChange: (labelId: string | null) => void;
}

export function FollowUpLabelField({
    labels,
    value,
    disabled = false,
    onChange,
}: FollowUpLabelFieldProps) {
    const addToast = useAppStore((s) => s.addToast);
    const createLabelMutation = useCreateDentalLabel();
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [color, setColor] = useState('#2563EB');
    const [createdLocally, setCreatedLocally] = useState<DentalLabel[]>([]);

    const options: DentalLabel[] = [
        ...labels,
        ...createdLocally.filter((local) => !labels.some((label) => label.id === local.id)),
    ];

    const handleCreate = async () => {
        const trimmed = name.trim();
        if (trimmed.length < 2) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 2 caracteres para o rótulo.',
            });
            return;
        }
        try {
            const created = await createLabelMutation.mutateAsync({ name: trimmed, color });
            setCreatedLocally((current) => [...current, created]);
            onChange(created.id);
            setName('');
            setCreating(false);
            addToast({
                variant: 'success',
                title: 'Rótulo criado',
                description: `"${created.name}" já foi selecionado neste serviço.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível criar o rótulo',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                    <Select
                        label="Rótulo"
                        value={value ?? ''}
                        disabled={disabled}
                        onChange={(event) => onChange(event.target.value || null)}
                    >
                        <option value="">Sem rótulo</option>
                        {options.map((label) => (
                            <option key={label.id} value={label.id}>
                                {label.name}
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
                        {creating ? 'Cancelar' : 'Novo rótulo'}
                    </Button>
                )}
            </div>

            {creating && (
                <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-end dark:border-slate-800 dark:bg-slate-950/30">
                    <div className="min-w-0 flex-1">
                        <Input
                            label="Nome do novo rótulo"
                            value={name}
                            maxLength={60}
                            placeholder="Ex.: Urgente"
                            onChange={(event) => setName(event.target.value)}
                        />
                    </div>
                    <div>
                        <p className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200">
                            Cor
                        </p>
                        <input
                            type="color"
                            aria-label="Cor do novo rótulo"
                            value={color}
                            onChange={(event) => setColor(event.target.value)}
                            className="h-11 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                        />
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        loading={createLabelMutation.isPending}
                        onClick={() => void handleCreate()}
                    >
                        Salvar rótulo
                    </Button>
                </div>
            )}
        </div>
    );
}
