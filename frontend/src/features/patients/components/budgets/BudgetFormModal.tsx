import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useFinancialLinkableProfessionals } from '@/features/financial/api/financialApi';
import { useClinicalServiceSelectionOptions } from '@/features/financial/hooks/useClinicalServiceSelectionOptions';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    formatBrlCurrencyMask,
    formatCentsToBRL,
    parseInputToCents,
} from '@/features/financial/utils/money';
import {
    buildClinicalServiceSearchText,
    formatClinicalServiceLinks,
    formatClinicalServiceTypeLine,
} from '@/features/financial/utils/serviceOptionFormat';
import { useCreatePatientBudget, useUpdatePatientBudget } from '@/features/patients/api/budgetsApi';
import type {
    ApiPatientBudgetDetail,
    BudgetDentalRegion,
    SaveBudgetItemPayload,
    SavePatientBudgetPayload,
} from '@/features/patients/types/budgets';
import {
    DENTAL_REGION_LABELS,
    formatBudgetDate,
    formatBudgetRegions,
    getDentalRegionLabel,
} from '@/features/patients/utils/budgets';
import { getApiErrorMessage, getApiValidationErrors } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { getTodayIsoDate } from '@/shared/utils/date';
import {
    ArrowLeft,
    ArrowRight,
    Calculator,
    ClipboardList,
    FileText,
    Plus,
    Save,
    Sparkles,
    Stethoscope,
    Trash2,
} from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { DentalSelectionModal, type DentalSelectionValue } from './DentalSelectionModal';

interface BudgetFormModalProps {
    open: boolean;
    onClose: () => void;
    patientId: string;
    patientName: string;
    editingBudget: ApiPatientBudgetDetail | null;
    onSaved?: (budget: ApiPatientBudgetDetail) => void;
}

interface BudgetItemDraft {
    key: string;
    serviceId: string;
    serviceName: string;
    category: ApiPatientBudgetDetail['items'][number]['category'];
    serviceType: ApiPatientBudgetDetail['items'][number]['serviceType'];
    professionalId: string;
    professionalName: string;
    singleValueForRegions: boolean;
    priceText: string;
    totalPriceCents: number;
    regions: BudgetDentalRegion[];
}

interface ProfessionalOption {
    id: string;
    name: string;
}

type BudgetFormTab = 'details' | 'services' | 'summary';

const BUDGET_FORM_TABS: readonly {
    key: BudgetFormTab;
    label: string;
    description: string;
    icon: typeof FileText;
}[] = [
    { key: 'details', label: 'Dados gerais', description: 'Data, vínculo e responsável', icon: FileText },
    { key: 'services', label: 'Serviços e valores', description: 'Itens, dentes e regiões', icon: ClipboardList },
    { key: 'summary', label: 'Resumo e desconto', description: 'Revisão e total', icon: Calculator },
];

let itemKeySequence = 0;
function nextItemKey(): string {
    itemKeySequence += 1;
    return `budget-item-${itemKeySequence}`;
}

function normalizeText(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function centsToEditableText(cents: number): string {
    return cents > 0 ? formatBrlCurrencyMask(String(cents)) : '';
}

function computeDraftItemTotal(item: BudgetItemDraft): number {
    if (item.serviceType === 'odontologia' && !item.singleValueForRegions) {
        return item.regions.reduce((sum, region) => sum + (region.priceCents ?? 0), 0);
    }
    return parseInputToCents(item.priceText) ?? 0;
}

function ProfessionalSearchCombobox({
    label,
    requiredMark,
    value,
    fallbackName,
    professionals,
    disabled,
    error,
    helperText,
    onChange,
}: {
    label: string;
    requiredMark?: boolean;
    value: string;
    fallbackName?: string;
    professionals: readonly ProfessionalOption[];
    disabled?: boolean;
    error?: string;
    helperText?: string;
    onChange: (professionalId: string) => void;
}) {
    const [search, setSearch] = useState('');

    const selectedOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!value) return null;
        const matched = professionals.find((professional) => professional.id === value);
        if (matched) {
            return { id: matched.id, label: matched.name };
        }
        if (fallbackName) {
            return { id: value, label: fallbackName };
        }
        return null;
    }, [fallbackName, professionals, value]);

    const filteredOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeText(search);
        if (!needle) return [];
        return professionals
            .filter((professional) => normalizeText(professional.name).includes(needle))
            .map((professional) => ({
                id: professional.id,
                label: professional.name,
            }));
    }, [professionals, search]);

    return (
        <div className="space-y-1">
            <AsyncSearchCombobox
                label={label}
                requiredMark={requiredMark}
                disabled={disabled}
                error={error}
                minSearchLength={1}
                searchValue={search}
                onSearchChange={setSearch}
                selectedOption={selectedOption}
                onSelect={(option) => {
                    onChange(option?.id ?? '');
                    setSearch('');
                }}
                options={filteredOptions}
                placeholder="Digite o nome do profissional..."
                emptyMessage="Nenhum profissional encontrado."
                icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
            />
            {helperText && !error && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
            )}
        </div>
    );
}

function ServicePriceModeSelector({
    serviceName,
    cashPriceCents,
    installmentPriceCents,
    valueCents,
    disabled,
    onSelect,
}: {
    serviceName: string;
    cashPriceCents: number;
    installmentPriceCents: number;
    valueCents: number;
    disabled?: boolean;
    onSelect: (priceCents: number) => void;
}) {
    const activeMode =
        valueCents === cashPriceCents
            ? 'cash'
            : valueCents === installmentPriceCents
              ? 'installment'
              : null;
    const options = [
        { key: 'cash' as const, label: 'À vista', priceCents: cashPriceCents },
        { key: 'installment' as const, label: 'A prazo', priceCents: installmentPriceCents },
    ];

    return (
        <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tabela de preço cadastrada
            </span>
            <div
                role="group"
                aria-label={`Tabela de preço de ${serviceName}`}
                className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950"
            >
                {options.map((option) => {
                    const active = activeMode === option.key;
                    return (
                        <button
                            key={option.key}
                            type="button"
                            aria-pressed={active}
                            disabled={disabled}
                            onClick={() => onSelect(option.priceCents)}
                            className={cn(
                                'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60',
                                active
                                    ? 'bg-white text-brand-800 shadow-xs dark:bg-slate-800 dark:text-brand-200'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                            )}
                        >
                            <span>{option.label}</span>
                            <span className="font-mono text-[11px] font-semibold tabular-nums opacity-80">
                                {formatCentsToBRL(option.priceCents)}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function BudgetFormContent({ patientId, patientName, editingBudget, onClose, onSaved }: Omit<BudgetFormModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { data: professionals = [], isLoading: loadingProfessionals } =
        useFinancialLinkableProfessionals();
    const createMutation = useCreatePatientBudget(patientId);
    const updateMutation = useUpdatePatientBudget(patientId);
    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const tabsId = useId();

    const professionalList = useMemo<ProfessionalOption[]>(() => {
        const map = new Map<string, ProfessionalOption>();
        for (const professional of professionals) map.set(professional.id, { id: professional.id, name: professional.name });
        if (editingBudget?.responsibleProfessional.id) {
            map.set(editingBudget.responsibleProfessional.id, {
                id: editingBudget.responsibleProfessional.id,
                name: editingBudget.responsibleProfessional.name,
            });
        }
        for (const item of editingBudget?.items ?? []) {
            if (item.professionalId) {
                map.set(item.professionalId, { id: item.professionalId, name: item.professionalName });
            }
        }
        if (currentUser?.id) {
            const currentName = `${currentUser.firstName} ${currentUser.lastName}`.trim();
            if (!map.has(currentUser.id)) {
                map.set(currentUser.id, { id: currentUser.id, name: currentName || 'Profissional atual' });
            }
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [professionals, editingBudget, currentUser]);

    const [activeTab, setActiveTab] = useState<BudgetFormTab>('details');
    const [description, setDescription] = useState(editingBudget?.description ?? '');
    const [issueDate, setIssueDate] = useState(editingBudget?.issueDate ?? getTodayIsoDate());
    const [dueDate, setDueDate] = useState(editingBudget?.dueDate ?? '');
    const [notes, setNotes] = useState(editingBudget?.notes ?? '');
    const [responsibleProfessionalId, setResponsibleProfessionalId] = useState(
        editingBudget?.responsibleProfessional.id ?? currentUser?.id ?? '',
    );
    const [discountText, setDiscountText] = useState(
        centsToEditableText(editingBudget?.discountCents ?? 0),
    );
    const [items, setItems] = useState<BudgetItemDraft[]>(() =>
        (editingBudget?.items ?? []).map((item) => ({
            key: nextItemKey(),
            serviceId: item.serviceId ?? '',
            serviceName: item.serviceName,
            category: item.category,
            serviceType: item.serviceType,
            professionalId: item.professionalId ?? editingBudget?.responsibleProfessional.id ?? '',
            professionalName: item.professionalName,
            singleValueForRegions: item.singleValueForRegions,
            priceText:
                item.serviceType === 'odontologia' && !item.singleValueForRegions
                    ? ''
                    : centsToEditableText(item.totalPriceCents),
            totalPriceCents: item.totalPriceCents,
            regions: item.regions,
        })),
    );
    const [serviceSearch, setServiceSearch] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [dentalTargetKey, setDentalTargetKey] = useState<string | null>(null);

    const effectiveResponsibleId = responsibleProfessionalId || currentUser?.id || '';
    const {
        services: catalogServices,
        isLoading: loadingServices,
        canSeeAllCatalogServices,
    } = useClinicalServiceSelectionOptions({
        forProfessionalId: effectiveResponsibleId || undefined,
    });
    const dentalTarget = dentalTargetKey
        ? (items.find((item) => item.key === dentalTargetKey) ?? null)
        : null;

    const serviceOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeText(serviceSearch);
        if (!needle) return [];
        return catalogServices
            .filter((service) =>
                normalizeText(
                    buildClinicalServiceSearchText(service, canSeeAllCatalogServices),
                ).includes(needle),
            )
            .map((service) => ({
                id: service.id,
                label: service.name,
                sublabel: formatClinicalServiceTypeLine(service),
                details: canSeeAllCatalogServices
                    ? (formatClinicalServiceLinks(service) ?? undefined)
                    : undefined,
                badge: service.serviceType === 'odontologia' ? 'Odontologia' : undefined,
            }));
    }, [catalogServices, serviceSearch, canSeeAllCatalogServices]);

    const subtotalCents = items.reduce((sum, item) => sum + computeDraftItemTotal(item), 0);
    const discountCents = parseInputToCents(discountText) ?? 0;
    const totalCents = Math.max(0, subtotalCents - discountCents);

    const detailsErrorKeys = useMemo(
        () =>
            ['description', 'issueDate', 'dueDate', 'responsibleProfessionalId'].filter(
                (key) => Boolean(errors[key]),
            ),
        [errors],
    );
    const serviceErrorKeys = useMemo(
        () =>
            Object.keys(errors).filter(
                (key) => key === 'items' || key.startsWith('item-'),
            ),
        [errors],
    );
    const summaryErrorKeys = useMemo(
        () => Object.keys(errors).filter((key) => key === 'discount'),
        [errors],
    );

    const responsibleName =
        professionalList.find((professional) => professional.id === effectiveResponsibleId)?.name ??
        (editingBudget?.responsibleProfessional.id === effectiveResponsibleId
            ? editingBudget.responsibleProfessional.name
            : '') ??
        '';

    const clearFieldError = (...keys: string[]) => {
        setErrors((current) => {
            if (!keys.some((key) => current[key])) return current;
            const next = { ...current };
            for (const key of keys) delete next[key];
            return next;
        });
    };

    const updateItem = (key: string, updater: (item: BudgetItemDraft) => BudgetItemDraft) => {
        setItems((current) => current.map((item) => (item.key === key ? updater(item) : item)));
    };

    const handleAddService = (serviceId: string) => {
        const service = catalogServices.find((entry) => entry.id === serviceId);
        if (!service) return;
        const defaultProfessional = professionalList.find((p) => p.id === effectiveResponsibleId);
        setItems((current) => [
            ...current,
            {
                key: nextItemKey(),
                serviceId: service.id,
                serviceName: service.name,
                category: service.category,
                serviceType: service.serviceType,
                professionalId: defaultProfessional?.id ?? '',
                professionalName: defaultProfessional?.name ?? '',
                singleValueForRegions: true,
                priceText: centsToEditableText(service.cashPriceCents),
                totalPriceCents: service.cashPriceCents,
                regions: [],
            },
        ]);
        setServiceSearch('');
        clearFieldError('items');
    };

    const handleRemoveItem = (key: string) => {
        setItems((current) => current.filter((item) => item.key !== key));
        setErrors((current) => {
            const next = { ...current };
            for (const errorKey of Object.keys(next)) {
                if (errorKey.startsWith(`item-${key}-`)) delete next[errorKey];
            }
            return next;
        });
    };

    const handleDentalConfirm = (key: string, value: DentalSelectionValue) => {
        updateItem(key, (item) => ({
            ...item,
            regions: value.regions,
            singleValueForRegions: value.singleValueForRegions,
            totalPriceCents: value.totalPriceCents,
            priceText: value.singleValueForRegions ? centsToEditableText(value.totalPriceCents) : '',
        }));
        clearFieldError(`item-${key}-regions`, `item-${key}-price`);
    };

    const validate = (): SavePatientBudgetPayload | null => {
        const nextErrors: Record<string, string> = {};
        if (description.trim().length < 2) nextErrors.description = 'Informe uma descrição para o orçamento.';
        if (!issueDate) nextErrors.issueDate = 'Informe a data do orçamento.';
        if (dueDate && issueDate && dueDate < issueDate) {
            nextErrors.dueDate = 'O vencimento deve ser igual ou posterior à data do orçamento.';
        }
        if (!responsibleProfessionalId) nextErrors.responsibleProfessionalId = 'Selecione o profissional responsável.';
        if (items.length === 0) nextErrors.items = 'Adicione pelo menos um serviço ao orçamento.';

        const payloadItems: SaveBudgetItemPayload[] = [];
        items.forEach((item, index) => {
            if (!item.serviceId) {
                nextErrors[`item-${item.key}-service`] = `Serviço do item ${index + 1} inválido.`;
                return;
            }
            if (!item.professionalId) {
                nextErrors[`item-${item.key}-professional`] = 'Selecione o profissional realizante.';
            }
            const dental = item.serviceType === 'odontologia';
            if (dental && item.regions.length === 0) {
                nextErrors[`item-${item.key}-regions`] = 'Selecione pelo menos um dente ou região.';
            }
            const totalForItem = computeDraftItemTotal(item);
            if ((!dental || item.singleValueForRegions) && !item.priceText.trim()) {
                nextErrors[`item-${item.key}-price`] = 'Informe o valor do serviço.';
            }
            payloadItems.push({
                serviceId: item.serviceId,
                professionalId: item.professionalId,
                singleValueForRegions: dental ? item.singleValueForRegions : true,
                totalPriceCents: dental && !item.singleValueForRegions ? null : totalForItem,
                regions: dental
                    ? item.regions.map((region) => ({
                          kind: region.kind,
                          code: region.code,
                          priceCents: item.singleValueForRegions ? null : (region.priceCents ?? 0),
                      }))
                    : [],
            });
        });

        const parsedDiscount = discountText.trim() ? (parseInputToCents(discountText) ?? 0) : 0;
        if (parsedDiscount > subtotalCents) {
            nextErrors.discount = 'O desconto não pode ser maior que o subtotal dos serviços.';
        }

        setErrors(nextErrors);
        const hasDetailsErrors = ['description', 'issueDate', 'dueDate', 'responsibleProfessionalId'].some(
            (key) => Boolean(nextErrors[key]),
        );
        const hasServiceErrors = Object.keys(nextErrors).some(
            (key) => key === 'items' || key.startsWith('item-'),
        );
        if (hasDetailsErrors) {
            setActiveTab('details');
            return null;
        }
        if (hasServiceErrors) {
            setActiveTab('services');
            return null;
        }
        if (nextErrors.discount) {
            setActiveTab('summary');
            return null;
        }
        return {
            description: description.trim(),
            issueDate,
            dueDate: dueDate || null,
            notes: notes.trim() || null,
            responsibleProfessionalId,
            discountCents: parsedDiscount,
            items: payloadItems,
            ...(editingBudget ? { expectedUpdatedAt: editingBudget.updatedAt } : {}),
        };
    };

    const handleSubmit = async () => {
        const payload = validate();
        if (!payload) return;
        try {
            const saved = editingBudget
                ? await updateMutation.mutateAsync({ budgetId: editingBudget.id, payload })
                : await createMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: editingBudget ? 'Orçamento atualizado' : 'Orçamento criado',
                description: `Orçamento nº ${saved.number} para ${patientName}.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            const validationErrors = getApiValidationErrors(error);
            if (validationErrors.length > 0) {
                addToast({
                    variant: 'error',
                    title: 'Verifique os dados do orçamento',
                    description: validationErrors[0]?.message ?? getApiErrorMessage(error),
                });
            } else {
                addToast({
                    variant: 'error',
                    title: editingBudget ? 'Não foi possível atualizar o orçamento' : 'Não foi possível criar o orçamento',
                    description: getApiErrorMessage(error),
                });
            }
        }
    };

    const tabErrorCounts: Record<BudgetFormTab, number> = {
        details: detailsErrorKeys.length,
        services: serviceErrorKeys.length,
        summary: summaryErrorKeys.length,
    };

    const activeTabIndex = BUDGET_FORM_TABS.findIndex((tab) => tab.key === activeTab);
    const goPrevious = () => {
        if (activeTabIndex > 0) setActiveTab(BUDGET_FORM_TABS[activeTabIndex - 1]!.key);
    };
    const goNext = () => {
        if (activeTabIndex < BUDGET_FORM_TABS.length - 1) setActiveTab(BUDGET_FORM_TABS[activeTabIndex + 1]!.key);
    };

    return (
        <div className="space-y-5">
            <div
                role="tablist"
                aria-label="Etapas do orçamento"
                className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-1.5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/40"
            >
                {BUDGET_FORM_TABS.map((tab, index) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.key;
                    const errorCount = tabErrorCounts[tab.key];
                    return (
                        <button
                            key={tab.key}
                            id={`${tabsId}-tab-${tab.key}`}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-controls={`${tabsId}-panel-${tab.key}`}
                            onClick={() => setActiveTab(tab.key)}
                            className={cn(
                                'flex min-h-14 items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer',
                                active
                                    ? 'border-brand-300 bg-white text-brand-900 shadow-xs dark:border-brand-700 dark:bg-slate-900 dark:text-brand-200'
                                    : 'border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900/60 dark:hover:text-slate-200',
                            )}
                        >
                            <span
                                className={cn(
                                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                    active
                                        ? 'bg-brand-600 text-white'
                                        : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                                )}
                            >
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-xs font-semibold">
                                    <span className="text-[10px] opacity-70">{index + 1}.</span>
                                    <span>{tab.label}</span>
                                    {errorCount > 0 && (
                                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                                            {errorCount}
                                        </span>
                                    )}
                                </span>
                                <span className="mt-0.5 block text-[11px] font-normal opacity-75">
                                    {tab.description}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {activeTab === 'details' && (
                <div
                    id={`${tabsId}-panel-details`}
                    role="tabpanel"
                    aria-labelledby={`${tabsId}-tab-details`}
                    className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <Input
                                label="Descrição do orçamento"
                                placeholder="Ex.: Tratamento estético e reabilitação oral"
                                requiredMark
                                maxLength={200}
                                value={description}
                                error={errors.description}
                                onChange={(event) => {
                                    setDescription(event.target.value);
                                    clearFieldError('description');
                                }}
                            />
                        </div>
                        <Input
                            label="Data do orçamento"
                            type="date"
                            requiredMark
                            value={issueDate}
                            error={errors.issueDate}
                            onChange={(event) => {
                                setIssueDate(event.target.value);
                                clearFieldError('issueDate', 'dueDate');
                            }}
                        />
                        <Input
                            label="Vencimento (opcional)"
                            type="date"
                            value={dueDate}
                            error={errors.dueDate}
                            onChange={(event) => {
                                setDueDate(event.target.value);
                                clearFieldError('dueDate');
                            }}
                        />
                        <div className="sm:col-span-2">
                            <ProfessionalSearchCombobox
                                label="Profissional responsável"
                                requiredMark
                                value={responsibleProfessionalId}
                                fallbackName={editingBudget?.responsibleProfessional.name}
                                professionals={professionalList}
                                disabled={loadingProfessionals && professionalList.length === 0}
                                error={errors.responsibleProfessionalId}
                                helperText="É o profissional responsável pelo contrato, pela assinatura profissional e quem pode gerenciar o orçamento junto com o criador."
                                onChange={(professionalId) => {
                                    setResponsibleProfessionalId(professionalId);
                                    clearFieldError('responsibleProfessionalId');
                                }}
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <Textarea
                                label="Observações (opcional)"
                                rows={3}
                                maxLength={1000}
                                placeholder="Condições, orientações ou observações internas."
                                value={notes}
                                onChange={(event) => setNotes(event.target.value)}
                            />
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'services' && (
                <div
                    id={`${tabsId}-panel-services`}
                    role="tabpanel"
                    aria-labelledby={`${tabsId}-tab-services`}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Serviços do orçamento
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Selecione os serviços, o profissional realizante e os valores. Serviços odontológicos permitem escolher dentes e regiões.
                            </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {items.length} {items.length === 1 ? 'serviço' : 'serviços'} ·{' '}
                            {formatBrlCurrencyMask(String(subtotalCents)) || 'R$ 0,00'}
                        </span>
                    </div>

                    <AsyncSearchCombobox
                        label="Adicionar serviço do catálogo"
                        ariaLabel="Buscar serviço no catálogo"
                        disabled={loadingServices || catalogServices.length === 0}
                        loading={loadingServices}
                        minSearchLength={1}
                        maxLength={120}
                        searchValue={serviceSearch}
                        onSearchChange={setServiceSearch}
                        selectedOption={null}
                        onSelect={(option) => {
                            if (option) handleAddService(option.id);
                        }}
                        options={serviceOptions}
                        placeholder={
                            loadingServices
                                ? 'Carregando serviços...'
                                : catalogServices.length === 0
                                  ? 'Nenhum serviço ativo disponível no catálogo'
                                  : 'Digite o nome do serviço para adicionar...'
                        }
                        emptyMessage="Nenhum serviço encontrado."
                        icon={<ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />}
                    />

                    {errors.items && (
                        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                            {errors.items}
                        </p>
                    )}

                    {items.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                            Nenhum serviço adicionado. Use a busca acima para incluir serviços do catálogo.
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {items.map((item, index) => {
                                const dental = item.serviceType === 'odontologia';
                                const itemTotal = computeDraftItemTotal(item);
                                const perRegion = dental && !item.singleValueForRegions;
                                const catalogService = catalogServices.find(
                                    (entry) => entry.id === item.serviceId,
                                );
                                const applyCatalogPrice = (priceCents: number) => {
                                    updateItem(item.key, (current) => ({
                                        ...current,
                                        priceText: centsToEditableText(priceCents),
                                        totalPriceCents: priceCents,
                                    }));
                                    clearFieldError(`item-${item.key}-price`);
                                };
                                return (
                                    <div
                                        key={item.key}
                                        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-white text-xs font-bold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                                                        {index + 1}
                                                    </span>
                                                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                        {item.serviceName}
                                                    </span>
                                                    <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                                        {CLINICAL_SERVICE_CATEGORY_LABELS[item.category]}
                                                    </span>
                                                    {dental && (
                                                        <span className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 dark:border-brand-800 dark:bg-brand-500/15 dark:text-brand-200">
                                                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                                                            Odontologia
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                aria-label={`Remover ${item.serviceName}`}
                                                disabled={isSubmitting}
                                                className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                                onClick={() => handleRemoveItem(item.key)}
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        </div>

                                        <ProfessionalSearchCombobox
                                            label="Profissional realizante"
                                            requiredMark
                                            value={item.professionalId}
                                            fallbackName={item.professionalName}
                                            professionals={professionalList}
                                            error={errors[`item-${item.key}-professional`]}
                                            onChange={(professionalId) => {
                                                const selected = professionalList.find(
                                                    (professional) => professional.id === professionalId,
                                                );
                                                updateItem(item.key, (current) => ({
                                                    ...current,
                                                    professionalId,
                                                    professionalName: selected?.name ?? current.professionalName,
                                                }));
                                                clearFieldError(`item-${item.key}-professional`);
                                            }}
                                        />

                                        {dental ? (
                                            <div className="space-y-3 rounded-xl border border-brand-200/70 bg-white p-3 dark:border-brand-900/50 dark:bg-slate-900">
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                                            Dentes e regiões
                                                        </p>
                                                        {item.regions.length === 0 ? (
                                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                                Nenhum dente ou região selecionado.
                                                            </p>
                                                        ) : (
                                                            <div className="mt-1.5 flex flex-wrap gap-1">
                                                                {item.regions.map((region) => (
                                                                    <span
                                                                        key={`${region.kind}:${region.code}`}
                                                                        className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-500/15 dark:text-brand-200"
                                                                    >
                                                                        {region.kind === 'tooth'
                                                                            ? region.code
                                                                            : (DENTAL_REGION_LABELS[
                                                                                  region.code as keyof typeof DENTAL_REGION_LABELS
                                                                              ] ?? region.code)}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                        {errors[`item-${item.key}-regions`] && (
                                                            <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                                                                {errors[`item-${item.key}-regions`]}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => setDentalTargetKey(item.key)}
                                                    >
                                                        Selecionar dentes/regiões
                                                    </Button>
                                                </div>

                                                {perRegion ? (
                                                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950/50 dark:text-slate-300">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span>
                                                                Valor por região ({item.regions.length}{' '}
                                                                {item.regions.length === 1 ? 'região' : 'regiões'})
                                                            </span>
                                                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                                                {formatBrlCurrencyMask(String(itemTotal)) || 'R$ 0,00'}
                                                            </span>
                                                        </div>
                                                        {item.regions.length > 0 && (
                                                            <ul className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                                                                {item.regions.map((region) => (
                                                                    <li
                                                                        key={`${region.kind}:${region.code}`}
                                                                        className="flex items-center justify-between gap-2"
                                                                    >
                                                                        <span>
                                                                            {region.kind === 'tooth'
                                                                                ? `Dente ${region.code}`
                                                                                : getDentalRegionLabel(region)}
                                                                        </span>
                                                                        <span className="font-mono text-slate-700 dark:text-slate-200">
                                                                            {formatBrlCurrencyMask(
                                                                                String(region.priceCents ?? 0),
                                                                            )}
                                                                        </span>
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="space-y-3">
                                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                                                            <Input
                                                                label="Valor único do serviço"
                                                                placeholder="R$ 0,00"
                                                                inputMode="numeric"
                                                                requiredMark
                                                                error={errors[`item-${item.key}-price`]}
                                                                value={item.priceText}
                                                                onChange={(event) => {
                                                                    const nextText = formatBrlCurrencyMask(
                                                                        event.target.value,
                                                                        item.priceText,
                                                                    );
                                                                    updateItem(item.key, (current) => ({
                                                                        ...current,
                                                                        priceText: nextText,
                                                                        totalPriceCents:
                                                                            parseInputToCents(nextText) ?? 0,
                                                                    }));
                                                                    clearFieldError(`item-${item.key}-price`);
                                                                }}
                                                            />
                                                            <span className="pb-2 text-[11px] text-slate-500 dark:text-slate-400">
                                                                Vale para todas as regiões selecionadas
                                                            </span>
                                                        </div>
                                                        {catalogService && (
                                                            <ServicePriceModeSelector
                                                                serviceName={item.serviceName}
                                                                cashPriceCents={catalogService.cashPriceCents}
                                                                installmentPriceCents={
                                                                    catalogService.installmentPriceCents
                                                                }
                                                                valueCents={itemTotal}
                                                                disabled={isSubmitting}
                                                                onSelect={applyCatalogPrice}
                                                            />
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                <Input
                                                    label="Valor do serviço"
                                                    placeholder="R$ 0,00"
                                                    inputMode="numeric"
                                                    requiredMark
                                                    error={errors[`item-${item.key}-price`]}
                                                    value={item.priceText}
                                                    onChange={(event) => {
                                                        const nextText = formatBrlCurrencyMask(
                                                            event.target.value,
                                                            item.priceText,
                                                        );
                                                        updateItem(item.key, (current) => ({
                                                            ...current,
                                                            priceText: nextText,
                                                            totalPriceCents:
                                                                parseInputToCents(nextText) ?? 0,
                                                        }));
                                                        clearFieldError(`item-${item.key}-price`);
                                                    }}
                                                />
                                                {catalogService && (
                                                    <ServicePriceModeSelector
                                                        serviceName={item.serviceName}
                                                        cashPriceCents={catalogService.cashPriceCents}
                                                        installmentPriceCents={
                                                            catalogService.installmentPriceCents
                                                        }
                                                        valueCents={itemTotal}
                                                        disabled={isSubmitting}
                                                        onSelect={applyCatalogPrice}
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'summary' && (
                <div
                    id={`${tabsId}-panel-summary`}
                    role="tabpanel"
                    aria-labelledby={`${tabsId}-tab-summary`}
                    className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_290px]"
                >
                    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Revisão do orçamento
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Confira os dados antes de salvar. Você pode voltar às abas para ajustar qualquer informação.
                            </p>
                        </div>
                        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Paciente</dt>
                                <dd className="font-medium text-slate-800 dark:text-slate-100">{patientName}</dd>
                            </div>
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Profissional responsável</dt>
                                <dd className="font-medium text-slate-800 dark:text-slate-100">
                                    {responsibleName || 'Não selecionado'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Descrição</dt>
                                <dd className="font-medium text-slate-800 dark:text-slate-100">
                                    {description.trim() || 'Não informada'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Datas</dt>
                                <dd className="font-medium text-slate-800 dark:text-slate-100">
                                    {issueDate ? formatBudgetDate(issueDate) : '—'}
                                    {dueDate ? ` · vencimento ${formatBudgetDate(dueDate)}` : ''}
                                </dd>
                            </div>
                            {notes.trim() && (
                                <div className="sm:col-span-2">
                                    <dt className="text-slate-500 dark:text-slate-400">Observações</dt>
                                    <dd className="whitespace-pre-line text-slate-700 dark:text-slate-200">{notes.trim()}</dd>
                                </div>
                            )}
                        </dl>

                        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Serviços
                                </h4>
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {items.length} {items.length === 1 ? 'item' : 'itens'}
                                </span>
                            </div>
                            {items.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                                    Nenhum serviço adicionado.
                                </p>
                            ) : (
                                <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
                                    {items.map((item, index) => {
                                        const itemTotal = computeDraftItemTotal(item);
                                        const dental = item.serviceType === 'odontologia';
                                        return (
                                            <li
                                                key={item.key}
                                                className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/30"
                                            >
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                                                            {index + 1}. {item.serviceName}
                                                        </p>
                                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                            {item.professionalName || 'Profissional não selecionado'}
                                                        </p>
                                                        {dental && (
                                                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                                {item.regions.length > 0
                                                                    ? formatBudgetRegions(item.regions)
                                                                    : 'Nenhum dente ou região selecionado'}
                                                                {' · '}
                                                                {item.singleValueForRegions
                                                                    ? 'valor único'
                                                                    : 'valor por região'}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <span className="shrink-0 font-mono font-semibold text-slate-900 dark:text-white">
                                                        {formatBrlCurrencyMask(String(itemTotal)) || 'R$ 0,00'}
                                                    </span>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </section>

                    <aside className="lg:sticky lg:top-0 lg:self-start">
                        <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                                <Calculator className="h-4 w-4 text-brand-700 dark:text-brand-400" aria-hidden="true" />
                                Resumo financeiro
                            </div>
                            <div className="space-y-2 text-sm">
                                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                                    <span>Subtotal dos serviços</span>
                                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                        {formatBrlCurrencyMask(String(subtotalCents)) || 'R$ 0,00'}
                                    </span>
                                </div>
                                <Input
                                    label="Desconto (R$)"
                                    placeholder="R$ 0,00"
                                    inputMode="numeric"
                                    error={errors.discount}
                                    value={discountText}
                                    onChange={(event) => {
                                        setDiscountText(
                                            formatBrlCurrencyMask(event.target.value, discountText),
                                        );
                                        clearFieldError('discount');
                                    }}
                                />
                                <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                        Total a pagar
                                    </span>
                                    <span className="font-mono text-lg font-bold text-brand-800 dark:text-brand-300">
                                        {formatBrlCurrencyMask(String(totalCents)) || 'R$ 0,00'}
                                    </span>
                                </div>
                                {discountCents > subtotalCents && subtotalCents > 0 && (
                                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                                        O desconto supera o subtotal dos serviços.
                                    </p>
                                )}
                            </div>
                        </div>
                    </aside>
                </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                        Total: <strong className="font-mono text-slate-800 dark:text-slate-200">{formatBrlCurrencyMask(String(totalCents)) || 'R$ 0,00'}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                        Etapa {activeTabIndex + 1} de {BUDGET_FORM_TABS.length}
                    </span>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
                        Cancelar
                    </Button>
                    {activeTabIndex > 0 && (
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={isSubmitting}
                            leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                            onClick={goPrevious}
                        >
                            Voltar
                        </Button>
                    )}
                    {activeTab !== 'summary' && (
                        <Button
                            type="button"
                            variant="primary"
                            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                            onClick={goNext}
                        >
                            Próxima etapa
                        </Button>
                    )}
                    {activeTab === 'summary' && (
                        <Button
                            type="button"
                            variant="primary"
                            loading={isSubmitting}
                            leftIcon={
                                editingBudget ? (
                                    <Save className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Plus className="h-4 w-4" aria-hidden="true" />
                                )
                            }
                            onClick={() => void handleSubmit()}
                        >
                            {editingBudget ? 'Salvar alterações' : 'Criar orçamento'}
                        </Button>
                    )}
                </div>
            </div>

            {dentalTarget && (
                <DentalSelectionModal
                    open
                    onClose={() => setDentalTargetKey(null)}
                    serviceName={dentalTarget.serviceName}
                    value={{
                        regions: dentalTarget.regions,
                        singleValueForRegions: dentalTarget.singleValueForRegions,
                        totalPriceCents: computeDraftItemTotal(dentalTarget),
                    }}
                    onConfirm={(value) => handleDentalConfirm(dentalTarget.key, value)}
                />
            )}
        </div>
    );
}

export function BudgetFormModal({ open, onClose, patientId, patientName, editingBudget, onSaved }: BudgetFormModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={editingBudget ? `Editar orçamento nº ${editingBudget.number}` : 'Novo orçamento'}
            description="Monte o orçamento em etapas: dados gerais, serviços/valores e resumo financeiro."
            size="2xl"
            dismissible={false}
        >
            {open && (
                <BudgetFormContent
                    key={editingBudget?.id ?? 'new'}
                    patientId={patientId}
                    patientName={patientName}
                    editingBudget={editingBudget}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
