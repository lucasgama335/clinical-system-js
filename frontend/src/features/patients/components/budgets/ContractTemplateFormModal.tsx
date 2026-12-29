import {
    useCreateBudgetContractTemplate,
    useUpdateBudgetContractTemplate,
} from '@/features/patients/api/budgetContractTemplatesApi';
import type {
    BudgetContractTemplate,
    BudgetRichTextDocument,
} from '@/features/patients/types/budgets';
import {
    DEFAULT_CONTRACT_CONTENT,
    DEFAULT_CONTRACT_TITLE,
    getRichTextPlainText,
} from '@/features/patients/utils/budgets';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ContractRichTextEditor } from './ContractRichTextEditor';

export interface ContractTemplateInitialDraft {
    title: string;
    content: BudgetRichTextDocument;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
}

interface ContractTemplateFormModalProps {
    open: boolean;
    onClose: () => void;
    template: BudgetContractTemplate | null;
    initialDraft?: ContractTemplateInitialDraft | null;
    onSaved?: (template: BudgetContractTemplate) => void;
}

function ContractTemplateFormContent({
    onClose,
    template,
    initialDraft,
    onSaved,
}: Omit<ContractTemplateFormModalProps, 'open'>) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateBudgetContractTemplate();
    const updateMutation = useUpdateBudgetContractTemplate();
    const [name, setName] = useState(template?.name ?? '');
    const [title, setTitle] = useState(
        template?.title ?? initialDraft?.title ?? DEFAULT_CONTRACT_TITLE,
    );
    const [content, setContent] = useState<BudgetRichTextDocument>(
        template?.content ?? initialDraft?.content ?? DEFAULT_CONTRACT_CONTENT,
    );
    const [allowPatientSignature, setAllowPatientSignature] = useState(
        template?.allowPatientSignature ?? initialDraft?.allowPatientSignature ?? false,
    );
    const [allowProfessionalSignature, setAllowProfessionalSignature] = useState(
        template?.allowProfessionalSignature ?? initialDraft?.allowProfessionalSignature ?? false,
    );
    const [isDefault, setIsDefault] = useState(template?.isDefault ?? false);
    const [formError, setFormError] = useState<string | null>(null);
    const isSaving = createMutation.isPending || updateMutation.isPending;

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setFormError(null);
        const trimmedName = name.trim();
        const trimmedTitle = title.trim();
        if (trimmedName.length < 2) {
            setFormError('Informe um nome para o modelo de contrato.');
            return;
        }
        if (trimmedTitle.length < 2) {
            setFormError('Informe o título do contrato.');
            return;
        }
        if (!getRichTextPlainText(content).trim()) {
            setFormError('Informe o conteúdo do contrato antes de salvar o modelo.');
            return;
        }
        try {
            const saved = template
                ? await updateMutation.mutateAsync({
                      templateId: template.id,
                      payload: {
                          name: trimmedName,
                          title: trimmedTitle,
                          content,
                          allowPatientSignature,
                          allowProfessionalSignature,
                          isDefault,
                          expectedUpdatedAt: template.updatedAt,
                      },
                  })
                : await createMutation.mutateAsync({
                      name: trimmedName,
                      title: trimmedTitle,
                      content,
                      allowPatientSignature,
                      allowProfessionalSignature,
                      isDefault,
                  });
            addToast({
                variant: 'success',
                title: template ? 'Modelo atualizado' : 'Modelo criado',
                description: `O modelo "${saved.name}" foi salvo.`,
            });
            onSaved?.(saved);
            onClose();
        } catch (error) {
            setFormError(getApiErrorMessage(error));
        }
    };

    return (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
            {formError && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                    {formError}
                </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                    id="contract-template-name"
                    label="Nome do modelo"
                    requiredMark
                    maxLength={120}
                    placeholder="Ex.: Contrato de implante"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                />
                <Input
                    id="contract-template-title"
                    label="Título do contrato"
                    requiredMark
                    maxLength={200}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Assinatura digital do paciente
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Preferência padrão ao aplicar este modelo.
                        </p>
                    </div>
                    <Switch
                        checked={allowPatientSignature}
                        onChange={setAllowPatientSignature}
                        ariaLabel="Assinatura digital do paciente"
                    />
                </div>
                <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Assinatura digital do profissional
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Preferência padrão ao aplicar este modelo.
                        </p>
                    </div>
                    <Switch
                        checked={allowProfessionalSignature}
                        onChange={setAllowProfessionalSignature}
                        ariaLabel="Assinatura digital do profissional"
                    />
                </div>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-800/70 dark:bg-brand-950/30">
                <div>
                    <p className="text-xs font-semibold text-brand-800 dark:text-brand-200">
                        Definir como modelo padrão
                    </p>
                    <p className="mt-0.5 text-[11px] text-brand-700/80 dark:text-brand-300/80">
                        Será aplicado automaticamente em novos contratos de orçamento.
                    </p>
                </div>
                <Switch
                    checked={isDefault}
                    onChange={setIsDefault}
                    ariaLabel="Definir como modelo padrão"
                />
            </div>

            <ContractRichTextEditor
                value={content}
                onChange={setContent}
                showVariablePanel
                ariaLabel="Conteúdo do modelo de contrato"
            />

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
                    Cancelar
                </Button>
                <Button
                    type="submit"
                    variant="primary"
                    loading={isSaving}
                    leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
                >
                    {template ? 'Salvar alterações' : 'Salvar modelo'}
                </Button>
            </div>
        </form>
    );
}

export function ContractTemplateFormModal({
    open,
    onClose,
    template,
    initialDraft = null,
    onSaved,
}: ContractTemplateFormModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={template ? 'Editar modelo de contrato' : 'Novo modelo de contrato'}
            description="Os modelos ficam disponíveis para todos os usuários autorizados da clínica."
            size="full"
        >
            {open && (
                <ContractTemplateFormContent
                    key={template?.id ?? 'new'}
                    onClose={onClose}
                    template={template}
                    initialDraft={initialDraft}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
