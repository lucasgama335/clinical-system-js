import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateBr, getTodayIsoDate } from '@/shared/utils/date';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Plus, Save } from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { centsToBrlInput, formatBrlCurrencyMask, parseInputToCents } from '../../utils/money';
import {
    useCreateFinancialExpense,
    useExpenseCategoryOptions,
    useExpenseOptions,
    useFinancialPartnerOptions,
    useUpdateFinancialExpense,
} from '../api/expensesApi';
import { expenseFormSchema, type ExpenseFormValues } from '../schemas/expenseFormSchemas';
import type { ApiExpenseCategory, ApiFinancialExpense, ApiFinancialPartner } from '../types';
import { dateInputToIso } from '../utils/expenses';
import { ExpenseCategoryFormModal } from './ExpenseCategoryFormModal';
import { PartnerFormModal } from './PartnerFormModal';

interface ExpenseFormModalProps {
    open: boolean;
    expense: ApiFinancialExpense | null;
    onClose: () => void;
    onSaved?: (expense: ApiFinancialExpense) => void;
}

function toFormValues(expense: ApiFinancialExpense | null): ExpenseFormValues {
    return {
        description: expense?.description ?? '',
        supplierId: expense?.supplierId ?? '',
        categoryId: expense?.categoryId ?? '',
        professionalId: expense?.professionalId ?? '',
        departmentId: expense?.departmentId ?? '',
        amount: expense ? centsToBrlInput(expense.amountCents) : '',
        dueDate: expense?.dueDate ?? getTodayIsoDate(),
        notes: expense?.notes ?? '',
        registerInitialPayment: false,
        initialPaymentAmount: '',
        initialPaymentDate: getTodayIsoDate(),
        initialPaymentMethodId: '',
    };
}

export function ExpenseFormModal({ open, expense, onClose, onSaved }: ExpenseFormModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(expense);
    const createMutation = useCreateFinancialExpense();
    const updateMutation = useUpdateFinancialExpense();

    const optionsQuery = useExpenseOptions(open);
    const partnersQuery = useFinancialPartnerOptions(open, { kind: 'supplier' });
    const categoriesQuery = useExpenseCategoryOptions(open);

    const [partnerModalOpen, setPartnerModalOpen] = useState(false);
    const [categoryModalOpen, setCategoryModalOpen] = useState(false);

    const form = useForm<ExpenseFormValues>({
        resolver: zodResolver(expenseFormSchema),
        defaultValues: toFormValues(expense),
    });

    const registerInitialPayment = useWatch({
        control: form.control,
        name: 'registerInitialPayment',
    });
    const amountValue = useWatch({ control: form.control, name: 'amount' });
    const initialPaymentAmountValue = useWatch({
        control: form.control,
        name: 'initialPaymentAmount',
    });

    useEffect(() => {
        if (!open) return;
        form.reset(toFormValues(expense));
    }, [open, expense, form]);

    const partners = useMemo(() => {
        const map = new Map<string, { id: string; name: string }>();
        if (expense?.supplierId && expense.supplierName) {
            map.set(expense.supplierId, { id: expense.supplierId, name: expense.supplierName });
        }
        for (const partner of partnersQuery.data ?? []) {
            map.set(partner.id, { id: partner.id, name: partner.name });
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [expense, partnersQuery.data]);

    const categories = useMemo(() => {
        const map = new Map<string, string>();
        if (expense?.categoryId && expense.categoryName) {
            map.set(expense.categoryId, expense.categoryName);
        }
        for (const category of categoriesQuery.data ?? []) {
            if (category.isActive) map.set(category.id, category.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [expense, categoriesQuery.data]);

    const professionals = useMemo(() => {
        const map = new Map<string, string>();
        if (expense?.professionalId && expense.professionalName) {
            map.set(expense.professionalId, expense.professionalName);
        }
        for (const professional of optionsQuery.data?.professionals ?? []) {
            map.set(professional.id, professional.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [expense, optionsQuery.data?.professionals]);

    const departments = useMemo(() => {
        const map = new Map<string, string>();
        if (expense?.departmentId && expense.departmentName) {
            map.set(expense.departmentId, expense.departmentName);
        }
        for (const department of optionsQuery.data?.departments ?? []) {
            map.set(department.id, department.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [expense, optionsQuery.data?.departments]);

    const paymentMethods = optionsQuery.data?.paymentMethods ?? [];

    const handlePartnerCreated = (partner: ApiFinancialPartner) => {
        form.setValue('supplierId', partner.id, { shouldDirty: true, shouldValidate: true });
    };

    const handleCategoryCreated = (category: ApiExpenseCategory) => {
        form.setValue('categoryId', category.id, { shouldDirty: true, shouldValidate: true });
    };

    const handleInitialPaymentToggle = (checked: boolean) => {
        form.setValue('registerInitialPayment', checked, {
            shouldDirty: true,
            shouldValidate: true,
        });
        if (checked && !form.getValues('initialPaymentAmount') && amountValue) {
            form.setValue('initialPaymentAmount', amountValue, {
                shouldDirty: true,
                shouldValidate: true,
            });
        }
        if (!checked) {
            form.clearErrors(['initialPaymentAmount', 'initialPaymentDate']);
        }
    };

    const onSubmit = async (values: ExpenseFormValues) => {
        const amountCents = parseInputToCents(values.amount);
        if (amountCents === null) {
            form.setError('amount', { message: 'Informe um valor válido.' });
            return;
        }

        const basePayload = {
            description: values.description.trim(),
            supplierId: values.supplierId || null,
            categoryId: values.categoryId,
            professionalId: values.professionalId || null,
            departmentId: values.departmentId || null,
            amountCents,
            dueDate: values.dueDate,
            notes: values.notes.trim() || null,
        };

        try {
            let saved: ApiFinancialExpense;
            if (isEditing && expense) {
                saved = await updateMutation.mutateAsync({ id: expense.id, payload: basePayload });
            } else {
                let initialPayment: {
                    amountCents: number;
                    paidAt: string;
                    paymentMethodId: string | null;
                } | null = null;
                if (values.registerInitialPayment) {
                    const paidCents = parseInputToCents(values.initialPaymentAmount);
                    if (paidCents === null) {
                        form.setError('initialPaymentAmount', {
                            message: 'Informe um valor de pagamento válido.',
                        });
                        return;
                    }
                    initialPayment = {
                        amountCents: paidCents,
                        paidAt: dateInputToIso(values.initialPaymentDate),
                        paymentMethodId: values.initialPaymentMethodId || null,
                    };
                }
                saved = await createMutation.mutateAsync({ ...basePayload, initialPayment });
            }

            addToast({
                variant: 'success',
                title: isEditing ? 'Despesa atualizada' : 'Despesa cadastrada',
                description: `${saved.description} — ${formatDateBr(saved.dueDate)}.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar a despesa'
                    : 'Não foi possível cadastrar a despesa',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const optionsLoading =
        optionsQuery.isLoading || partnersQuery.isLoading || categoriesQuery.isLoading;

    return (
        <>
            <Modal
                open={open}
                onClose={onClose}
                title={isEditing ? 'Editar despesa' : 'Nova despesa'}
                description="Cadastre uma saída da clínica, vincule fornecedor, profissional e/ou departamento e defina o vencimento."
                size="lg"
                dismissible={!isSubmitting}
            >
                <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
                    <Input
                        label="Descrição"
                        placeholder="Ex.: Conta de energia, aluguel, material odontológico..."
                        requiredMark
                        maxLength={200}
                        error={form.formState.errors.description?.message}
                        {...form.register('description')}
                    />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Select
                                label="Fornecedor (opcional)"
                                error={form.formState.errors.supplierId?.message}
                                {...form.register('supplierId')}
                            >
                                <option value="">Sem fornecedor vinculado</option>
                                {partners.map((partner) => (
                                    <option key={partner.id} value={partner.id}>
                                        {partner.name}
                                    </option>
                                ))}
                            </Select>
                            {!isEditing && (
                                <button
                                    type="button"
                                    onClick={() => setPartnerModalOpen(true)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300 cursor-pointer"
                                >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    Cadastrar novo fornecedor
                                </button>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Select
                                label="Categoria"
                                requiredMark
                                error={form.formState.errors.categoryId?.message}
                                {...form.register('categoryId')}
                            >
                                <option value="">Selecione...</option>
                                {categories.map((category) => (
                                    <option key={category.id} value={category.id}>
                                        {category.name}
                                    </option>
                                ))}
                            </Select>
                            <button
                                type="button"
                                onClick={() => setCategoryModalOpen(true)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300 cursor-pointer"
                            >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                Nova categoria
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Select
                            label="Profissional relacionado (opcional)"
                            error={form.formState.errors.professionalId?.message}
                            {...form.register('professionalId')}
                        >
                            <option value="">Nenhum profissional</option>
                            {professionals.map((professional) => (
                                <option key={professional.id} value={professional.id}>
                                    {professional.name}
                                </option>
                            ))}
                        </Select>
                        <Select
                            label="Departamento (opcional)"
                            error={form.formState.errors.departmentId?.message}
                            {...form.register('departmentId')}
                        >
                            <option value="">Nenhum departamento</option>
                            {departments.map((department) => (
                                <option key={department.id} value={department.id}>
                                    {department.name}
                                </option>
                            ))}
                        </Select>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Input
                            label="Valor"
                            placeholder="R$ 0,00"
                            inputMode="numeric"
                            requiredMark
                            error={form.formState.errors.amount?.message}
                            {...form.register('amount')}
                            value={amountValue}
                            onChange={(event: ChangeEvent<HTMLInputElement>) => {
                                form.setValue(
                                    'amount',
                                    formatBrlCurrencyMask(event.target.value, amountValue),
                                    { shouldDirty: true, shouldValidate: true },
                                );
                            }}
                        />
                        <Input
                            type="date"
                            label="Vencimento"
                            requiredMark
                            error={form.formState.errors.dueDate?.message}
                            {...form.register('dueDate')}
                        />
                    </div>

                    <Textarea
                        label="Observações (opcional)"
                        rows={3}
                        maxLength={500}
                        placeholder="Informações adicionais sobre a despesa..."
                        error={form.formState.errors.notes?.message}
                        {...form.register('notes')}
                    />

                    {!isEditing && (
                        <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                        Registrar pagamento agora (opcional)
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Use para despesas já pagas, inclusive parcialmente. O
                                        restante fica no contas a pagar.
                                    </p>
                                </div>
                                <Switch
                                    checked={registerInitialPayment}
                                    onChange={handleInitialPaymentToggle}
                                    ariaLabel="Registrar pagamento agora"
                                />
                            </div>

                            {registerInitialPayment && (
                                <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-3">
                                    <Input
                                        label="Valor pago"
                                        placeholder="R$ 0,00"
                                        inputMode="numeric"
                                        error={form.formState.errors.initialPaymentAmount?.message}
                                        value={initialPaymentAmountValue}
                                        onChange={(event) =>
                                            form.setValue(
                                                'initialPaymentAmount',
                                                formatBrlCurrencyMask(
                                                    event.target.value,
                                                    form.getValues('initialPaymentAmount'),
                                                ),
                                                { shouldDirty: true, shouldValidate: true },
                                            )
                                        }
                                    />
                                    <Input
                                        type="date"
                                        label="Data do pagamento"
                                        error={form.formState.errors.initialPaymentDate?.message}
                                        {...form.register('initialPaymentDate')}
                                    />
                                    <Select
                                        label="Forma (opcional)"
                                        {...form.register('initialPaymentMethodId')}
                                    >
                                        <option value="">Não informada</option>
                                        {paymentMethods.map((method) => (
                                            <option key={method.id} value={method.id}>
                                                {method.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {optionsLoading
                                ? 'Carregando opções...'
                                : 'Profissional e departamento são opcionais e podem ser usados em conjunto.'}
                        </p>
                        <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={isSubmitting}
                                onClick={onClose}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                loading={isSubmitting}
                                leftIcon={
                                    isEditing ? (
                                        <Check className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                        <Save className="h-4 w-4" aria-hidden="true" />
                                    )
                                }
                            >
                                {isEditing ? 'Salvar alterações' : 'Cadastrar despesa'}
                            </Button>
                        </div>
                    </div>
                </form>
            </Modal>

            <PartnerFormModal
                open={partnerModalOpen}
                partner={null}
                defaultKind="supplier"
                onClose={() => setPartnerModalOpen(false)}
                onSaved={handlePartnerCreated}
            />
            <ExpenseCategoryFormModal
                open={categoryModalOpen}
                category={null}
                onClose={() => setCategoryModalOpen(false)}
                onSaved={handleCategoryCreated}
            />
        </>
    );
}
