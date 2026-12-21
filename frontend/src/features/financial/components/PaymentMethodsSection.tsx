import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useDeletePaymentMethod,
    useFinancialLinkableProfessionals,
    useFinancialServiceDepartments,
    usePaymentMethodsList,
} from '../api/financialApi';
import type { ApiPaymentMethod } from '../types';
import { PRICING_MODE_LABELS, formatBpsToPercent } from '../utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { CreditCard, Edit2, Loader2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PaymentMethodFormModal } from './PaymentMethodFormModal';

function summarizeFees(method: ApiPaymentMethod): string {
    if (!method.supportsInstallments || method.fees.length <= 1) {
        return method.defaultFeeBps === 0
            ? 'Sem taxa (0,00%)'
            : `Taxa: ${formatBpsToPercent(method.defaultFeeBps)}`;
    }
    const first = method.fees[0];
    const last = method.fees[method.fees.length - 1];
    if (!first || !last) return `${method.maxInstallments}x`;
    return `1x: ${formatBpsToPercent(first.feeBps)} · ${last.installments}x: ${formatBpsToPercent(last.feeBps)}`;
}

export function PaymentMethodsSection() {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canManage = can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE);

    const [modalOpen, setModalOpen] = useState(false);
    const [editingMethod, setEditingMethod] = useState<ApiPaymentMethod | null>(null);
    const [deletingMethod, setDeletingMethod] = useState<ApiPaymentMethod | null>(null);

    const { data: methods = [], isLoading, isError, error, refetch } = usePaymentMethodsList();
    const { data: departments = [] } = useFinancialServiceDepartments();
    const { data: professionals = [] } = useFinancialLinkableProfessionals();
    const deleteMutation = useDeletePaymentMethod();

    const handleConfirmDelete = async () => {
        if (!deletingMethod) return;
        try {
            await deleteMutation.mutateAsync(deletingMethod.id);
            addToast({
                variant: 'success',
                title: 'Meio de pagamento excluído',
                description: `${deletingMethod.name} foi removido.`,
            });
            setDeletingMethod(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir meio de pagamento',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        Meios de Pagamento e Taxas
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Configure quais meios acionam preço à vista ou a prazo e as taxas da
                        maquininha por parcela.
                    </p>
                </div>

                {canManage && (
                    <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => {
                            setEditingMethod(null);
                            setModalOpen(true);
                        }}
                    >
                        Novo meio de pagamento
                    </Button>
                )}
            </div>

            {isLoading ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando meios de pagamento...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar os meios de pagamento"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : methods.length === 0 ? (
                <EmptyState
                    icon={<CreditCard className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum meio de pagamento configurado"
                    description="Cadastre dinheiro, Pix ou cartões para habilitar recebimentos no checkout."
                />
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {methods.map((method) => (
                        <div
                            key={method.id}
                            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-4"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                                            {method.name}
                                        </h3>
                                        <span
                                            className={cn(
                                                'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                method.isActive
                                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
                                            )}
                                        >
                                            {method.isActive ? 'Ativo' : 'Inativo'}
                                        </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                        <span
                                            className={cn(
                                                'rounded-md border px-2 py-0.5 font-medium',
                                                method.pricingMode === 'installment'
                                                    ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200'
                                                    : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
                                            )}
                                        >
                                            {PRICING_MODE_LABELS[method.pricingMode]}
                                        </span>
                                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                            {method.supportsInstallments
                                                ? `Parcelado até ${method.maxInstallments}x`
                                                : 'Sem parcelamento (1x)'}
                                        </span>
                                        {method.departments.length === 0 &&
                                        method.professionals.length === 0 ? (
                                            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                Geral (toda a clínica)
                                            </span>
                                        ) : (
                                            <>
                                                {method.departments.map((dept) => (
                                                    <span
                                                        key={`pm-dept-${dept.id}`}
                                                        className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200"
                                                    >
                                                        {dept.name}
                                                    </span>
                                                ))}
                                                {method.professionals.map((prof) => (
                                                    <span
                                                        key={`pm-prof-${prof.id}`}
                                                        className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                                                    >
                                                        {prof.name}
                                                    </span>
                                                ))}
                                            </>
                                        )}
                                    </div>
                                </div>

                                {canManage && (
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            aria-label={`Editar ${method.name}`}
                                            onClick={() => {
                                                setEditingMethod(method);
                                                setModalOpen(true);
                                            }}
                                        >
                                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            aria-label={`Excluir ${method.name}`}
                                            className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                            onClick={() => setDeletingMethod(method)}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </Button>
                                    </div>
                                )}
                            </div>

                            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-slate-950/50 dark:text-slate-300">
                                <div className="font-mono tabular-nums font-medium">
                                    {summarizeFees(method)}
                                </div>
                                {method.supportsInstallments && method.fees.length > 1 && (
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {method.fees.map((fee) => (
                                            <span
                                                key={fee.installments}
                                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-mono tabular-nums dark:border-slate-800 dark:bg-slate-900"
                                            >
                                                {fee.installments}x:{' '}
                                                {formatBpsToPercent(fee.feeBps)}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <PaymentMethodFormModal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                editingMethod={editingMethod}
                departments={departments}
                professionals={professionals}
            />

            <ConfirmDialog
                open={deletingMethod !== null}
                onClose={() => setDeletingMethod(null)}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir meio de pagamento?"
                description={`Tem certeza que deseja excluir "${deletingMethod?.name ?? ''}"?`}
                confirmLabel="Excluir"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
