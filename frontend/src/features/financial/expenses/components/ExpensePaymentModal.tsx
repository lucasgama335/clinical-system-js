import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime, getTodayIsoDate } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    CalendarDays,
    CircleDollarSign,
    Loader2,
    Plus,
    Trash2,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
    centsToBrlInput,
    formatBrlCurrencyMask,
    formatCentsToBRL,
    parseInputToCents,
} from '../../utils/money';
import {
    useAddExpensePayment,
    useExpenseOptions,
    useFinancialExpenseDetail,
    useRemoveExpensePayment,
} from '../api/expensesApi';
import {
    expensePaymentFormSchema,
    type ExpensePaymentFormValues,
} from '../schemas/expenseFormSchemas';
import type { ApiExpensePayment } from '../types';
import {
    dateInputToIso,
    EXPENSE_STATUS_BADGE_CLASSES,
    EXPENSE_STATUS_LABELS,
} from '../utils/expenses';

interface ExpensePaymentModalProps {
    open: boolean;
    expenseId: string | null;
    onClose: () => void;
}

export function ExpensePaymentModal({ open, expenseId, onClose }: ExpensePaymentModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const detailQuery = useFinancialExpenseDetail(
        open ? expenseId : null,
        open && Boolean(expenseId),
    );
    const optionsQuery = useExpenseOptions(open);
    const addPaymentMutation = useAddExpensePayment();
    const removePaymentMutation = useRemoveExpensePayment();
    const [removingPayment, setRemovingPayment] = useState<ApiExpensePayment | null>(null);

    const detail = detailQuery.data;
    const form = useForm<ExpensePaymentFormValues>({
        resolver: zodResolver(expensePaymentFormSchema),
        defaultValues: {
            amount: '',
            paidAt: getTodayIsoDate(),
            paymentMethodId: '',
            notes: '',
        },
    });
    const amountValue = useWatch({ control: form.control, name: 'amount' });

    useEffect(() => {
        if (!open || !detail) return;
        form.reset({
            amount: detail.remainingCents > 0 ? centsToBrlInput(detail.remainingCents) : '',
            paidAt: getTodayIsoDate(),
            paymentMethodId: '',
            notes: '',
        });
    }, [open, detail?.id, detail?.remainingCents, form, detail]);

    const onSubmit = async (values: ExpensePaymentFormValues) => {
        if (!expenseId) return;
        const amountCents = parseInputToCents(values.amount);
        if (amountCents === null) {
            form.setError('amount', { message: 'Informe um valor válido.' });
            return;
        }
        try {
            const updated = await addPaymentMutation.mutateAsync({
                id: expenseId,
                payload: {
                    amountCents,
                    paidAt: dateInputToIso(values.paidAt),
                    paymentMethodId: values.paymentMethodId || null,
                    notes: values.notes.trim() || null,
                },
            });
            addToast({
                variant: 'success',
                title: 'Pagamento registrado',
                description: `${formatCentsToBRL(amountCents)} — ${updated.status === 'paid' ? 'despesa quitada' : `restante ${formatCentsToBRL(updated.remainingCents)}`}.`,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível registrar o pagamento',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleConfirmRemove = async () => {
        if (!expenseId || !removingPayment) return;
        try {
            await removePaymentMutation.mutateAsync({
                id: expenseId,
                paymentId: removingPayment.id,
            });
            addToast({
                variant: 'info',
                title: 'Pagamento desfeito',
                description: `${formatCentsToBRL(removingPayment.amountCents)} voltou para o saldo em aberto.`,
            });
            setRemovingPayment(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível desfazer o pagamento',
                description: getApiErrorMessage(error),
            });
        }
    };

    const canRegisterPayment =
        detail &&
        detail.status !== 'paid' &&
        detail.status !== 'cancelled' &&
        detail.remainingCents > 0;
    const paymentMethods = optionsQuery.data?.paymentMethods ?? [];

    return (
        <>
            <Modal
                open={open}
                onClose={onClose}
                title="Pagamentos da despesa"
                description={detail?.description ?? 'Carregando despesa...'}
                size="lg"
                dismissible={!addPaymentMutation.isPending}
            >
                {detailQuery.isLoading && !detail ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        <span>Carregando despesa...</span>
                    </div>
                ) : detailQuery.isError && !detail ? (
                    <EmptyState
                        icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
                        title="Não foi possível carregar a despesa"
                        description={getApiErrorMessage(detailQuery.error)}
                        action={
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void detailQuery.refetch()}
                            >
                                Tentar novamente
                            </Button>
                        }
                    />
                ) : detail ? (
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className={cn(
                                    'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                                    EXPENSE_STATUS_BADGE_CLASSES[detail.status],
                                )}
                            >
                                {EXPENSE_STATUS_LABELS[detail.status]}
                            </span>
                            {detail.isOverdue && (
                                <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                                    Atrasada
                                </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                                Vencimento: {formatDateBr(detail.dueDate)}
                            </span>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/30">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Valor total
                                </p>
                                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                                    {formatCentsToBRL(detail.amountCents)}
                                </p>
                            </div>
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/30">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                    Pago
                                </p>
                                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                                    {formatCentsToBRL(detail.paidTotalCents)}
                                </p>
                            </div>
                            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-800/50 dark:bg-amber-950/30">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                                    Em aberto
                                </p>
                                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-900 dark:text-amber-200">
                                    {formatCentsToBRL(detail.remainingCents)}
                                </p>
                            </div>
                        </div>

                        <dl className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300 sm:grid-cols-2">
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Fornecedor</dt>
                                <dd className="font-medium">
                                    {detail.supplierName ?? 'Não informado'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-slate-500 dark:text-slate-400">Categoria</dt>
                                <dd className="font-medium">{detail.categoryName}</dd>
                            </div>
                            {(detail.professionalName || detail.professionalId) && (
                                <div className="flex items-start gap-1.5">
                                    <UserRound
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    <div>
                                        <dt className="text-slate-500 dark:text-slate-400">
                                            Profissional
                                        </dt>
                                        <dd className="font-medium">
                                            {detail.professionalName ?? 'Removido'}
                                        </dd>
                                    </div>
                                </div>
                            )}
                            {(detail.departmentName || detail.departmentId) && (
                                <div>
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Departamento
                                    </dt>
                                    <dd className="font-medium">
                                        {detail.departmentName ?? 'Removido'}
                                    </dd>
                                </div>
                            )}
                            {detail.notes && (
                                <div className="sm:col-span-2">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Observações
                                    </dt>
                                    <dd className="whitespace-pre-line">{detail.notes}</dd>
                                </div>
                            )}
                        </dl>

                        {canRegisterPayment ? (
                            <form
                                onSubmit={form.handleSubmit(onSubmit)}
                                noValidate
                                className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                            >
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                        Registrar pagamento
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Informe um valor parcial ou o saldo restante para quitar a
                                        despesa.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <Input
                                        label="Valor do pagamento"
                                        placeholder="R$ 0,00"
                                        inputMode="numeric"
                                        requiredMark
                                        error={form.formState.errors.amount?.message}
                                        value={amountValue}
                                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                                            form.setValue(
                                                'amount',
                                                formatBrlCurrencyMask(
                                                    event.target.value,
                                                    amountValue,
                                                ),
                                                { shouldDirty: true, shouldValidate: true },
                                            );
                                        }}
                                        onBlur={form.register('amount').onBlur}
                                        name="amount"
                                    />
                                    <Input
                                        type="date"
                                        label="Data do pagamento"
                                        requiredMark
                                        error={form.formState.errors.paidAt?.message}
                                        {...form.register('paidAt')}
                                    />
                                    <Select
                                        label="Forma de pagamento"
                                        helperText="Opcional."
                                        {...form.register('paymentMethodId')}
                                    >
                                        <option value="">Não informada</option>
                                        {paymentMethods.map((method) => (
                                            <option key={method.id} value={method.id}>
                                                {method.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <Textarea
                                    label="Observações do pagamento (opcional)"
                                    rows={2}
                                    maxLength={300}
                                    error={form.formState.errors.notes?.message}
                                    {...form.register('notes')}
                                />
                                <div className="flex justify-end">
                                    <Button
                                        type="submit"
                                        size="sm"
                                        loading={addPaymentMutation.isPending}
                                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                    >
                                        Registrar pagamento
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-300">
                                <CircleDollarSign
                                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                />
                                <p>
                                    {detail.status === 'cancelled'
                                        ? 'Esta despesa está cancelada e não aceita novos pagamentos.'
                                        : 'Esta despesa já está totalmente paga. Desfaça um pagamento abaixo se precisar corrigir.'}
                                </p>
                            </div>
                        )}

                        <div className="space-y-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                                Histórico de pagamentos
                            </h3>
                            {detail.payments && detail.payments.length > 0 ? (
                                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                                    {detail.payments.map((payment) => (
                                        <li
                                            key={payment.id}
                                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                                        >
                                            <div className="min-w-0">
                                                <p className="font-semibold text-slate-900 dark:text-white">
                                                    {formatCentsToBRL(payment.amountCents)}
                                                    {payment.paymentMethodName ? (
                                                        <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                                                            {payment.paymentMethodName}
                                                        </span>
                                                    ) : null}
                                                </p>
                                                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                                                    {formatDateTime(payment.paidAt)}
                                                    {payment.notes ? ` · ${payment.notes}` : ''}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setRemovingPayment(payment)}
                                                aria-label={`Desfazer pagamento de ${formatCentsToBRL(payment.amountCents)}`}
                                                className="flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                    Nenhum pagamento registrado para esta despesa.
                                </p>
                            )}
                        </div>

                        <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                            <Button type="button" variant="secondary" onClick={onClose}>
                                Fechar
                            </Button>
                        </div>
                    </div>
                ) : null}
            </Modal>

            <ConfirmDialog
                open={Boolean(removingPayment)}
                onClose={() => setRemovingPayment(null)}
                onConfirm={handleConfirmRemove}
                title="Desfazer pagamento"
                description="O valor voltará para o saldo em aberto da despesa e o status será recalculado."
                confirmLabel="Desfazer pagamento"
                variant="danger"
                loading={removePaymentMutation.isPending}
            >
                <p>
                    Deseja desfazer o pagamento de{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {removingPayment ? formatCentsToBRL(removingPayment.amountCents) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </>
    );
}
