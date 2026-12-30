import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { ClipboardList, Percent, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useClinicalServicesList, useUpsertProfessionalCommission } from '../api/financialApi';
import type {
    ApiProfessionalCommission,
    ClinicalServiceCategory,
    CommissionBase,
} from '../types';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    COMMISSION_BASE_LABELS,
    bpsToPercentInput,
    formatBpsToPercent,
    formatPercentageMask,
    parseInputToBps,
} from '../utils/money';

interface ProfessionalCommissionModalProps {
    open: boolean;
    onClose: () => void;
    commissionItem: ApiProfessionalCommission | null;
}
type CommissionModalTab = 'default' | 'exceptions';
interface DraftServiceException {
    serviceId: string;
    serviceName: string;
    percentageRaw: string;
}
function ProfessionalCommissionFormContent({
    onClose,
    commissionItem,
}: {
    onClose: () => void;
    commissionItem: ApiProfessionalCommission;
}) {
    const addToast = useAppStore((s) => s.addToast);
    const upsertMutation = useUpsertProfessionalCommission();
    const [activeTab, setActiveTab] = useState<CommissionModalTab>('default');
    const [defaultPctRaw, setDefaultPctRaw] = useState(
        commissionItem.rule
            ? bpsToPercentInput(commissionItem.rule.defaultPercentageBps)
            : bpsToPercentInput(7000),
    );
    const [commissionBase, setCommissionBase] = useState<CommissionBase>(
        commissionItem.rule?.commissionBase ?? 'net',
    );
    const [exceptions, setExceptions] = useState<DraftServiceException[]>(() =>
        commissionItem.serviceExceptions.map((exc) => ({
            serviceId: exc.serviceId,
            serviceName: exc.serviceName,
            percentageRaw: bpsToPercentInput(exc.percentageBps),
        })),
    );
    const [selectedService, setSelectedService] = useState<{
        id: string;
        name: string;
        category: ClinicalServiceCategory;
    } | null>(null);
    const [serviceSearch, setServiceSearch] = useState('');
    const debouncedServiceSearch = useDebounce(serviceSearch.trim(), 250);
    const { data: servicesData, isFetching: isSearchingServices } = useClinicalServicesList(
        {
            page: 1,
            limit: 50,
            forProfessionalId: commissionItem.professional.id,
            search: debouncedServiceSearch || undefined,
        },
        debouncedServiceSearch.length >= 1,
    );
    const allServices = useMemo(() => servicesData?.services ?? [], [servicesData]);
    const [exceptionPctRaw, setExceptionPctRaw] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const parsedDefaultBps = parseInputToBps(defaultPctRaw);
    const clinicShareBps = parsedDefaultBps !== null ? Math.max(0, 10000 - parsedDefaultBps) : null;
    const availableServices = useMemo(() => {
        const usedIds = new Set(exceptions.map((e) => e.serviceId));
        return allServices.filter((svc) => !usedIds.has(svc.id));
    }, [allServices, exceptions]);

    const selectedServiceOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!selectedService) return null;
        return {
            id: selectedService.id,
            label: selectedService.name,
            sublabel: CLINICAL_SERVICE_CATEGORY_LABELS[selectedService.category],
        };
    }, [selectedService]);

    const filteredServiceOptions: AsyncSearchComboboxOption[] = useMemo(
        () =>
            availableServices.map((svc) => ({
                id: svc.id,
                label: svc.name,
                sublabel: CLINICAL_SERVICE_CATEGORY_LABELS[svc.category],
            })),
        [availableServices],
    );

    const handleAddException = () => {
        setFormError(null);
        if (!selectedService) {
            setFormError('Selecione um serviço para adicionar a exceção.');
            return;
        }
        const bps = parseInputToBps(exceptionPctRaw);
        if (bps === null) {
            setFormError('Informe um percentual válido (0,00% a 100,00%) para a exceção.');
            return;
        }
        if (exceptions.some((e) => e.serviceId === selectedService.id)) {
            setFormError('Este serviço já possui uma exceção configurada.');
            return;
        }
        setExceptions((prev) => [
            ...prev,
            {
                serviceId: selectedService.id,
                serviceName: selectedService.name,
                percentageRaw: bpsToPercentInput(bps),
            },
        ]);
        setSelectedService(null);
        setServiceSearch('');
        setExceptionPctRaw('');
    };
    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setFormError(null);
        if (parsedDefaultBps === null) {
            setActiveTab('default');
            setFormError('Informe um percentual padrão válido entre 0,00% e 100,00%.');
            return;
        }
        const parsedExceptions: { serviceId: string; percentageBps: number }[] = [];
        for (const exc of exceptions) {
            const bps = parseInputToBps(exc.percentageRaw);
            if (bps === null) {
                setActiveTab('exceptions');
                setFormError(`Percentual inválido para o serviço "${exc.serviceName}".`);
                return;
            }
            parsedExceptions.push({
                serviceId: exc.serviceId,
                percentageBps: bps,
            });
        }
        try {
            await upsertMutation.mutateAsync({
                professionalId: commissionItem.professional.id,
                payload: {
                    defaultPercentageBps: parsedDefaultBps,
                    commissionBase,
                    serviceExceptions: parsedExceptions,
                },
            });
            addToast({
                variant: 'success',
                title: 'Regra de repasse salva',
                description: `Repasse de ${commissionItem.professional.name} atualizado.`,
            });
            onClose();
        } catch (err) {
            setFormError(getApiErrorMessage(err));
        }
    };
    return (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {formError && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                    {formError}
                </div>
            )}
            <nav
                role="tablist"
                aria-label="Seções da regra de repasse"
                className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'default'}
                    onClick={() => setActiveTab('default')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'default'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <Percent className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Regra padrão</span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'exceptions'}
                    onClick={() => setActiveTab('exceptions')}
                    className={cn(
                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        activeTab === 'exceptions'
                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Exceções por serviço</span>
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {exceptions.length}
                    </span>
                </button>
            </nav>
            <div role="tabpanel" className={cn('space-y-4', activeTab !== 'default' && 'hidden')}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                    <Input
                        id="comm-default-pct"
                        label="Percentual padrão do profissional (%)"
                        requiredMark
                        inputMode="numeric"
                        placeholder="0,00%"
                        value={defaultPctRaw}
                        onChange={(e) =>
                            setDefaultPctRaw((prev) => formatPercentageMask(e.target.value, prev))
                        }
                    />
                    <Select
                        id="comm-base"
                        label="Base de cálculo do repasse"
                        requiredMark
                        value={commissionBase}
                        onChange={(e) => setCommissionBase(e.target.value as CommissionBase)}
                    >
                        {Object.entries(COMMISSION_BASE_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>
                {parsedDefaultBps !== null && clinicShareBps !== null && (
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 dark:border-sky-800/70 dark:bg-sky-950/30">
                            <span className="block text-sky-800 dark:text-sky-300">
                                Parte do profissional
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-sky-950 dark:text-sky-100">
                                {formatBpsToPercent(parsedDefaultBps)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                            <span className="block text-emerald-800 dark:text-emerald-300">
                                Margem da clínica
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-emerald-950 dark:text-emerald-100">
                                {formatBpsToPercent(clinicShareBps)}
                            </strong>
                        </div>
                    </div>
                )}
            </div>
            <div
                role="tabpanel"
                className={cn('space-y-4', activeTab !== 'exceptions' && 'hidden')}
            >
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            Exceções por serviço (opcional)
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Quando um serviço específico tiver percentual diferente do padrão,
                            adicione abaixo.
                        </p>
                    </div>
                    {exceptions.length > 0 ? (
                        <div className="space-y-2">
                            {exceptions.map((exc) => (
                                <div
                                    key={exc.serviceId}
                                    className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40"
                                >
                                    <span className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                                        {exc.serviceName}
                                    </span>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            aria-label={`Percentual para ${exc.serviceName}`}
                                            value={exc.percentageRaw}
                                            onChange={(e) =>
                                                setExceptions((prev) =>
                                                    prev.map((item) =>
                                                        item.serviceId === exc.serviceId
                                                            ? {
                                                                  ...item,
                                                                  percentageRaw:
                                                                      formatPercentageMask(
                                                                          e.target.value,
                                                                          item.percentageRaw,
                                                                      ),
                                                              }
                                                            : item,
                                                    ),
                                                )
                                            }
                                            className="w-24 min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-mono text-right text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                        />
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            aria-label={`Remover exceção de ${exc.serviceName}`}
                                            className="text-red-600 hover:bg-red-50 dark:text-red-400"
                                            onClick={() =>
                                                setExceptions((prev) =>
                                                    prev.filter(
                                                        (i) => i.serviceId !== exc.serviceId,
                                                    ),
                                                )
                                            }
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            Nenhuma exceção configurada — o percentual padrão será aplicado em todos
                            os serviços.
                        </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_130px_auto] gap-2 items-end pt-1">
                        <AsyncSearchCombobox
                            label="Serviço"
                            minSearchLength={1}
                            searchValue={serviceSearch}
                            onSearchChange={setServiceSearch}
                            selectedOption={selectedServiceOption}
                            onSelect={(option) => {
                                if (!option) {
                                    setSelectedService(null);
                                    return;
                                }
                                const matched = availableServices.find((s) => s.id === option.id);
                                if (matched) {
                                    setSelectedService({
                                        id: matched.id,
                                        name: matched.name,
                                        category: matched.category,
                                    });
                                }
                            }}
                            options={filteredServiceOptions}
                            loading={isSearchingServices}
                            placeholder="Digite o nome ou categoria do serviço..."
                            emptyMessage="Nenhum serviço disponível encontrado."
                            icon={<ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />}
                        />
                        <Input
                            id="comm-exc-pct"
                            label="% Repasse"
                            inputMode="numeric"
                            placeholder="0,00%"
                            value={exceptionPctRaw}
                            onChange={(e) =>
                                setExceptionPctRaw((prev) =>
                                    formatPercentageMask(e.target.value, prev),
                                )
                            }
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={handleAddException}
                            disabled={!selectedService}
                        >
                            Adicionar
                        </Button>
                    </div>
                </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <Button
                    type="button"
                    variant="ghost"
                    onClick={onClose}
                    disabled={upsertMutation.isPending}
                >
                    Cancelar
                </Button>
                <Button type="submit" variant="primary" loading={upsertMutation.isPending}>
                    Salvar regra de repasse
                </Button>
            </div>
        </form>
    );
}
export function ProfessionalCommissionModal({
    open,
    onClose,
    commissionItem,
}: ProfessionalCommissionModalProps) {
    return (
        <Modal
            open={open && commissionItem !== null}
            onClose={onClose}
            size="xl"
            title={
                commissionItem
                    ? `Repasse — ${commissionItem.professional.name}`
                    : 'Regra de repasse'
            }
            description="Defina o percentual padrão, a base de cálculo (líquido/bruto) e eventuais exceções por serviço."
        >
            {commissionItem && (
                <ProfessionalCommissionFormContent
                    key={`${commissionItem.professional.id}:${commissionItem.rule?.updatedAt ?? 'none'}`}
                    onClose={onClose}
                    commissionItem={commissionItem}
                />
            )}
        </Modal>
    );
}
