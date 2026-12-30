import type {
    ApiAppointmentService,
    ApiClinicalService,
    ApiFinancialOrder,
} from '@/features/financial/types';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatCentsToBRL,
} from '@/features/financial/utils/money';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { ClipboardList, CreditCard, Loader2, Trash2, Wallet } from 'lucide-react';

interface AppointmentFinancialTabProps {
    isLoadingFinancial: boolean;
    activeOrder: ApiFinancialOrder | null;
    plannedServices: readonly ApiAppointmentService[];
    plannedCashTotalCents: number;
    plannedInstallmentTotalCents: number;
    canReadFinancial: boolean;
    canCreateOrder: boolean;
    canUpdate: boolean;
    isMutatingServices: boolean;
    quickCatalogServices: readonly ApiClinicalService[];
    quickServiceSearch: string;
    onQuickServiceSearchChange: (value: string) => void;
    filteredQuickServiceOptions: AsyncSearchComboboxOption[];
    onQuickAddServiceById: (serviceId: string) => void;
    onQuickRemoveService: (plannedServiceId: string) => void;
    onOpenCheckout: () => void;
}

export function AppointmentFinancialTab({
    isLoadingFinancial,
    activeOrder,
    plannedServices,
    plannedCashTotalCents,
    plannedInstallmentTotalCents,
    canReadFinancial,
    canCreateOrder,
    canUpdate,
    isMutatingServices,
    quickCatalogServices,
    quickServiceSearch,
    onQuickServiceSearchChange,
    filteredQuickServiceOptions,
    onQuickAddServiceById,
    onQuickRemoveService,
    onOpenCheckout,
}: AppointmentFinancialTabProps) {
    return (
        <div role="tabpanel" className="space-y-4">
            {isLoadingFinancial ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-8 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando dados financeiros...</span>
                </div>
            ) : activeOrder ? (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Total da comanda
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-slate-950 dark:text-white">
                                {formatCentsToBRL(activeOrder.grossTotalCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Total pago
                            </span>
                            <strong className="mt-0.5 block font-mono text-base text-emerald-700 dark:text-emerald-300">
                                {formatCentsToBRL(activeOrder.totalPaidCents)}
                            </strong>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Situação / Saldo
                            </span>
                            <div className="mt-1 flex items-center justify-between gap-2">
                                <span
                                    className={cn(
                                        'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                        FINANCIAL_ORDER_STATUS_BADGE_CLASSES[activeOrder.status],
                                    )}
                                >
                                    {FINANCIAL_ORDER_STATUS_LABELS[activeOrder.status]}
                                </span>
                                {activeOrder.grossTotalCents > activeOrder.totalPaidCents && (
                                    <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
                                        {formatCentsToBRL(
                                            activeOrder.grossTotalCents -
                                                activeOrder.totalPaidCents,
                                        )}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Itens faturados
                        </h4>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {activeOrder.items.map((item) => (
                                <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-3 py-2 text-slate-700 dark:text-slate-300"
                                >
                                    <div className="min-w-0">
                                        <span className="font-medium text-slate-900 dark:text-white">
                                            {item.quantity}x {item.serviceName}
                                        </span>
                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                            {item.professionalName}
                                        </span>
                                    </div>
                                    <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                                        {formatCentsToBRL(item.grossAmountCents)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                    {activeOrder.payments.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                            <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Pagamentos registrados</span>
                            </h4>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                {activeOrder.payments.map((pay) => (
                                    <div
                                        key={pay.id}
                                        className="flex items-center justify-between gap-2 py-1.5 text-slate-700 dark:text-slate-300"
                                    >
                                        <span>
                                            {pay.paymentMethodName} ({pay.installments}x)
                                        </span>
                                        <span className="font-mono font-medium text-slate-900 dark:text-white">
                                            {formatCentsToBRL(pay.grossAmountCents)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    {canReadFinancial && (
                        <Button
                            type="button"
                            variant={activeOrder.status === 'paid' ? 'secondary' : 'primary'}
                            size="md"
                            className="w-full"
                            leftIcon={<Wallet className="h-4 w-4" aria-hidden="true" />}
                            onClick={onOpenCheckout}
                        >
                            {activeOrder.status === 'paid'
                                ? 'Ver / Editar lançamento financeiro'
                                : 'Completar recebimento'}
                        </Button>
                    )}
                </>
            ) : (
                <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Serviços planejados
                            </h4>
                            {plannedServices.length > 0 && (
                                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    À vista:{' '}
                                    <strong className="text-slate-900 dark:text-white">
                                        {formatCentsToBRL(plannedCashTotalCents)}
                                    </strong>{' '}
                                    · A prazo:{' '}
                                    <strong className="text-slate-900 dark:text-white">
                                        {formatCentsToBRL(plannedInstallmentTotalCents)}
                                    </strong>
                                </span>
                            )}
                        </div>
                        {plannedServices.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-4 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
                                Nenhum serviço planejado para este agendamento.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {plannedServices.map((svc) => (
                                    <div
                                        key={svc.id}
                                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                                    >
                                        <div className="min-w-0">
                                            <span className="block truncate font-medium text-slate-900 dark:text-white">
                                                {svc.quantity}x {svc.serviceName}
                                            </span>
                                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {CLINICAL_SERVICE_CATEGORY_LABELS[svc.category]}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                                {formatCentsToBRL(
                                                    svc.cashPriceCents * svc.quantity,
                                                )}
                                            </span>
                                            {canUpdate && (
                                                <button
                                                    type="button"
                                                    disabled={isMutatingServices}
                                                    aria-label={`Remover ${svc.serviceName}`}
                                                    onClick={() => onQuickRemoveService(svc.id)}
                                                    className="p-1 text-red-600 hover:text-red-700 dark:text-red-400 cursor-pointer"
                                                >
                                                    <Trash2
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {canUpdate && quickCatalogServices.length > 0 && (
                            <div className="pt-1">
                                <AsyncSearchCombobox
                                    label="Adicionar serviço rápido"
                                    disabled={isMutatingServices}
                                    loading={isMutatingServices}
                                    minSearchLength={1}
                                    searchValue={quickServiceSearch}
                                    onSearchChange={onQuickServiceSearchChange}
                                    selectedOption={null}
                                    onSelect={(option) => {
                                        if (option) {
                                            onQuickAddServiceById(option.id);
                                        }
                                    }}
                                    options={filteredQuickServiceOptions}
                                    placeholder="Digite o nome ou categoria do serviço..."
                                    emptyMessage="Nenhum serviço encontrado."
                                    icon={
                                        <ClipboardList
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                    }
                                />
                            </div>
                        )}
                    </div>
                    {canCreateOrder && (
                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            className="w-full"
                            leftIcon={<Wallet className="h-4 w-4" aria-hidden="true" />}
                            onClick={onOpenCheckout}
                        >
                            Receber / Lançar pagamento
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
