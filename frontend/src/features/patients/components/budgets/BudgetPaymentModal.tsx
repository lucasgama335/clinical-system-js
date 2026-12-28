import { useFinancialOrder } from '@/features/financial/api/financialApi';
import { FinancialCheckoutModal } from '@/features/financial/components/FinancialCheckoutModal';
import { patientKeys } from '@/features/patients/api/patientKeys';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Modal } from '@/shared/components/ui/Modal';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

interface BudgetPaymentModalProps {
    open: boolean;
    orderId: string | null;
    patientId: string;
    onClose: () => void;
}

export function BudgetPaymentModal({ open, orderId, patientId, onClose }: BudgetPaymentModalProps) {
    const queryClient = useQueryClient();
    const orderQuery = useFinancialOrder(orderId, open && Boolean(orderId));

    const handleClose = () => {
        onClose();
        void queryClient.invalidateQueries({ queryKey: [...patientKeys.all, 'budgets', patientId] });
        void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
    };

    if (!open) return null;

    if (orderQuery.isLoading) {
        return (
            <Modal
                open
                onClose={handleClose}
                title="Registrar pagamento"
                description="Carregando o lançamento financeiro vinculado ao orçamento."
                size="sm"
            >
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Carregando lançamento financeiro...
                </div>
            </Modal>
        );
    }

    if (orderQuery.isError || !orderQuery.data) {
        return (
            <ConfirmDialog
                open
                onClose={handleClose}
                onConfirm={handleClose}
                title="Não foi possível abrir o lançamento financeiro"
                description={
                    orderQuery.isError
                        ? getApiErrorMessage(orderQuery.error)
                        : 'Lançamento financeiro vinculado não encontrado.'
                }
                confirmLabel="Fechar"
                variant="primary"
            />
        );
    }

    return (
        <FinancialCheckoutModal
            key={`${orderQuery.data.id}:${orderQuery.data.updatedAt}`}
            open
            existingOrder={orderQuery.data}
            initialTab="payments"
            onClose={handleClose}
        />
    );
}
