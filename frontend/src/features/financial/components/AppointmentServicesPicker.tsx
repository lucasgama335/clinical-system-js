import { useClinicalServicesList } from '../api/financialApi';
import type { ClinicalServiceCategory, PlannedServiceDraft } from '../types';
import { CLINICAL_SERVICE_CATEGORY_LABELS, formatCentsToBRL } from '../utils/money';
import { Button } from '@/shared/components/ui/Button';
import { Select } from '@/shared/components/ui/FormFields';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

interface AppointmentServicesPickerProps {
    services: readonly PlannedServiceDraft[];
    professionalId?: string;
    departmentId?: string;
    disabled?: boolean;
    lockedMessage?: string;
    onChange: (next: PlannedServiceDraft[]) => void;
}

let pickerCounter = 0;
function nextPickerKey(): string {
    pickerCounter += 1;
    return `plan-svc-${pickerCounter}`;
}

export function AppointmentServicesPicker({
    services,
    professionalId,
    departmentId,
    disabled = false,
    lockedMessage,
    onChange,
}: AppointmentServicesPickerProps) {
    const [selectedServiceId, setSelectedServiceId] = useState('');
    const { data, isLoading } = useClinicalServicesList({
        page: 1,
        limit: 200,
        isActive: true,
        forProfessionalId: professionalId || undefined,
        forDepartmentId: departmentId || undefined,
    });
    const catalogServices = data?.services ?? [];
    const effectiveSelectedServiceId = catalogServices.some((s) => s.id === selectedServiceId)
        ? selectedServiceId
        : '';

    const cashTotal = services.reduce((acc, s) => acc + s.cashPriceCents * s.quantity, 0);
    const installmentTotal = services.reduce(
        (acc, s) => acc + s.installmentPriceCents * s.quantity,
        0,
    );

    const handleAdd = () => {
        if (!effectiveSelectedServiceId || disabled) return;
        const catalog = catalogServices.find((s) => s.id === effectiveSelectedServiceId);
        if (!catalog) return;

        onChange([
            ...services,
            {
                rowKey: nextPickerKey(),
                serviceId: catalog.id,
                serviceName: catalog.name,
                category: catalog.category as ClinicalServiceCategory,
                quantity: 1,
                cashPriceCents: catalog.cashPriceCents,
                installmentPriceCents: catalog.installmentPriceCents,
                materialCostCents: catalog.defaultMaterialCostCents,
            },
        ]);
        setSelectedServiceId('');
    };

    const handleUpdateQty = (rowKey: string, qty: number) => {
        if (disabled) return;
        const safeQty = Math.max(1, Math.min(100, Math.trunc(qty) || 1));
        onChange(
            services.map((s) => {
                if (s.rowKey !== rowKey) return s;
                const unitMaterial =
                    s.quantity > 0 ? Math.round(s.materialCostCents / s.quantity) : 0;
                return {
                    ...s,
                    quantity: safeQty,
                    materialCostCents: unitMaterial * safeQty,
                };
            }),
        );
    };

    const handleRemove = (rowKey: string) => {
        if (disabled) return;
        onChange(services.filter((s) => s.rowKey !== rowKey));
    };

    return (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Serviços do atendimento (opcional)
                </span>
                {services.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        À vista: <strong>{formatCentsToBRL(cashTotal)}</strong> · A prazo:{' '}
                        <strong>{formatCentsToBRL(installmentTotal)}</strong>
                    </span>
                )}
            </div>

            {lockedMessage && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{lockedMessage}</p>
            )}

            {!disabled && (
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-2 items-end">
                    <Select
                        id="apt-planned-service-select"
                        label="Adicionar do catálogo"
                        disabled={isLoading || catalogServices.length === 0}
                        value={effectiveSelectedServiceId}
                        onChange={(e) => setSelectedServiceId(e.target.value)}
                    >
                        <option value="">
                            {isLoading
                                ? 'Carregando serviços...'
                                : catalogServices.length === 0
                                  ? 'Nenhum serviço disponível para este profissional'
                                  : 'Selecionar consulta, exame, procedimento ou sessão...'}
                        </option>
                        {catalogServices.map((svc) => (
                            <option key={svc.id} value={svc.id}>
                                {svc.name} ({CLINICAL_SERVICE_CATEGORY_LABELS[svc.category]}) —{' '}
                                {formatCentsToBRL(svc.cashPriceCents)}
                            </option>
                        ))}
                    </Select>

                    <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        disabled={!effectiveSelectedServiceId}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        onClick={handleAdd}
                    >
                        Adicionar
                    </Button>
                </div>
            )}

            {services.length > 0 && (
                <div className="space-y-2">
                    {services.map((item) => (
                        <div
                            key={item.rowKey}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="min-w-0 flex-1">
                                <span className="font-medium text-slate-900 dark:text-white">
                                    {item.serviceName}
                                </span>
                                <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    ({CLINICAL_SERVICE_CATEGORY_LABELS[item.category]} ·{' '}
                                    {formatCentsToBRL(item.cashPriceCents)} un.)
                                </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    disabled={disabled}
                                    aria-label={`Quantidade de ${item.serviceName}`}
                                    value={item.quantity}
                                    onChange={(e) =>
                                        handleUpdateQty(item.rowKey, Number(e.target.value))
                                    }
                                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                />
                                <span className="font-mono font-semibold text-slate-900 dark:text-white min-w-20 text-right">
                                    {formatCentsToBRL(item.cashPriceCents * item.quantity)}
                                </span>
                                {!disabled && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Remover ${item.serviceName}`}
                                        className="text-red-600 hover:bg-red-50 dark:text-red-400"
                                        onClick={() => handleRemove(item.rowKey)}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
