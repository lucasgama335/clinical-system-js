import type { ApiAppointment } from '@/features/appointments/types';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import type { ApiPatientListItem } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    fromLocalDateTimeInputValue,
    toLocalDateTimeInputValue,
} from '@/features/patients/utils/patientDocuments';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    AlertTriangle,
    ClipboardList,
    CreditCard,
    Lock,
    Plus,
    Stethoscope,
    Trash2,
    UserCheck,
    Wallet,
} from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
    useAddFinancialOrderPayments,
    useClinicalServicesList,
    useCreateFinancialOrder,
    useDeleteFinancialOrder,
    useFinancialCheckoutContext,
    usePaymentMethodsList,
    useUpdateFinancialOrder,
} from '../api/financialApi';
import type {
    ApiAppointmentService,
    ApiCheckoutProfessionalOption,
    ApiFinancialOrder,
    ApiPaymentMethod,
    ClinicalServiceCategory,
    FinancialBillingType,
    FinancialPricingMode,
    PlannedServiceDraft,
} from '../types';
import { computeCheckoutPreview, resolveAutoPricingModePreview } from '../utils/checkoutCalculator';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    centsToBrlInput,
    formatBpsToPercent,
    formatBrlCurrencyMask,
    formatCentsToBRL,
    parseInputToCents,
} from '../utils/money';
import { matchesProfessionalOrDepartmentScope } from '../utils/scopeFilter';

interface FinancialCheckoutModalProps extends FinancialCheckoutModalExtraProps {
    open: boolean;
    onClose: () => void;
    appointment?: ApiAppointment | null;
    plannedServices?: readonly ApiAppointmentService[];
    existingOrder: ApiFinancialOrder | null;
    defaultBillingType?: FinancialBillingType;
    initialPatient?: {
        id: string;
        name: string;
        coverageType?: 'particular' | 'convenio';
    } | null;
    initialProfessionalId?: string | null;
    initialServices?: readonly PlannedServiceDraft[] | null;
    onCreated?: (order: ApiFinancialOrder) => void;
}

type CheckoutTab = 'items' | 'payments' | 'summary';

interface FinancialCheckoutModalExtraProps {
    initialTab?: CheckoutTab;
}

interface DraftItemRow {
    rowKey: string;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string;
    quantity: number;
    cashPriceCents: number;
    installmentPriceCents: number;
    manualUnitPriceRaw: string;
    materialCostRaw: string;
    materialCostNotes: string;
}

interface DraftPaymentRow {
    rowKey: string;
    paymentMethodId: string;
    installments: number;
    amountRaw: string;
}

interface ItemProfessionalComboboxProps {
    professionals: readonly ApiCheckoutProfessionalOption[];
    selectedId: string;
    fallbackName: string;
    disabled: boolean;
    onSelect: (professionalId: string) => void;
}

let rowCounter = 0;
function nextKey(prefix: string): string {
    rowCounter += 1;
    return `${prefix}-${rowCounter}`;
}

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function ItemProfessionalCombobox({
    professionals,
    selectedId,
    fallbackName,
    disabled,
    onSelect,
}: ItemProfessionalComboboxProps) {
    const [search, setSearch] = useState('');

    const selectedOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!selectedId) return null;
        const matched = professionals.find((prof) => prof.id === selectedId);
        if (matched) {
            return {
                id: matched.id,
                label: matched.name,
                sublabel: matched.subtitle ?? undefined,
            };
        }
        return {
            id: selectedId,
            label: fallbackName,
        };
    }, [fallbackName, professionals, selectedId]);

    const filteredOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(search);
        if (!needle) return [];
        return professionals
            .filter((prof) =>
                normalizeTextForSearch(`${prof.name} ${prof.subtitle ?? ''}`).includes(needle),
            )
            .map((prof) => ({
                id: prof.id,
                label: prof.name,
                sublabel: prof.subtitle ?? undefined,
            }));
    }, [professionals, search]);

    return (
        <AsyncSearchCombobox
            label="Profissional"
            disabled={disabled}
            minSearchLength={1}
            searchValue={search}
            onSearchChange={setSearch}
            selectedOption={selectedOption}
            onSelect={(option) => onSelect(option?.id ?? '')}
            options={filteredOptions}
            placeholder="Digite o nome do profissional..."
            emptyMessage="Nenhum profissional encontrado."
            icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
        />
    );
}

function buildInitialDraftItems(
    existingOrder: ApiFinancialOrder | null,
    plannedServices: readonly ApiAppointmentService[],
    appointment: ApiAppointment | null,
    defaultProfId: string,
): DraftItemRow[] {
    if (existingOrder) {
        return existingOrder.items.map((item) => ({
            rowKey: nextKey('item'),
            serviceId: item.serviceId,
            serviceName: item.serviceName,
            category: item.category,
            professionalId: item.professionalId ?? defaultProfId,
            quantity: item.quantity,
            cashPriceCents: item.unitPriceCents,
            installmentPriceCents: item.unitPriceCents,
            manualUnitPriceRaw: centsToBrlInput(item.unitPriceCents),
            materialCostRaw: centsToBrlInput(item.materialCostCents),
            materialCostNotes: item.materialCostNotes ?? '',
        }));
    }
    return plannedServices.map((svc) => ({
        rowKey: nextKey('item'),
        serviceId: svc.serviceId,
        serviceName: svc.serviceName,
        category: svc.category,
        professionalId: svc.professionalId ?? appointment?.professionalId ?? defaultProfId,
        quantity: svc.quantity,
        cashPriceCents: svc.cashPriceCents,
        installmentPriceCents: svc.installmentPriceCents,
        manualUnitPriceRaw: centsToBrlInput(svc.cashPriceCents),
        materialCostRaw: centsToBrlInput(svc.materialCostCents),
        materialCostNotes: svc.materialCostNotes ?? '',
    }));
}

function buildInitialDraftPayments(
    existingOrder: ApiFinancialOrder | null,
    defaultMethodId: string,
    plannedCashTotalCents: number,
): DraftPaymentRow[] {
    if (existingOrder) {
        return existingOrder.payments.map((p) => ({
            rowKey: nextKey('pay'),
            paymentMethodId: p.paymentMethodId ?? defaultMethodId,
            installments: p.installments,
            amountRaw: centsToBrlInput(p.grossAmountCents),
        }));
    }
    if (!defaultMethodId) return [];
    return [
        {
            rowKey: nextKey('pay'),
            paymentMethodId: defaultMethodId,
            installments: 1,
            amountRaw: plannedCashTotalCents > 0 ? centsToBrlInput(plannedCashTotalCents) : '',
        },
    ];
}

function FinancialCheckoutContent({
    onClose,
    appointment = null,
    plannedServices = [],
    existingOrder,
    defaultBillingType = 'private',
    initialPatient = null,
    initialProfessionalId = null,
    initialServices = null,
    initialTab,
    onCreated,
}: Omit<FinancialCheckoutModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canCreate = can(PERMISSIONS.FINANCIAL_CREATE);
    const canUpdate = can(PERMISSIONS.FINANCIAL_UPDATE);
    const canDelete = can(PERMISSIONS.FINANCIAL_DELETE);
    const canDiscount = can(PERMISSIONS.FINANCIAL_DISCOUNT);
    const canSearchPatients = can(PERMISSIONS.PATIENTS_SHOW) || can(PERMISSIONS.PATIENTS_SHOW_ALL);
    const canSeeAllCatalogServices = can(PERMISSIONS.SERVICES_SHOW_ALL);
    const isStandaloneCreate = !appointment && !existingOrder;
    const hasClosedPayout = Boolean(existingOrder?.items.some((item) => item.payoutId !== null));
    const isFullEditable = existingOrder ? canUpdate && !hasClosedPayout : canCreate;
    const isSettlePartialOnly =
        Boolean(existingOrder) &&
        !isFullEditable &&
        !hasClosedPayout &&
        canCreate &&
        (existingOrder?.status === 'pending' || existingOrder?.status === 'partial');
    const [activeTab, setActiveTab] = useState<CheckoutTab>(() =>
        initialTab ?? (isSettlePartialOnly ? 'payments' : 'items'),
    );
    const { data: catalogData } = useClinicalServicesList({ page: 1, limit: 200, isActive: true });
    const { data: paymentMethods = [] } = usePaymentMethodsList(true);
    const { data: professionals = [] } = useFinancialCheckoutContext(true);
    const createMutation = useCreateFinancialOrder();
    const updateMutation = useUpdateFinancialOrder();
    const addPaymentsMutation = useAddFinancialOrderPayments();
    const deleteMutation = useDeleteFinancialOrder();
    const catalogServices = catalogData?.services;
    const existingOrderPayments = existingOrder?.payments;

    const methodsById = useMemo(
        () => new Map<string, ApiPaymentMethod>(paymentMethods.map((m) => [m.id, m])),
        [paymentMethods],
    );
    const catalogById = useMemo(
        () => new Map((catalogServices ?? []).map((s) => [s.id, s])),
        [catalogServices],
    );
    const professionalsById = useMemo(
        () => new Map<string, ApiCheckoutProfessionalOption>(professionals.map((p) => [p.id, p])),
        [professionals],
    );
    const defaultProfId = appointment?.professionalId ?? initialProfessionalId ?? '';
    const [catalogProfessionalId, setCatalogProfessionalId] = useState(
        () =>
            appointment?.professionalId ??
            initialProfessionalId ??
            existingOrder?.items[0]?.professionalId ??
            '',
    );
    const [catalogProfSearch, setCatalogProfSearch] = useState('');
    const [catalogServiceSearch, setCatalogServiceSearch] = useState('');
    const defaultMethodId = paymentMethods[0]?.id ?? '';
    const plannedCashTotal = (
        initialServices && initialServices.length > 0 ? initialServices : plannedServices
    ).reduce((acc, svc) => acc + svc.cashPriceCents * svc.quantity, 0);
    const [billingType, setBillingType] = useState<FinancialBillingType>(
        existingOrder?.billingType ??
            (initialPatient?.coverageType === 'convenio' ? 'insurance' : defaultBillingType),
    );
    const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
        toLocalDateTimeInputValue(existingOrder?.occurredAt),
    );
    const [selectedPatient, setSelectedPatient] = useState<{
        id: string;
        displayName: string;
        coverageType: 'particular' | 'convenio';
    } | null>(() =>
        initialPatient
            ? {
                  id: initialPatient.id,
                  displayName: initialPatient.name,
                  coverageType: initialPatient.coverageType ?? 'particular',
              }
            : null,
    );
    const [standalonePatientName, setStandalonePatientName] = useState('');
    const debouncedPatientQuery = useDebounce(standalonePatientName.trim(), 250);
    const shouldQueryPatients =
        isStandaloneCreate &&
        canSearchPatients &&
        !selectedPatient &&
        debouncedPatientQuery.length >= 1;
    const { data: patientsSearchData, isFetching: isSearchingPatients } = usePatientsList(
        { search: debouncedPatientQuery, limit: 6 },
        shouldQueryPatients,
    );
    const [manualPricingMode, setManualPricingMode] = useState<FinancialPricingMode | 'auto'>(
        existingOrder ? existingOrder.pricingMode : 'auto',
    );
    const [discountRaw, setDiscountRaw] = useState(
        existingOrder ? centsToBrlInput(existingOrder.discountCents) : centsToBrlInput(0),
    );
    const [notes, setNotes] = useState(existingOrder?.notes ?? '');
    const [items, setItems] = useState<DraftItemRow[]>(() => {
        if (existingOrder || plannedServices.length > 0) {
            return buildInitialDraftItems(
                existingOrder,
                plannedServices,
                appointment,
                defaultProfId,
            );
        }
        if (initialServices && initialServices.length > 0) {
            return initialServices.map((svc) => ({
                rowKey: nextKey('item'),
                serviceId: svc.serviceId,
                serviceName: svc.serviceName,
                category: svc.category,
                professionalId:
                    appointment?.professionalId ?? initialProfessionalId ?? defaultProfId,
                quantity: svc.quantity,
                cashPriceCents: svc.cashPriceCents,
                installmentPriceCents: svc.installmentPriceCents,
                manualUnitPriceRaw: centsToBrlInput(svc.cashPriceCents),
                materialCostRaw: centsToBrlInput(svc.materialCostCents),
                materialCostNotes: '',
            }));
        }
        return [];
    });
    const [payments, setPayments] = useState<DraftPaymentRow[]>(() => {
        if (isSettlePartialOnly && existingOrder) {
            const remaining = Math.max(
                0,
                existingOrder.grossTotalCents - existingOrder.totalPaidCents,
            );
            return defaultMethodId
                ? [
                      {
                          rowKey: nextKey('pay'),
                          paymentMethodId: defaultMethodId,
                          installments: 1,
                          amountRaw: remaining > 0 ? centsToBrlInput(remaining) : '',
                      },
                  ]
                : [];
        }
        return buildInitialDraftPayments(existingOrder, defaultMethodId, plannedCashTotal);
    });
    const [addServiceId, setAddServiceId] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

    const appointmentDepartmentId = appointment?.departmentId ?? null;
    const paymentScopeContext = useMemo(() => {
        const profSet = new Set<string>();
        const deptSet = new Set<string>();
        if (appointmentDepartmentId) deptSet.add(appointmentDepartmentId);
        for (const item of items) {
            if (item.professionalId) profSet.add(item.professionalId);
        }
        if (profSet.size === 0 && catalogProfessionalId) {
            profSet.add(catalogProfessionalId);
        }
        for (const pId of profSet) {
            const prof = professionalsById.get(pId);
            for (const deptId of prof?.departmentIds ?? []) {
                deptSet.add(deptId);
            }
        }
        return {
            professionalIds: [...profSet],
            departmentIds: [...deptSet],
        };
    }, [appointmentDepartmentId, catalogProfessionalId, items, professionalsById]);

    const existingOrderMethodIds = useMemo(
        () =>
            new Set(
                (existingOrderPayments ?? [])
                    .map((p) => p.paymentMethodId)
                    .filter((id): id is string => Boolean(id)),
            ),
        [existingOrderPayments],
    );
    const eligiblePaymentMethods = useMemo(
        () =>
            paymentMethods.filter(
                (m) =>
                    existingOrderMethodIds.has(m.id) ||
                    matchesProfessionalOrDepartmentScope(m, paymentScopeContext),
            ),
        [existingOrderMethodIds, paymentMethods, paymentScopeContext],
    );
    const eligiblePaymentMethodsById = useMemo(
        () => new Map(eligiblePaymentMethods.map((m) => [m.id, m])),
        [eligiblePaymentMethods],
    );
    const fallbackEligibleMethodId = eligiblePaymentMethods[0]?.id ?? paymentMethods[0]?.id ?? '';

    const activePaymentsForPreview = useMemo(() => {
        const list = payments
            .map((p) => {
                const resolvedMethodId = eligiblePaymentMethodsById.has(p.paymentMethodId)
                    ? p.paymentMethodId
                    : fallbackEligibleMethodId;
                const method = methodsById.get(resolvedMethodId);
                const resolvedInstallments = method?.supportsInstallments
                    ? Math.min(p.installments, method.maxInstallments)
                    : 1;
                return {
                    paymentMethodId: resolvedMethodId,
                    installments: resolvedInstallments,
                    grossAmountCents: parseInputToCents(p.amountRaw) ?? 0,
                    hasValidAmount: parseInputToCents(p.amountRaw) !== null,
                };
            })
            .filter((p) => p.paymentMethodId && p.hasValidAmount && p.grossAmountCents > 0)
            .map(({ paymentMethodId, installments, grossAmountCents }) => ({
                paymentMethodId,
                installments,
                grossAmountCents,
            }));
        if (isSettlePartialOnly && existingOrder) {
            const existingPays = existingOrder.payments.map((p) => ({
                paymentMethodId: p.paymentMethodId ?? '',
                installments: p.installments,
                grossAmountCents: p.grossAmountCents,
            }));
            return [...existingPays, ...list];
        }
        return list;
    }, [
        eligiblePaymentMethodsById,
        existingOrder,
        fallbackEligibleMethodId,
        isSettlePartialOnly,
        methodsById,
        payments,
    ]);

    const effectivePricingMode: FinancialPricingMode = useMemo(() => {
        if (manualPricingMode !== 'auto') return manualPricingMode;
        return resolveAutoPricingModePreview(activePaymentsForPreview, methodsById);
    }, [activePaymentsForPreview, manualPricingMode, methodsById]);

    const catalogContextDeptIds = useMemo(() => {
        const deptSet = new Set<string>();
        if (appointmentDepartmentId) deptSet.add(appointmentDepartmentId);
        const prof = catalogProfessionalId
            ? professionalsById.get(catalogProfessionalId)
            : undefined;
        for (const deptId of prof?.departmentIds ?? []) {
            deptSet.add(deptId);
        }
        return [...deptSet];
    }, [appointmentDepartmentId, catalogProfessionalId, professionalsById]);

    const eligibleCatalogServices = useMemo(() => {
        const all = catalogServices ?? [];
        if (canSeeAllCatalogServices) return all;
        if (!catalogProfessionalId && catalogContextDeptIds.length === 0) return all;
        return all.filter((svc) =>
            matchesProfessionalOrDepartmentScope(svc, {
                professionalIds: catalogProfessionalId ? [catalogProfessionalId] : [],
                departmentIds: catalogContextDeptIds,
            }),
        );
    }, [canSeeAllCatalogServices, catalogContextDeptIds, catalogProfessionalId, catalogServices]);

    const effectiveAddServiceId = eligibleCatalogServices.some((s) => s.id === addServiceId)
        ? addServiceId
        : '';

    const filteredCatalogProfOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(catalogProfSearch);
        if (!needle) return [];
        return professionals
            .filter((prof) =>
                normalizeTextForSearch(`${prof.name} ${prof.subtitle ?? ''}`).includes(needle),
            )
            .map((prof) => ({
                id: prof.id,
                label: prof.name,
                sublabel: prof.subtitle ?? undefined,
            }));
    }, [catalogProfSearch, professionals]);

    const selectedCatalogProfOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!catalogProfessionalId) return null;
        const matched = professionalsById.get(catalogProfessionalId);
        if (matched) {
            return {
                id: matched.id,
                label: matched.name,
                sublabel: matched.subtitle ?? undefined,
            };
        }
        return {
            id: catalogProfessionalId,
            label: appointment?.professionalName ?? 'Profissional',
        };
    }, [appointment?.professionalName, catalogProfessionalId, professionalsById]);

    const filteredCatalogServiceOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(catalogServiceSearch);
        if (!needle) return [];
        return eligibleCatalogServices
            .filter((svc) => {
                const catLabel = CLINICAL_SERVICE_CATEGORY_LABELS[svc.category];
                return normalizeTextForSearch(`${svc.name} ${catLabel}`).includes(needle);
            })
            .map((svc) => {
                const priceCents =
                    effectivePricingMode === 'installment'
                        ? svc.installmentPriceCents
                        : svc.cashPriceCents;
                return {
                    id: svc.id,
                    label: svc.name,
                    sublabel: CLINICAL_SERVICE_CATEGORY_LABELS[svc.category],
                    badge: formatCentsToBRL(priceCents),
                };
            });
    }, [catalogServiceSearch, effectivePricingMode, eligibleCatalogServices]);

    const selectedCatalogServiceOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!effectiveAddServiceId) return null;
        const svc = catalogById.get(effectiveAddServiceId);
        if (!svc) return null;
        const priceCents =
            effectivePricingMode === 'installment' ? svc.installmentPriceCents : svc.cashPriceCents;
        return {
            id: svc.id,
            label: svc.name,
            sublabel: CLINICAL_SERVICE_CATEGORY_LABELS[svc.category],
            badge: formatCentsToBRL(priceCents),
        };
    }, [catalogById, effectiveAddServiceId, effectivePricingMode]);

    const previewItems = useMemo(
        () =>
            items.map((row) => {
                const catalog = row.serviceId ? catalogById.get(row.serviceId) : undefined;
                const resolvedCash = catalog ? catalog.cashPriceCents : row.cashPriceCents;
                const resolvedInstallment = catalog
                    ? catalog.installmentPriceCents
                    : row.installmentPriceCents;
                const manualCents = parseInputToCents(row.manualUnitPriceRaw);
                const unitPriceCents = row.serviceId
                    ? effectivePricingMode === 'installment'
                        ? resolvedInstallment
                        : resolvedCash
                    : (manualCents ?? 0);
                return {
                    serviceId: row.serviceId,
                    serviceName: row.serviceName,
                    category: row.category,
                    professionalId: row.professionalId,
                    quantity: row.quantity,
                    unitPriceCents,
                    materialCostCents: parseInputToCents(row.materialCostRaw) ?? 0,
                };
            }),
        [catalogById, effectivePricingMode, items],
    );
    const parsedDiscountCents = canDiscount ? (parseInputToCents(discountRaw) ?? 0) : 0;
    const preview = useMemo(
        () =>
            computeCheckoutPreview({
                items: previewItems,
                payments: activePaymentsForPreview,
                discountCents:
                    existingOrder && !canDiscount
                        ? existingOrder.discountCents
                        : parsedDiscountCents,
                methodsById,
                professionalsById,
            }),
        [
            activePaymentsForPreview,
            canDiscount,
            existingOrder,
            methodsById,
            parsedDiscountCents,
            previewItems,
            professionalsById,
        ],
    );
    const submittingRef = useRef(false);
    const isSubmitting =
        createMutation.isPending ||
        updateMutation.isPending ||
        addPaymentsMutation.isPending ||
        deleteMutation.isPending;

    const handleAddCatalogService = (serviceIdOverride?: string) => {
        const targetId = serviceIdOverride ?? effectiveAddServiceId;
        if (!targetId) return;
        const svc = catalogById.get(targetId);
        if (!svc) return;
        setItems((prev) => [
            ...prev,
            {
                rowKey: nextKey('item'),
                serviceId: svc.id,
                serviceName: svc.name,
                category: svc.category,
                professionalId: catalogProfessionalId,
                quantity: 1,
                cashPriceCents: svc.cashPriceCents,
                installmentPriceCents: svc.installmentPriceCents,
                manualUnitPriceRaw: centsToBrlInput(svc.cashPriceCents),
                materialCostRaw: centsToBrlInput(svc.defaultMaterialCostCents),
                materialCostNotes: '',
            },
        ]);
        setAddServiceId('');
        setCatalogServiceSearch('');
    };

    const handleAddManualItem = () => {
        setItems((prev) => [
            ...prev,
            {
                rowKey: nextKey('item'),
                serviceId: null,
                serviceName: 'Item Avulso',
                category: 'procedure',
                professionalId: catalogProfessionalId,
                quantity: 1,
                cashPriceCents: 0,
                installmentPriceCents: 0,
                manualUnitPriceRaw: centsToBrlInput(0),
                materialCostRaw: centsToBrlInput(0),
                materialCostNotes: '',
            },
        ]);
    };

    const handleAddPaymentRow = () => {
        const remaining = Math.max(0, preview.remainingCents);
        setPayments((prev) => [
            ...prev,
            {
                rowKey: nextKey('pay'),
                paymentMethodId: fallbackEligibleMethodId,
                installments: 1,
                amountRaw: remaining > 0 ? centsToBrlInput(remaining) : '',
            },
        ]);
    };

    const handleFillRemainingOnRow = (rowKey: string) => {
        const otherPaid = payments.reduce((acc, row) => {
            if (row.rowKey === rowKey) return acc;
            return acc + (parseInputToCents(row.amountRaw) ?? 0);
        }, 0);
        const existingOther =
            isSettlePartialOnly && existingOrder ? existingOrder.totalPaidCents : 0;
        const targetAmount = Math.max(0, preview.grossTotalCents - existingOther - otherPaid);
        setPayments((prev) =>
            prev.map((row) =>
                row.rowKey === rowKey
                    ? {
                          ...row,
                          amountRaw:
                              targetAmount > 0 ? centsToBrlInput(targetAmount) : centsToBrlInput(0),
                      }
                    : row,
            ),
        );
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (submittingRef.current || isSubmitting) return;
        submittingRef.current = true;
        try {
            setFormError(null);
            if (isSettlePartialOnly && existingOrder) {
                const addedPayments = payments
                    .filter((p) => p.amountRaw.trim() !== '')
                    .map((p) => {
                        const resolvedMethodId = eligiblePaymentMethodsById.has(p.paymentMethodId)
                            ? p.paymentMethodId
                            : fallbackEligibleMethodId;
                        const method = methodsById.get(resolvedMethodId);
                        return {
                            paymentMethodId: resolvedMethodId,
                            installments: method?.supportsInstallments
                                ? Math.min(p.installments, method.maxInstallments)
                                : 1,
                            grossAmountCents: parseInputToCents(p.amountRaw) ?? 0,
                        };
                    })
                    .filter((p) => p.paymentMethodId && p.grossAmountCents > 0);
                if (addedPayments.length === 0) {
                    setActiveTab('payments');
                    setFormError('Informe ao menos um pagamento válido maior que R$ 0,00.');
                    return;
                }
                if (preview.overpaid) {
                    setActiveTab('payments');
                    setFormError('A soma dos pagamentos ultrapassa o valor total da comanda.');
                    return;
                }
                try {
                    await addPaymentsMutation.mutateAsync({
                        orderId: existingOrder.id,
                        payload: {
                            payments: addedPayments,
                            expectedUpdatedAt: existingOrder.updatedAt,
                        },
                    });
                    addToast({
                        variant: 'success',
                        title: 'Pagamento registrado',
                        description: 'O recebimento foi adicionado à comanda.',
                    });
                    onClose();
                } catch (err) {
                    setFormError(getApiErrorMessage(err));
                }
                return;
            }
            if (!isFullEditable) return;
            const resolvedPatientId = appointment
                ? appointment.patientId
                : (selectedPatient?.id ?? null);
            const resolvedPatientName = appointment
                ? appointment.patientName
                : (selectedPatient?.displayName ?? standalonePatientName.trim());
            if (!existingOrder && !resolvedPatientId && resolvedPatientName.length < 2) {
                setActiveTab('items');
                setFormError(
                    'Selecione um paciente cadastrado ou informe o nome do pagador (mínimo 2 caracteres).',
                );
                return;
            }
            if (items.length === 0) {
                setActiveTab('items');
                setFormError('Adicione ao menos um serviço ou item à comanda.');
                return;
            }
            const resolvedItemsPayload = [];
            for (let i = 0; i < items.length; i++) {
                const row = items[i];
                const calcItem = previewItems[i];
                if (!row.serviceName.trim() || row.serviceName.trim().length < 2) {
                    setActiveTab('items');
                    setFormError('Todo item deve possuir descrição com ao menos 2 caracteres.');
                    return;
                }
                if (!row.professionalId) {
                    setActiveTab('items');
                    setFormError(`Selecione o profissional executor para "${row.serviceName}".`);
                    return;
                }
                const materialCents =
                    row.materialCostRaw.trim() === '' ? 0 : parseInputToCents(row.materialCostRaw);
                if (materialCents === null) {
                    setActiveTab('items');
                    setFormError(`Custo de material inválido em "${row.serviceName}".`);
                    return;
                }
                const unitCents = row.serviceId
                    ? calcItem.unitPriceCents
                    : parseInputToCents(row.manualUnitPriceRaw);
                if (unitCents === null) {
                    setActiveTab('items');
                    setFormError(`Valor unitário inválido em "${row.serviceName}".`);
                    return;
                }
                resolvedItemsPayload.push({
                    serviceId: row.serviceId,
                    serviceName: row.serviceName.trim(),
                    category: row.category,
                    professionalId: row.professionalId,
                    quantity: row.quantity,
                    unitPriceCents: row.serviceId ? undefined : unitCents,
                    materialCostCents: materialCents,
                    materialCostNotes: row.materialCostNotes.trim() || null,
                });
            }
            const resolvedPaymentsPayload = [];
            for (const pay of payments) {
                if (pay.amountRaw.trim() === '') continue;
                const grossCents = parseInputToCents(pay.amountRaw);
                if (grossCents === null || grossCents <= 0) {
                    setActiveTab('payments');
                    setFormError(
                        'Todos os pagamentos informados devem ter valor maior que R$ 0,00.',
                    );
                    return;
                }
                const resolvedMethodId = eligiblePaymentMethodsById.has(pay.paymentMethodId)
                    ? pay.paymentMethodId
                    : fallbackEligibleMethodId;
                if (!resolvedMethodId) {
                    setActiveTab('payments');
                    setFormError('Selecione o meio de pagamento para todas as linhas preenchidas.');
                    return;
                }
                const resolvedMethod = methodsById.get(resolvedMethodId);
                resolvedPaymentsPayload.push({
                    paymentMethodId: resolvedMethodId,
                    installments: resolvedMethod?.supportsInstallments
                        ? Math.min(pay.installments, resolvedMethod.maxInstallments)
                        : 1,
                    grossAmountCents: grossCents,
                });
            }
            if (preview.overpaid) {
                setActiveTab('payments');
                setFormError('A soma dos pagamentos ultrapassa o valor total líquido da conta.');
                return;
            }
            try {
                const occurredAtIso = fromLocalDateTimeInputValue(occurredAtLocal);
                let savedOrder: ApiFinancialOrder | null = null;
                if (existingOrder) {
                    savedOrder = await updateMutation.mutateAsync({
                        orderId: existingOrder.id,
                        payload: {
                            billingType,
                            pricingMode: effectivePricingMode,
                            discountCents: canDiscount
                                ? parsedDiscountCents
                                : existingOrder.discountCents,
                            occurredAt: occurredAtIso,
                            notes: notes.trim() || null,
                            items: resolvedItemsPayload,
                            payments: resolvedPaymentsPayload,
                            expectedUpdatedAt: existingOrder.updatedAt,
                        },
                    });
                    addToast({
                        variant: 'success',
                        title: 'Lançamento atualizado',
                        description: 'Os valores e repasses foram recalculados e salvos.',
                    });
                } else {
                    savedOrder = await createMutation.mutateAsync({
                        appointmentId: appointment?.id ?? null,
                        patientId: resolvedPatientId,
                        patientName: resolvedPatientName || null,
                        billingType,
                        pricingMode: manualPricingMode === 'auto' ? undefined : manualPricingMode,
                        discountCents: canDiscount ? parsedDiscountCents : 0,
                        occurredAt: occurredAtIso,
                        notes: notes.trim() || null,
                        items: resolvedItemsPayload,
                        payments: resolvedPaymentsPayload,
                    });
                    addToast({
                        variant: 'success',
                        title:
                            preview.status === 'paid'
                                ? 'Pagamento registrado'
                                : 'Comanda financeira criada',
                        description: `${formatCentsToBRL(preview.totalPaidCents)} de ${formatCentsToBRL(preview.grossTotalCents)}.`,
                    });
                }
                if (savedOrder) {
                    onCreated?.(savedOrder);
                }
                onClose();
            } catch (err) {
                setFormError(getApiErrorMessage(err));
            }
        } finally {
            submittingRef.current = false;
        }
    };

    const handleConfirmDelete = async () => {
        if (!existingOrder) return;
        try {
            await deleteMutation.mutateAsync({
                orderId: existingOrder.id,
                appointmentId: existingOrder.appointmentId,
                patientId: existingOrder.patientId,
            });
            addToast({
                variant: 'success',
                title: 'Lançamento excluído',
                description: 'A comanda financeira foi removida.',
            });
            setConfirmDeleteOpen(false);
            onClose();
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o lançamento',
                description: getApiErrorMessage(err),
            });
        }
    };

    const filledPaymentsCount = payments.filter(
        (p) => (parseInputToCents(p.amountRaw) ?? 0) > 0,
    ).length;

    return (
        <>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {hasClosedPayout && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                        <Lock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            Este lançamento possui itens vinculados a um{' '}
                            <strong>lote de repasse fechado</strong> e está bloqueado para edição ou
                            exclusão até o estorno do repasse.
                        </span>
                    </div>
                )}
                {formError && (
                    <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                        {formError}
                    </div>
                )}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-3">
                    {isStandaloneCreate ? (
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Paciente / Pagador (avulso)
                                </span>
                                <span
                                    className={cn(
                                        'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                                        FINANCIAL_ORDER_STATUS_BADGE_CLASSES[preview.status],
                                    )}
                                >
                                    {FINANCIAL_ORDER_STATUS_LABELS[preview.status]}
                                </span>
                            </div>
                            <AsyncSearchCombobox
                                ariaLabel="Paciente ou pagador avulso"
                                disabled={false}
                                disableDropdown={!canSearchPatients}
                                minSearchLength={1}
                                loading={
                                    canSearchPatients &&
                                    (isSearchingPatients ||
                                        (standalonePatientName.trim().length >= 1 &&
                                            standalonePatientName.trim() !== debouncedPatientQuery))
                                }
                                searchValue={standalonePatientName}
                                onSearchChange={setStandalonePatientName}
                                selectedOption={
                                    selectedPatient
                                        ? {
                                              id: selectedPatient.id,
                                              label: selectedPatient.displayName,
                                              sublabel:
                                                  selectedPatient.coverageType === 'convenio'
                                                      ? 'Convênio'
                                                      : 'Particular',
                                          }
                                        : null
                                }
                                onSelect={(option) => {
                                    if (!option) {
                                        setSelectedPatient(null);
                                        return;
                                    }
                                    const found = (patientsSearchData?.patients ?? []).find(
                                        (p: ApiPatientListItem) => p.id === option.id,
                                    );
                                    if (found) {
                                        setSelectedPatient({
                                            id: found.id,
                                            displayName: getPatientDisplayName(found),
                                            coverageType: found.coverageType,
                                        });
                                        setBillingType(
                                            found.coverageType === 'convenio'
                                                ? 'insurance'
                                                : 'private',
                                        );
                                        setStandalonePatientName('');
                                    }
                                }}
                                options={(patientsSearchData?.patients ?? []).map(
                                    (patientItem: ApiPatientListItem) => ({
                                        id: patientItem.id,
                                        label: getPatientDisplayName(patientItem),
                                        badge:
                                            patientItem.coverageType === 'convenio'
                                                ? patientItem.insuranceName || 'Convênio'
                                                : 'Particular',
                                    }),
                                )}
                                placeholder={
                                    canSearchPatients
                                        ? 'Buscar paciente cadastrado ou digitar nome avulso...'
                                        : 'Nome do paciente ou pagador avulso...'
                                }
                                emptyMessage="Nenhum paciente cadastrado — será lançado como pagador avulso."
                                icon={<UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                            />
                        </div>
                    ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {existingOrder?.patientName ??
                                        appointment?.patientName ??
                                        'Paciente'}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {appointment
                                        ? `Atendimento em ${appointment.date.split('-').reverse().join('/')} às ${appointment.startTime}`
                                        : 'Lançamento financeiro avulso'}
                                </p>
                            </div>
                            <span
                                className={cn(
                                    'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                                    FINANCIAL_ORDER_STATUS_BADGE_CLASSES[preview.status],
                                )}
                            >
                                {FINANCIAL_ORDER_STATUS_LABELS[preview.status]}
                            </span>
                        </div>
                    )}
                    <div className="grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
                        <div>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                Total da conta
                            </span>
                            <strong className="font-mono text-sm text-slate-950 dark:text-white">
                                {formatCentsToBRL(preview.grossTotalCents)}
                            </strong>
                        </div>
                        <div>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                Total pago
                            </span>
                            <strong className="font-mono text-sm text-emerald-700 dark:text-emerald-300">
                                {formatCentsToBRL(preview.totalPaidCents)}
                            </strong>
                        </div>
                        <div>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                {preview.overpaid ? 'Excedente' : 'Saldo em aberto'}
                            </span>
                            <strong
                                className={cn(
                                    'font-mono text-sm',
                                    preview.overpaid
                                        ? 'text-red-600 dark:text-red-400'
                                        : preview.remainingCents > 0
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : 'text-slate-700 dark:text-slate-300',
                                )}
                            >
                                {formatCentsToBRL(Math.abs(preview.remainingCents))}
                            </strong>
                        </div>
                    </div>
                </div>
                <nav
                    role="tablist"
                    aria-label="Seções da comanda financeira"
                    className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'items'}
                        onClick={() => setActiveTab('items')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'items'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Itens e Serviços</span>
                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {items.length}
                        </span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'payments'}
                        onClick={() => setActiveTab('payments')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'payments'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pagamentos</span>
                        {filledPaymentsCount > 0 && (
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                                {filledPaymentsCount}
                            </span>
                        )}
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'summary'}
                        onClick={() => setActiveTab('summary')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            activeTab === 'summary'
                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                        )}
                    >
                        <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Resumo e Repasse</span>
                    </button>
                </nav>
                <div role="tabpanel" className={cn('space-y-4', activeTab !== 'items' && 'hidden')}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-slate-950/30">
                        <Input
                            id="checkout-occurred-at"
                            label="Data / competência"
                            type="datetime-local"
                            disabled={!isFullEditable}
                            value={occurredAtLocal}
                            onChange={(e) => setOccurredAtLocal(e.target.value)}
                        />
                        <Select
                            id="checkout-billing-type"
                            label="Faturamento"
                            disabled={!isFullEditable}
                            value={billingType}
                            onChange={(e) => setBillingType(e.target.value as FinancialBillingType)}
                        >
                            <option value="private">Particular</option>
                            <option value="insurance">Convênio</option>
                        </Select>
                        <Select
                            id="checkout-pricing-mode"
                            label="Tabela de preço"
                            disabled={!isFullEditable}
                            value={manualPricingMode}
                            onChange={(e) =>
                                setManualPricingMode(
                                    e.target.value as FinancialPricingMode | 'auto',
                                )
                            }
                        >
                            <option value="auto">
                                Automática (
                                {effectivePricingMode === 'installment' ? 'A prazo' : 'À vista'})
                            </option>
                            <option value="cash">Forçar tabela à vista</option>
                            <option value="installment">Forçar tabela a prazo</option>
                        </Select>
                        <Input
                            id="checkout-discount"
                            label="Desconto (R$)"
                            inputMode="numeric"
                            placeholder="R$ 0,00"
                            disabled={!isFullEditable || !canDiscount}
                            helperText={
                                !canDiscount ? 'Requer permissão financial:discount' : undefined
                            }
                            value={discountRaw}
                            onChange={(e) =>
                                setDiscountRaw((prev) =>
                                    formatBrlCurrencyMask(e.target.value, prev),
                                )
                            }
                        />
                    </div>
                    <section className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Serviços e custos de material
                            </h3>
                            {isFullEditable && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={handleAddManualItem}
                                >
                                    Item avulso
                                </Button>
                            )}
                        </div>
                        {isFullEditable && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                                <AsyncSearchCombobox
                                    label="Profissional do serviço"
                                    minSearchLength={1}
                                    searchValue={catalogProfSearch}
                                    onSearchChange={setCatalogProfSearch}
                                    selectedOption={selectedCatalogProfOption}
                                    onSelect={(option) => {
                                        setCatalogProfessionalId(option?.id ?? '');
                                        setAddServiceId('');
                                        setCatalogServiceSearch('');
                                    }}
                                    options={filteredCatalogProfOptions}
                                    placeholder="Digite o nome do profissional..."
                                    emptyMessage="Nenhum profissional encontrado."
                                    icon={
                                        <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                />
                                <AsyncSearchCombobox
                                    label="Adicionar serviço do catálogo"
                                    minSearchLength={1}
                                    searchValue={catalogServiceSearch}
                                    onSearchChange={setCatalogServiceSearch}
                                    selectedOption={selectedCatalogServiceOption}
                                    onSelect={(option) => {
                                        if (!option) {
                                            setAddServiceId('');
                                            return;
                                        }
                                        setAddServiceId(option.id);
                                        handleAddCatalogService(option.id);
                                    }}
                                    options={filteredCatalogServiceOptions}
                                    placeholder="Digite o nome ou categoria do serviço..."
                                    emptyMessage={
                                        eligibleCatalogServices.length === 0
                                            ? 'Nenhum serviço disponível para este profissional'
                                            : 'Nenhum serviço encontrado.'
                                    }
                                    icon={
                                        <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                />
                            </div>
                        )}
                        {items.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                                Nenhum serviço adicionado à comanda. Selecione no catálogo acima ou
                                adicione um item avulso.
                            </p>
                        ) : (
                            <div className="space-y-2.5">
                                {items.map((row, idx) => {
                                    const calcItem = preview.items[idx];
                                    const unitCents = previewItems[idx]?.unitPriceCents ?? 0;
                                    return (
                                        <div
                                            key={row.rowKey}
                                            className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex-1 min-w-0">
                                                    {row.serviceId || !isFullEditable ? (
                                                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                                            {row.serviceName}
                                                        </div>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            aria-label="Descrição do item avulso"
                                                            value={row.serviceName}
                                                            onChange={(e) =>
                                                                setItems((prev) =>
                                                                    prev.map((item) =>
                                                                        item.rowKey === row.rowKey
                                                                            ? {
                                                                                  ...item,
                                                                                  serviceName:
                                                                                      e.target
                                                                                          .value,
                                                                              }
                                                                            : item,
                                                                    ),
                                                                )
                                                            }
                                                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                                        />
                                                    )}
                                                    {calcItem && (
                                                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                            Repasse (
                                                            {formatBpsToPercent(
                                                                calcItem.professionalPercentageBps,
                                                            )}{' '}
                                                            sobre{' '}
                                                            {calcItem.commissionBase === 'net'
                                                                ? 'líquido'
                                                                : 'bruto'}
                                                            ):{' '}
                                                            <strong className="font-mono text-slate-700 dark:text-slate-200">
                                                                {formatCentsToBRL(
                                                                    calcItem.professionalAmountCents,
                                                                )}
                                                            </strong>{' '}
                                                            · Clínica:{' '}
                                                            <strong className="font-mono text-slate-700 dark:text-slate-200">
                                                                {formatCentsToBRL(
                                                                    calcItem.clinicAmountCents,
                                                                )}
                                                            </strong>
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                                                        {formatCentsToBRL(unitCents * row.quantity)}
                                                    </span>
                                                    {isFullEditable && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            aria-label={`Remover ${row.serviceName}`}
                                                            className="text-red-600 hover:bg-red-50 dark:text-red-400"
                                                            onClick={() =>
                                                                setItems((prev) =>
                                                                    prev.filter(
                                                                        (i) =>
                                                                            i.rowKey !== row.rowKey,
                                                                    ),
                                                                )
                                                            }
                                                        >
                                                            <Trash2
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-start">
                                                <ItemProfessionalCombobox
                                                    professionals={professionals}
                                                    selectedId={row.professionalId}
                                                    fallbackName={
                                                        appointment?.professionalName ??
                                                        'Profissional'
                                                    }
                                                    disabled={!isFullEditable}
                                                    onSelect={(nextProfessionalId) =>
                                                        setItems((prev) =>
                                                            prev.map((item) =>
                                                                item.rowKey === row.rowKey
                                                                    ? {
                                                                          ...item,
                                                                          professionalId:
                                                                              nextProfessionalId,
                                                                      }
                                                                    : item,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Input
                                                    id={`item-qty-${row.rowKey}`}
                                                    label="Qtd"
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    disabled={!isFullEditable}
                                                    value={String(row.quantity)}
                                                    onChange={(e) => {
                                                        const parsed = Math.max(
                                                            1,
                                                            Math.min(
                                                                100,
                                                                Math.trunc(
                                                                    Number(e.target.value) || 1,
                                                                ),
                                                            ),
                                                        );
                                                        setItems((prev) =>
                                                            prev.map((item) =>
                                                                item.rowKey === row.rowKey
                                                                    ? { ...item, quantity: parsed }
                                                                    : item,
                                                            ),
                                                        );
                                                    }}
                                                />
                                                {!row.serviceId && isFullEditable ? (
                                                    <Input
                                                        id={`item-unit-${row.rowKey}`}
                                                        label="Valor unit. (R$)"
                                                        inputMode="numeric"
                                                        placeholder="R$ 0,00"
                                                        value={row.manualUnitPriceRaw}
                                                        onChange={(e) =>
                                                            setItems((prev) =>
                                                                prev.map((item) =>
                                                                    item.rowKey === row.rowKey
                                                                        ? {
                                                                              ...item,
                                                                              manualUnitPriceRaw:
                                                                                  formatBrlCurrencyMask(
                                                                                      e.target
                                                                                          .value,
                                                                                      item.manualUnitPriceRaw,
                                                                                  ),
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                    />
                                                ) : (
                                                    <Input
                                                        id={`item-mat-${row.rowKey}`}
                                                        label="Material / Lab (R$)"
                                                        inputMode="numeric"
                                                        placeholder="R$ 0,00"
                                                        disabled={!isFullEditable}
                                                        value={row.materialCostRaw}
                                                        onChange={(e) =>
                                                            setItems((prev) =>
                                                                prev.map((item) =>
                                                                    item.rowKey === row.rowKey
                                                                        ? {
                                                                              ...item,
                                                                              materialCostRaw:
                                                                                  formatBrlCurrencyMask(
                                                                                      e.target
                                                                                          .value,
                                                                                      item.materialCostRaw,
                                                                                  ),
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                    />
                                                )}
                                                {row.serviceId || !isFullEditable ? (
                                                    <Input
                                                        id={`item-mat-note-${row.rowKey}`}
                                                        label="Obs. material"
                                                        maxLength={200}
                                                        placeholder="Opcional"
                                                        disabled={!isFullEditable}
                                                        value={row.materialCostNotes}
                                                        onChange={(e) =>
                                                            setItems((prev) =>
                                                                prev.map((item) =>
                                                                    item.rowKey === row.rowKey
                                                                        ? {
                                                                              ...item,
                                                                              materialCostNotes:
                                                                                  e.target.value,
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                    />
                                                ) : (
                                                    <Input
                                                        id={`item-mat-${row.rowKey}`}
                                                        label="Material / Lab (R$)"
                                                        inputMode="numeric"
                                                        placeholder="R$ 0,00"
                                                        value={row.materialCostRaw}
                                                        onChange={(e) =>
                                                            setItems((prev) =>
                                                                prev.map((item) =>
                                                                    item.rowKey === row.rowKey
                                                                        ? {
                                                                              ...item,
                                                                              materialCostRaw:
                                                                                  formatBrlCurrencyMask(
                                                                                      e.target
                                                                                          .value,
                                                                                      item.materialCostRaw,
                                                                                  ),
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                    />
                                                )}
                                            </div>
                                            {calcItem?.exceedsNetByMaterial && (
                                                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Custo de material superior ao líquido do item
                                                    (repasse zerado pelo piso).
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
                <div
                    role="tabpanel"
                    className={cn('space-y-4', activeTab !== 'payments' && 'hidden')}
                >
                    <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                {isSettlePartialOnly
                                    ? 'Registrar novo(s) pagamento(s)'
                                    : 'Formas de pagamento'}
                            </h3>
                            {(isFullEditable || isSettlePartialOnly) && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={
                                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={handleAddPaymentRow}
                                >
                                    Adicionar pagamento
                                </Button>
                            )}
                        </div>
                        {isSettlePartialOnly &&
                            existingOrder &&
                            existingOrder.payments.length > 0 && (
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950/40">
                                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                                        Pagamentos já registrados (
                                        {formatCentsToBRL(existingOrder.totalPaidCents)})
                                    </p>
                                    {existingOrder.payments.map((p) => (
                                        <div
                                            key={p.id}
                                            className="flex justify-between text-slate-600 dark:text-slate-400"
                                        >
                                            <span>
                                                {p.paymentMethodName} ({p.installments}x)
                                            </span>
                                            <span className="font-mono">
                                                {formatCentsToBRL(p.grossAmountCents)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        {payments.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                                Nenhum pagamento adicionado — a comanda será salva como Pendente.
                            </p>
                        ) : (
                            <div className="space-y-2.5">
                                {payments.map((row) => {
                                    const resolvedMethodId = eligiblePaymentMethodsById.has(
                                        row.paymentMethodId,
                                    )
                                        ? row.paymentMethodId
                                        : fallbackEligibleMethodId;
                                    const method = methodsById.get(resolvedMethodId);
                                    const maxInst = method?.supportsInstallments
                                        ? method.maxInstallments
                                        : 1;
                                    const resolvedInstallments = method?.supportsInstallments
                                        ? Math.min(row.installments, maxInst)
                                        : 1;
                                    const feeEntry = method?.fees.find(
                                        (f) => f.installments === resolvedInstallments,
                                    );
                                    const feeBps = feeEntry
                                        ? feeEntry.feeBps
                                        : (method?.defaultFeeBps ?? 0);
                                    const grossCents = parseInputToCents(row.amountRaw) ?? 0;
                                    const feeCents = Math.round((grossCents * feeBps) / 10000);
                                    return (
                                        <div
                                            key={row.rowKey}
                                            className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px_180px_auto] gap-2.5 items-end rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-800 dark:bg-slate-950/30"
                                        >
                                            <Select
                                                id={`pay-method-${row.rowKey}`}
                                                label="Meio de pagamento"
                                                disabled={!isFullEditable && !isSettlePartialOnly}
                                                value={resolvedMethodId}
                                                onChange={(e) => {
                                                    const nextMethod = methodsById.get(
                                                        e.target.value,
                                                    );
                                                    setPayments((prev) =>
                                                        prev.map((p) =>
                                                            p.rowKey === row.rowKey
                                                                ? {
                                                                      ...p,
                                                                      paymentMethodId:
                                                                          e.target.value,
                                                                      installments:
                                                                          nextMethod?.supportsInstallments
                                                                              ? Math.min(
                                                                                    p.installments,
                                                                                    nextMethod.maxInstallments,
                                                                                )
                                                                              : 1,
                                                                  }
                                                                : p,
                                                        ),
                                                    );
                                                }}
                                            >
                                                {eligiblePaymentMethods.length === 0 && (
                                                    <option value="">
                                                        Nenhum meio de pagamento vinculado
                                                    </option>
                                                )}
                                                {eligiblePaymentMethods.map((m) => (
                                                    <option key={m.id} value={m.id}>
                                                        {m.name}
                                                    </option>
                                                ))}
                                            </Select>
                                            <Select
                                                id={`pay-inst-${row.rowKey}`}
                                                label="Parcelas"
                                                disabled={
                                                    (!isFullEditable && !isSettlePartialOnly) ||
                                                    !method?.supportsInstallments
                                                }
                                                value={String(resolvedInstallments)}
                                                onChange={(e) => {
                                                    const inst = Number(e.target.value) || 1;
                                                    setPayments((prev) =>
                                                        prev.map((p) =>
                                                            p.rowKey === row.rowKey
                                                                ? { ...p, installments: inst }
                                                                : p,
                                                        ),
                                                    );
                                                }}
                                            >
                                                {Array.from(
                                                    { length: maxInst },
                                                    (_, idx) => idx + 1,
                                                ).map((inst) => (
                                                    <option key={inst} value={inst}>
                                                        {inst}x
                                                    </option>
                                                ))}
                                            </Select>
                                            <Input
                                                id={`pay-amt-${row.rowKey}`}
                                                label="Valor (R$)"
                                                inputMode="numeric"
                                                placeholder="R$ 0,00"
                                                disabled={!isFullEditable && !isSettlePartialOnly}
                                                value={row.amountRaw}
                                                onChange={(e) =>
                                                    setPayments((prev) =>
                                                        prev.map((p) =>
                                                            p.rowKey === row.rowKey
                                                                ? {
                                                                      ...p,
                                                                      amountRaw:
                                                                          formatBrlCurrencyMask(
                                                                              e.target.value,
                                                                              p.amountRaw,
                                                                          ),
                                                                  }
                                                                : p,
                                                        ),
                                                    )
                                                }
                                                labelAction={
                                                    (isFullEditable || isSettlePartialOnly) &&
                                                    preview.remainingCents > 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleFillRemainingOnRow(row.rowKey)
                                                            }
                                                            className="text-[11px] font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 cursor-pointer"
                                                        >
                                                            Restante
                                                        </button>
                                                    ) : undefined
                                                }
                                                helperText={
                                                    feeCents > 0
                                                        ? `Taxa ${formatBpsToPercent(feeBps)}: ${formatCentsToBRL(feeCents)}`
                                                        : undefined
                                                }
                                            />
                                            {(isFullEditable || isSettlePartialOnly) && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    aria-label="Remover pagamento"
                                                    className="text-red-600 hover:bg-red-50 dark:text-red-400"
                                                    onClick={() =>
                                                        setPayments((prev) =>
                                                            prev.filter(
                                                                (p) => p.rowKey !== row.rowKey,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    <Trash2
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </Button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                    <Textarea
                        id="checkout-notes"
                        label="Observações financeiras"
                        rows={3}
                        maxLength={500}
                        disabled={!isFullEditable}
                        placeholder="Observações sobre negociação, comprovante ou material..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </div>
                <div
                    role="tabpanel"
                    className={cn('space-y-4', activeTab !== 'summary' && 'hidden')}
                >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <span className="block text-[11px] text-slate-500">
                                Subtotal (
                                {effectivePricingMode === 'installment' ? 'a prazo' : 'à vista'})
                            </span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-900 dark:text-white">
                                {formatCentsToBRL(preview.subtotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <span className="block text-[11px] text-slate-500">Desconto</span>
                            <strong className="mt-0.5 block font-mono text-sm text-amber-700 dark:text-amber-300">
                                - {formatCentsToBRL(preview.discountCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <span className="block text-[11px] text-slate-500">
                                Taxas operadora
                            </span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-800 dark:text-slate-200">
                                - {formatCentsToBRL(preview.totalFeeCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                            <span className="block text-[11px] text-slate-500">
                                Materiais / Lab
                            </span>
                            <strong className="mt-0.5 block font-mono text-sm text-slate-800 dark:text-slate-200">
                                - {formatCentsToBRL(preview.totalMaterialCostCents)}
                            </strong>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 dark:border-sky-800/70 dark:bg-sky-950/30">
                            <span className="block text-sky-800 dark:text-sky-300">
                                Repasse total dos profissionais
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-sky-950 dark:text-sky-100">
                                {formatCentsToBRL(preview.professionalTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                            <span className="block text-emerald-800 dark:text-emerald-300">
                                Resultado líquido da clínica
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-emerald-950 dark:text-emerald-100">
                                {formatCentsToBRL(preview.clinicTotalCents)}
                            </strong>
                        </div>
                    </div>
                    {preview.items.length > 0 && (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 dark:bg-slate-950 dark:border-slate-800">
                                    <tr>
                                        <th className="py-2 px-3">Item / Profissional</th>
                                        <th className="py-2 px-3 text-right">Bruto</th>
                                        <th className="py-2 px-3 text-right">Taxa</th>
                                        <th className="py-2 px-3 text-right">Material</th>
                                        <th className="py-2 px-3 text-right">Repasse</th>
                                        <th className="py-2 px-3 text-right">Clínica</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                    {preview.items.map((calc, idx) => {
                                        const draftRow = items[idx];
                                        const prof = draftRow?.professionalId
                                            ? professionalsById.get(draftRow.professionalId)
                                            : undefined;
                                        return (
                                            <tr key={draftRow?.rowKey ?? idx}>
                                                <td className="py-2 px-3">
                                                    <div className="font-medium text-slate-900 dark:text-white">
                                                        {draftRow?.quantity ?? 1}x{' '}
                                                        {draftRow?.serviceName}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500">
                                                        {prof?.name ?? 'Profissional'} ·{' '}
                                                        {formatBpsToPercent(
                                                            calc.professionalPercentageBps,
                                                        )}{' '}
                                                        (
                                                        {calc.commissionBase === 'net'
                                                            ? 'Líq.'
                                                            : 'Bruto'}
                                                        )
                                                    </div>
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono">
                                                    {formatCentsToBRL(calc.grossAmountCents)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono text-slate-500">
                                                    {formatCentsToBRL(calc.allocatedFeeCents)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono text-slate-500">
                                                    {formatCentsToBRL(calc.materialCostCents)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono font-semibold text-sky-700 dark:text-sky-300">
                                                    {formatCentsToBRL(calc.professionalAmountCents)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                                                    {formatCentsToBRL(calc.clinicAmountCents)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    {existingOrder && canDelete && !hasClosedPayout ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSubmitting}
                            className="text-red-600 hover:bg-red-50 dark:text-red-400"
                            leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setConfirmDeleteOpen(true)}
                        >
                            Excluir lançamento
                        </Button>
                    ) : (
                        <span />
                    )}
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            disabled={isSubmitting}
                            onClick={onClose}
                        >
                            {isFullEditable || isSettlePartialOnly ? 'Cancelar' : 'Fechar'}
                        </Button>
                        {(isFullEditable || isSettlePartialOnly) && (
                            <Button
                                type="submit"
                                variant="primary"
                                loading={isSubmitting}
                                disabled={preview.overpaid || items.length === 0}
                                leftIcon={<Wallet className="h-4 w-4" aria-hidden="true" />}
                            >
                                {existingOrder
                                    ? isSettlePartialOnly
                                        ? 'Registrar pagamento'
                                        : 'Salvar alterações'
                                    : preview.status === 'paid'
                                      ? 'Confirmar recebimento'
                                      : 'Salvar comanda'}
                            </Button>
                        )}
                    </div>
                </div>
            </form>
            <ConfirmDialog
                open={confirmDeleteOpen}
                onClose={() => setConfirmDeleteOpen(false)}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir lançamento financeiro?"
                description="Esta ação remove a comanda financeira e seus pagamentos, mantendo o registro na auditoria LGPD."
                confirmLabel="Excluir lançamento"
                cancelLabel="Voltar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </>
    );
}

export function FinancialCheckoutModal(props: FinancialCheckoutModalProps) {
    const { open, onClose, appointment = null, plannedServices = [], existingOrder } = props;
    const initialServiceKey = (props.initialServices ?? [])
        .map((service) => `${service.serviceId}:${service.quantity}`)
        .join('|');
    const modalKey = `${existingOrder?.id ?? 'new'}:${existingOrder?.updatedAt ?? ''}:${appointment?.id ?? 'standalone'}:${plannedServices.length}:${props.initialPatient?.id ?? ''}:${props.initialProfessionalId ?? ''}:${initialServiceKey}`;
    return (
        <Modal
            open={open}
            onClose={onClose}
            size="2xl"
            title={existingOrder ? 'Comanda Financeira' : 'Recebimento / Lançar Pagamento'}
            description="Organize itens, formas de pagamento, deduções de material e conferência do repasse."
        >
            {open && (
                <FinancialCheckoutContent
                    key={modalKey}
                    onClose={onClose}
                    appointment={appointment}
                    plannedServices={plannedServices}
                    existingOrder={existingOrder}
                    defaultBillingType={props.defaultBillingType}
                    initialPatient={props.initialPatient}
                    initialProfessionalId={props.initialProfessionalId}
                    initialServices={props.initialServices}
                    initialTab={props.initialTab}
                    onCreated={props.onCreated}
                />
            )}
        </Modal>
    );
}
