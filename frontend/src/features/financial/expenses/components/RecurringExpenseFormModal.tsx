import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateBr, getTodayIsoDate } from '@/shared/utils/date';
import { normalizeTextForSearch } from '@/shared/utils/normalizeTextForSearch';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Check, Save, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { centsToBrlInput, formatBrlCurrencyMask, parseInputToCents } from '../../utils/money';
import {
    useCreateRecurringExpense,
    useExpenseCategoryOptions,
    useExpenseOptions,
    useFinancialPartnerOptions,
    useUpdateRecurringExpense,
} from '../api/expensesApi';
import {
    recurringExpenseFormSchema,
    type RecurringExpenseFormValues,
} from '../schemas/expenseFormSchemas';
import type { ApiRecurringExpense } from '../types';
import { buildDueDatePreview, getCurrentCompetenceMonth } from '../utils/expenses';

interface RecurringExpenseFormModalProps {
    open: boolean;
    recurring: ApiRecurringExpense | null;
    onClose: () => void;
    onSaved?: (recurring: ApiRecurringExpense) => void;
}

function toFormValues(recurring: ApiRecurringExpense | null): RecurringExpenseFormValues {
    return {
        description: recurring?.description ?? '',
        supplierId: recurring?.supplierId ?? '',
        categoryId: recurring?.categoryId ?? '',
        professionalId: recurring?.professionalId ?? '',
        departmentId: recurring?.departmentId ?? '',
        amount: recurring ? centsToBrlInput(recurring.amountCents) : '',
        dayOfMonth: String(recurring?.dayOfMonth ?? Number(getTodayIsoDate().slice(8, 10))),
        startDate: recurring?.startDate ?? getTodayIsoDate(),
        endDate: recurring?.endDate ?? '',
        isActive: recurring?.isActive ?? true,
        notes: recurring?.notes ?? '',
    };
}

export function RecurringExpenseFormModal({
    open,
    recurring,
    onClose,
    onSaved,
}: RecurringExpenseFormModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(recurring);
    const createMutation = useCreateRecurringExpense();
    const updateMutation = useUpdateRecurringExpense();

    const optionsQuery = useExpenseOptions(open);
    const partnersQuery = useFinancialPartnerOptions(open, { kind: 'supplier' });
    const categoriesQuery = useExpenseCategoryOptions(open);

    const form = useForm<RecurringExpenseFormValues>({
        resolver: zodResolver(recurringExpenseFormSchema),
        defaultValues: toFormValues(recurring),
    });
    const amountValue = useWatch({ control: form.control, name: 'amount' });
    const isActive = useWatch({ control: form.control, name: 'isActive' });
    const dayOfMonthValue = useWatch({ control: form.control, name: 'dayOfMonth' });
    const selectedProfessionalId = useWatch({ control: form.control, name: 'professionalId' });
    const selectedDepartmentId = useWatch({ control: form.control, name: 'departmentId' });
    const startDateValue = useWatch({ control: form.control, name: 'startDate' });

    const [professionalSearch, setProfessionalSearch] = useState('');
    const [departmentSearch, setDepartmentSearch] = useState('');
    const resetKey = open ? (recurring?.id ?? 'new') : null;
    const [lastResetKey, setLastResetKey] = useState<string | null>(resetKey);

    if (resetKey !== lastResetKey) {
        setLastResetKey(resetKey);
        if (resetKey !== null) {
            setProfessionalSearch('');
            setDepartmentSearch('');
        }
    }

    useEffect(() => {
        if (!open) return;
        form.reset(toFormValues(recurring));
    }, [open, recurring, form]);

    const partners = useMemo(() => {
        const map = new Map<string, string>();
        if (recurring?.supplierId && recurring.supplierName) {
            map.set(recurring.supplierId, recurring.supplierName);
        }
        for (const partner of partnersQuery.data ?? []) {
            map.set(partner.id, partner.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [recurring, partnersQuery.data]);

    const categories = useMemo(() => {
        const map = new Map<string, string>();
        if (recurring?.categoryId && recurring.categoryName) {
            map.set(recurring.categoryId, recurring.categoryName);
        }
        for (const category of categoriesQuery.data ?? []) {
            if (category.isActive) map.set(category.id, category.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [recurring, categoriesQuery.data]);

    const professionals = useMemo(() => {
        const map = new Map<string, string>();
        if (recurring?.professionalId && recurring.professionalName) {
            map.set(recurring.professionalId, recurring.professionalName);
        }
        for (const professional of optionsQuery.data?.professionals ?? []) {
            map.set(professional.id, professional.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [recurring, optionsQuery.data?.professionals]);

    const departments = useMemo(() => {
        const map = new Map<string, string>();
        if (recurring?.departmentId && recurring.departmentName) {
            map.set(recurring.departmentId, recurring.departmentName);
        }
        for (const department of optionsQuery.data?.departments ?? []) {
            map.set(department.id, department.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [recurring, optionsQuery.data?.departments]);

    const selectedProfessionalOption = useMemo<AsyncSearchComboboxOption | null>(() => {
        if (!selectedProfessionalId) return null;
        const professional = professionals.find((item) => item.id === selectedProfessionalId);
        if (!professional) return null;
        return { id: professional.id, label: professional.name, sublabel: 'Profissional' };
    }, [professionals, selectedProfessionalId]);

    const selectedDepartmentOption = useMemo<AsyncSearchComboboxOption | null>(() => {
        if (!selectedDepartmentId) return null;
        const department = departments.find((item) => item.id === selectedDepartmentId);
        if (!department) return null;
        return { id: department.id, label: department.name, sublabel: 'Departamento' };
    }, [departments, selectedDepartmentId]);

    const professionalOptions = useMemo<AsyncSearchComboboxOption[]>(() => {
        const needle = normalizeTextForSearch(professionalSearch);
        if (!needle) return [];
        return professionals
            .filter((professional) => normalizeTextForSearch(professional.name).includes(needle))
            .slice(0, 50)
            .map((professional) => ({
                id: professional.id,
                label: professional.name,
                sublabel: 'Profissional',
            }));
    }, [professionalSearch, professionals]);

    const departmentOptions = useMemo<AsyncSearchComboboxOption[]>(() => {
        const needle = normalizeTextForSearch(departmentSearch);
        if (!needle) return [];
        return departments
            .filter((department) => normalizeTextForSearch(department.name).includes(needle))
            .slice(0, 50)
            .map((department) => ({
                id: department.id,
                label: department.name,
                sublabel: 'Departamento',
            }));
    }, [departmentSearch, departments]);

    const onSubmit = async (values: RecurringExpenseFormValues) => {
        const amountCents = parseInputToCents(values.amount);
        if (amountCents === null) {
            form.setError('amount', { message: 'Informe um valor válido.' });
            return;
        }
        const dayOfMonth = Number(values.dayOfMonth);
        if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
            form.setError('dayOfMonth', { message: 'Informe um dia entre 1 e 31.' });
            return;
        }

        const payload = {
            description: values.description.trim(),
            supplierId: values.supplierId || null,
            categoryId: values.categoryId,
            professionalId: values.professionalId || null,
            departmentId: values.departmentId || null,
            amountCents,
            dayOfMonth,
            startDate: values.startDate,
            endDate: values.endDate || null,
            isActive: values.isActive,
            notes: values.notes.trim() || null,
        };

        try {
            const saved =
                isEditing && recurring
                    ? await updateMutation.mutateAsync({ id: recurring.id, payload })
                    : await createMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: isEditing
                    ? 'Despesa recorrente atualizada'
                    : 'Despesa recorrente cadastrada',
                description: isEditing
                    ? `${saved.description} foi salva. Alterações valem para as próximas competências.`
                    : `${saved.description} — competência atual gerada automaticamente quando estiver dentro da vigência.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar a despesa recorrente'
                    : 'Não foi possível cadastrar a despesa recorrente',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const previewDueDate = buildDueDatePreview(
        startDateValue.slice(0, 7) || getCurrentCompetenceMonth(),
        Number(dayOfMonthValue) || 1,
    );

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={isEditing ? 'Editar despesa recorrente' : 'Nova despesa recorrente'}
            description="Custos mensais da clínica: o sistema gera uma conta a pagar editável a cada competência enquanto o modelo estiver ativo e vigente."
            size="lg"
            dismissible={!isSubmitting}
        >
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
                <Input
                    label="Descrição"
                    placeholder="Ex.: Aluguel, energia, folha de pagamento..."
                    requiredMark
                    maxLength={200}
                    error={form.formState.errors.description?.message}
                    {...form.register('description')}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <AsyncSearchCombobox
                        label="Profissional relacionado (opcional)"
                        minSearchLength={1}
                        searchValue={professionalSearch}
                        onSearchChange={setProfessionalSearch}
                        selectedOption={selectedProfessionalOption}
                        onSelect={(option) =>
                            form.setValue('professionalId', option?.id ?? '', {
                                shouldDirty: true,
                                shouldValidate: true,
                            })
                        }
                        options={professionalOptions}
                        loading={optionsQuery.isFetching && professionalSearch.trim().length > 0}
                        placeholder="Digite o nome do profissional..."
                        emptyMessage="Nenhum profissional encontrado."
                        error={form.formState.errors.professionalId?.message}
                        icon={<UserRound className="h-3.5 w-3.5" aria-hidden="true" />}
                    />
                    <AsyncSearchCombobox
                        label="Departamento (opcional)"
                        minSearchLength={1}
                        searchValue={departmentSearch}
                        onSearchChange={setDepartmentSearch}
                        selectedOption={selectedDepartmentOption}
                        onSelect={(option) =>
                            form.setValue('departmentId', option?.id ?? '', {
                                shouldDirty: true,
                                shouldValidate: true,
                            })
                        }
                        options={departmentOptions}
                        loading={optionsQuery.isFetching && departmentSearch.trim().length > 0}
                        placeholder="Digite o nome do departamento..."
                        emptyMessage="Nenhum departamento encontrado."
                        error={form.formState.errors.departmentId?.message}
                        icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Valor mensal"
                        placeholder="R$ 0,00"
                        inputMode="numeric"
                        requiredMark
                        error={form.formState.errors.amount?.message}
                        value={amountValue}
                        name="amount"
                        onBlur={form.register('amount').onBlur}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            form.setValue(
                                'amount',
                                formatBrlCurrencyMask(event.target.value, amountValue),
                                { shouldDirty: true, shouldValidate: true },
                            );
                        }}
                    />
                    <Input
                        type="number"
                        min={1}
                        max={31}
                        label="Dia do vencimento"
                        requiredMark
                        helperText={
                            previewDueDate
                                ? `Ex.: ${formatDateBr(previewDueDate)} no mês de início.`
                                : 'Entre 1 e 31 (ajustado ao último dia do mês).'
                        }
                        error={form.formState.errors.dayOfMonth?.message}
                        {...form.register('dayOfMonth')}
                    />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        type="date"
                        label="Início da vigência"
                        requiredMark
                        error={form.formState.errors.startDate?.message}
                        {...form.register('startDate')}
                    />
                    <Input
                        type="date"
                        label="Término da vigência (opcional)"
                        helperText="Deixe em branco para gerar indefinidamente."
                        error={form.formState.errors.endDate?.message}
                        {...form.register('endDate')}
                    />
                </div>

                <Textarea
                    label="Observações (opcional)"
                    rows={2}
                    maxLength={500}
                    error={form.formState.errors.notes?.message}
                    {...form.register('notes')}
                />

                <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/30">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Despesa recorrente ativa
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Quando ativa, o sistema gera automaticamente uma conta a pagar a cada
                            competência dentro da vigência. Desative para pausar sem apagar o
                            histórico.
                        </p>
                    </div>
                    <Switch
                        checked={isActive}
                        onChange={(checked) =>
                            form.setValue('isActive', checked, {
                                shouldDirty: true,
                                shouldValidate: true,
                            })
                        }
                        ariaLabel="Despesa recorrente ativa"
                    />
                </div>

                <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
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
                        {isEditing ? 'Salvar alterações' : 'Cadastrar recorrente'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
