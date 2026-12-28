import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useFinancialOrder } from '@/features/financial/api/financialApi';
import { FinancialCheckoutModal } from '@/features/financial/components/FinancialCheckoutModal';
import type { ApiFinancialOrder } from '@/features/financial/types';
import {
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatCentsToBRL,
} from '@/features/financial/utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, ReceiptText, Wallet } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dentalFollowupsKeys, useUpdateDentalFollowupLinks } from '../api/dentalFollowupsApi';
import type { DentalFollowupDetail, DentalFollowupServiceOption } from '../types';
import { buildPlannedServiceDraft } from '../utils';

interface FollowUpFinancialTabProps {
    detail: DentalFollowupDetail;
    serviceOption: DentalFollowupServiceOption | null;
}

export function FollowUpFinancialTab({ detail, serviceOption }: FollowUpFinancialTabProps) {
    const addToast = useAppStore((s) => s.addToast);
    const queryClient = useQueryClient();
    const { can } = useMyPermissions();
    const updateLinksMutation = useUpdateDentalFollowupLinks();
    const financialOrder = detail.financialOrder;
    const canViewFinancial =
        can(PERMISSIONS.FINANCIAL_SHOW) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_CREATE) ||
        can(PERMISSIONS.FINANCIAL_UPDATE);
    const canCreateFinancial = can(PERMISSIONS.FINANCIAL_CREATE);

    const [createOpen, setCreateOpen] = useState(false);
    const [editRequested, setEditRequested] = useState(false);
    const existingOrderQuery = useFinancialOrder(
        financialOrder?.id ?? null,
        editRequested && Boolean(financialOrder?.id),
    );

    const toastedErrorUpdatedAtRef = useRef<number>(0);
    useEffect(() => {
        if (!editRequested || !existingOrderQuery.isError) return;
        if (toastedErrorUpdatedAtRef.current === existingOrderQuery.errorUpdatedAt) return;
        toastedErrorUpdatedAtRef.current = existingOrderQuery.errorUpdatedAt;
        addToast({
            variant: 'error',
            title: 'Não foi possível abrir a comanda',
            description: getApiErrorMessage(existingOrderQuery.error),
        });
    }, [
        editRequested,
        existingOrderQuery.isError,
        existingOrderQuery.error,
        existingOrderQuery.errorUpdatedAt,
        addToast,
    ]);

    const plannedServices = serviceOption ? [buildPlannedServiceDraft(serviceOption)] : null;

    const handleCreatedOrder = async (order: ApiFinancialOrder) => {
        try {
            await updateLinksMutation.mutateAsync({
                id: detail.id,
                payload: { financialOrderId: order.id },
            });
            addToast({
                variant: 'success',
                title: 'Registro financeiro vinculado',
                description: 'A comanda foi criada e associada a este serviço odontológico.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Comanda criada, mas não foi possível vinculá-la',
                description: getApiErrorMessage(error),
            });
        }
    };

    if (!canViewFinancial) {
        return (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                    Você não tem permissão para visualizar ou criar registros financeiros. Fale com
                    um administrador para liberar o acesso ao Financeiro.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/30">
                <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200"
                    aria-hidden="true"
                >
                    <Wallet className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Registro financeiro do serviço
                    </p>
                    <p className="mt-0.5">
                        Crie a comanda deste serviço já com paciente, profissional e serviço
                        pré-preenchidos. Você pode revisar valores, adicionar itens e registrar
                        pagamentos antes de salvar.
                    </p>
                </div>
            </div>

            {detail.hasFinancialOrder && !financialOrder ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>
                        Este serviço já possui um registro financeiro vinculado, mas você não tem
                        permissão para visualizá-lo. Fale com um administrador para liberar o acesso
                        ao Financeiro.
                    </p>
                </div>
            ) : financialOrder ? (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <CheckCircle2
                                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                Comanda financeira vinculada
                            </p>
                        </div>
                        <span
                            className={cn(
                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
                                FINANCIAL_ORDER_STATUS_BADGE_CLASSES[
                                    financialOrder.status as keyof typeof FINANCIAL_ORDER_STATUS_BADGE_CLASSES
                                ] ?? 'bg-slate-100 text-slate-700 ring-slate-200/70',
                            )}
                        >
                            {FINANCIAL_ORDER_STATUS_LABELS[
                                financialOrder.status as keyof typeof FINANCIAL_ORDER_STATUS_LABELS
                            ] ?? financialOrder.status}
                        </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <dt className="text-xs text-slate-500 dark:text-slate-400">
                                Total da comanda
                            </dt>
                            <dd className="font-mono text-base font-semibold text-slate-900 dark:text-white">
                                {formatCentsToBRL(financialOrder.totalCents)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-slate-500 dark:text-slate-400">
                                Total pago
                            </dt>
                            <dd className="font-mono text-base font-semibold text-emerald-700 dark:text-emerald-300">
                                {formatCentsToBRL(financialOrder.totalPaidCents)}
                            </dd>
                        </div>
                    </dl>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={existingOrderQuery.isFetching && editRequested}
                        onClick={() => {
                            if (editRequested && existingOrderQuery.isError) {
                                void existingOrderQuery.refetch();
                            } else {
                                setEditRequested(true);
                            }
                        }}
                    >
                        Abrir comanda financeira
                    </Button>
                </div>
            ) : (
                <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        <ReceiptText
                            className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                            aria-hidden="true"
                        />
                        <p>Nenhum registro financeiro foi criado para este serviço ainda.</p>
                    </div>
                    {canCreateFinancial ? (
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => setCreateOpen(true)}
                            leftIcon={<Wallet className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Criar registro financeiro
                        </Button>
                    ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Você não tem permissão para criar registros financeiros
                            (financial:create).
                        </p>
                    )}
                </div>
            )}

            <FinancialCheckoutModal
                open={createOpen}
                onClose={() => setCreateOpen(false)}
                existingOrder={null}
                initialPatient={
                    detail.patientId ? { id: detail.patientId, name: detail.patientName } : null
                }
                initialProfessionalId={detail.professionalId}
                initialServices={plannedServices}
                onCreated={(order) => void handleCreatedOrder(order)}
            />

            {editRequested && existingOrderQuery.data && (
                <FinancialCheckoutModal
                    open={Boolean(existingOrderQuery.data)}
                    onClose={() => {
                        setEditRequested(false);
                        void queryClient.invalidateQueries({
                            queryKey: dentalFollowupsKeys.detail(detail.id),
                        });
                    }}
                    existingOrder={existingOrderQuery.data}
                />
            )}
        </div>
    );
}
