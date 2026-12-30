import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Save } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useCreateExpenseCategory, useUpdateExpenseCategory } from '../api/expensesApi';
import { categoryFormSchema, type CategoryFormValues } from '../schemas/expenseFormSchemas';
import type { ApiExpenseCategory } from '../types';

interface ExpenseCategoryFormModalProps {
    open: boolean;
    category: ApiExpenseCategory | null;
    onClose: () => void;
    onSaved?: (category: ApiExpenseCategory) => void;
}

function toFormValues(category: ApiExpenseCategory | null): CategoryFormValues {
    return {
        name: category?.name ?? '',
        description: category?.description ?? '',
        isActive: category?.isActive ?? true,
    };
}

export function ExpenseCategoryFormModal({
    open,
    category,
    onClose,
    onSaved,
}: ExpenseCategoryFormModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateExpenseCategory();
    const updateMutation = useUpdateExpenseCategory();
    const isEditing = Boolean(category);

    const form = useForm<CategoryFormValues>({
        resolver: zodResolver(categoryFormSchema),
        defaultValues: toFormValues(category),
    });
    const isActive = useWatch({ control: form.control, name: 'isActive' });

    useEffect(() => {
        if (!open) return;
        form.reset(toFormValues(category));
    }, [open, category, form]);

    const onSubmit = async (values: CategoryFormValues) => {
        const payload = {
            name: values.name.trim(),
            description: values.description.trim() || null,
            isActive: values.isActive,
        };
        try {
            const saved =
                isEditing && category
                    ? await updateMutation.mutateAsync({ id: category.id, payload })
                    : await createMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: isEditing ? 'Categoria atualizada' : 'Categoria cadastrada',
                description: `${saved.name} foi salva com sucesso.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar a categoria'
                    : 'Não foi possível cadastrar a categoria',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={isEditing ? 'Editar categoria de despesa' : 'Nova categoria de despesa'}
            description="As categorias organizam as despesas e os relatórios financeiros."
            size="md"
            dismissible={!isSubmitting}
        >
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
                <Input
                    label="Nome da categoria"
                    placeholder="Ex.: Energia, Aluguel, Materiais"
                    requiredMark
                    maxLength={100}
                    error={form.formState.errors.name?.message}
                    {...form.register('name')}
                />
                <Textarea
                    label="Descrição (opcional)"
                    rows={3}
                    maxLength={300}
                    placeholder="Descreva quando esta categoria deve ser usada..."
                    error={form.formState.errors.description?.message}
                    {...form.register('description')}
                />
                <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Categoria ativa
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Categorias inativas não aparecem para novas despesas.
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
                        ariaLabel="Categoria ativa"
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
                        {isEditing ? 'Salvar alterações' : 'Cadastrar categoria'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
