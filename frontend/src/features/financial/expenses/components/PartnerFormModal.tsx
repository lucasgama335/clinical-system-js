import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Loader2, Save } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useCreateFinancialPartner, useUpdateFinancialPartner } from '../api/expensesApi';
import { partnerFormSchema, type PartnerFormValues } from '../schemas/expenseFormSchemas';
import type { ApiFinancialPartner } from '../types';
import { PERSON_TYPE_LABELS, PARTNER_KIND_LABELS } from '../utils/expenses';

interface PartnerFormModalProps {
    open: boolean;
    partner: ApiFinancialPartner | null;
    defaultKind?: 'client' | 'supplier';
    onClose: () => void;
    onSaved?: (partner: ApiFinancialPartner) => void;
}

function toFormValues(
    partner: ApiFinancialPartner | null,
    defaultKind: 'client' | 'supplier',
): PartnerFormValues {
    return {
        kind: partner?.kind ?? defaultKind,
        personType: partner?.personType ?? 'company',
        name: partner?.name ?? '',
        document: partner?.document ?? '',
        email: partner?.email ?? '',
        phone: partner?.phone ?? '',
        notes: partner?.notes ?? '',
        isActive: partner?.isActive ?? true,
    };
}

export function PartnerFormModal({
    open,
    partner,
    defaultKind = 'supplier',
    onClose,
    onSaved,
}: PartnerFormModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateFinancialPartner();
    const updateMutation = useUpdateFinancialPartner();
    const isEditing = Boolean(partner);

    const form = useForm<PartnerFormValues>({
        resolver: zodResolver(partnerFormSchema),
        defaultValues: toFormValues(partner, defaultKind),
    });
    const personType = useWatch({ control: form.control, name: 'personType' });
    const isActive = useWatch({ control: form.control, name: 'isActive' });

    useEffect(() => {
        if (!open) return;
        form.reset(toFormValues(partner, defaultKind));
    }, [open, partner, defaultKind, form]);

    const onSubmit = async (values: PartnerFormValues) => {
        const payload = {
            kind: values.kind,
            personType: values.personType,
            name: values.name.trim(),
            document: values.document.trim() || null,
            email: values.email.trim() || null,
            phone: values.phone.trim() || null,
            notes: values.notes.trim() || null,
            isActive: values.isActive,
        };

        try {
            const saved =
                isEditing && partner
                    ? await updateMutation.mutateAsync({ id: partner.id, payload })
                    : await createMutation.mutateAsync(payload);
            addToast({
                variant: 'success',
                title: isEditing ? 'Parceiro atualizado' : 'Parceiro cadastrado',
                description: `${saved.name} foi salvo com sucesso.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar o parceiro'
                    : 'Não foi possível cadastrar o parceiro',
                description: getApiErrorMessage(error),
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const modalTitle = isEditing ? 'Editar cliente/fornecedor' : 'Novo cliente/fornecedor';

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={modalTitle}
            description="Cadastro único usado para vincular despesas a fornecedores e futuras receitas a clientes."
            size="lg"
            dismissible={!isSubmitting}
        >
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                        label="Tipo de parceiro"
                        requiredMark
                        error={form.formState.errors.kind?.message}
                        {...form.register('kind')}
                    >
                        {Object.entries(PARTNER_KIND_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <Select
                        label="Tipo de pessoa"
                        requiredMark
                        error={form.formState.errors.personType?.message}
                        {...form.register('personType')}
                    >
                        {Object.entries(PERSON_TYPE_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </div>

                <Input
                    label={personType === 'individual' ? 'Nome completo' : 'Nome / Razão social'}
                    placeholder={
                        personType === 'individual'
                            ? 'Ex.: Maria Oliveira'
                            : 'Ex.: Fornecedor de Materiais Ltda'
                    }
                    requiredMark
                    maxLength={180}
                    error={form.formState.errors.name?.message}
                    {...form.register('name')}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label={personType === 'individual' ? 'CPF (opcional)' : 'CNPJ (opcional)'}
                        placeholder={
                            personType === 'individual' ? '000.000.000-00' : '00.000.000/0000-00'
                        }
                        inputMode="numeric"
                        error={form.formState.errors.document?.message}
                        {...form.register('document')}
                    />
                    <Input
                        label="Telefone (opcional)"
                        placeholder="(00) 00000-0000"
                        error={form.formState.errors.phone?.message}
                        {...form.register('phone')}
                    />
                </div>

                <Input
                    type="email"
                    label="E-mail (opcional)"
                    placeholder="contato@fornecedor.com"
                    error={form.formState.errors.email?.message}
                    {...form.register('email')}
                />

                <Textarea
                    label="Observações (opcional)"
                    rows={3}
                    placeholder="Informações complementares sobre o parceiro..."
                    error={form.formState.errors.notes?.message}
                    {...form.register('notes')}
                />

                <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            Parceiro ativo
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Parceiros inativos não aparecem nas opções de vínculo de novas despesas.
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
                        ariaLabel="Parceiro ativo"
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
                        {isEditing ? 'Salvar alterações' : 'Cadastrar parceiro'}
                    </Button>
                </div>
                {isSubmitting && (
                    <span className="sr-only" role="status">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Salvando parceiro...
                    </span>
                )}
            </form>
        </Modal>
    );
}
