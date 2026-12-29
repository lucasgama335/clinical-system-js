import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    ChevronDown,
    Eye,
    FileText,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    ShieldAlert,
    Trash2,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
    useCreateWhatsAppTemplate,
    useDeleteWhatsAppTemplate,
    usePreviewWhatsAppTemplate,
    useUpdateWhatsAppTemplate,
    useValidateWhatsAppTemplate,
    useWhatsAppTemplates,
    type ValidateWhatsAppTemplatePayload,
} from '../api/whatsappApi';
import { EmailBodyEditor } from '../components/EmailBodyEditor';
import { WhatsAppFormSection, WhatsAppPageHeader } from '../components/WhatsAppPage';
import type {
    WhatsappTemplate,
    WhatsappTemplatePreview,
    WhatsappTemplateValidation,
} from '../schemas/whatsappResponseSchemas';

type TemplateCategory = 'alert' | 'recommendation' | 'recall';

const CATEGORY_META: Record<TemplateCategory, { label: string; badgeClass: string }> = {
    alert: {
        label: 'Avisos e lembretes',
        badgeClass:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    },
    recommendation: {
        label: 'Recomendações',
        badgeClass:
            'bg-teal-50 text-teal-700 ring-teal-200/70 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-500/30',
    },
    recall: {
        label: 'Chamadas de retorno',
        badgeClass:
            'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    },
};

const CATEGORY_ORDER: TemplateCategory[] = ['alert', 'recommendation', 'recall'];

const VARIABLE_OPTIONS = [
    { key: 'primeiro_nome', label: 'Primeiro nome do paciente' },
    { key: 'data', label: 'Data da consulta' },
    { key: 'hora', label: 'Horário da consulta' },
    { key: 'dia_semana', label: 'Dia da semana' },
    { key: 'profissional', label: 'Profissional' },
    { key: 'departamento', label: 'Departamento' },
    { key: 'clinica_nome', label: 'Nome da clínica' },
    { key: 'clinica_telefone', label: 'Telefone da clínica' },
    { key: 'link_confirmacao', label: 'Link para confirmar a consulta' },
    { key: 'link_avaliacao', label: 'Link de avaliação do Google' },
];

interface TemplateFormState {
    slug: string;
    name: string;
    category: TemplateCategory;
    variants: string[];
    guardianVariants: string[];
    emailSubject: string;
    emailHtmlBody: string;
    isActive: boolean;
}

const EMPTY_FORM: TemplateFormState = {
    slug: '',
    name: '',
    category: 'alert',
    variants: ['', ''],
    guardianVariants: [],
    emailSubject: '',
    emailHtmlBody: '',
    isActive: false,
};

function toValidationPayload(form: TemplateFormState): ValidateWhatsAppTemplatePayload {
    const clean = (values: string[]) =>
        values.map((value) => value.trim()).filter((value) => value.length > 0);
    return {
        variants: clean(form.variants),
        guardianVariants: clean(form.guardianVariants),
        emailSubject: form.emailSubject.trim() || null,
        emailHtmlBody: form.emailHtmlBody.trim() || null,
    };
}

function slugifyModelName(name: string): string {
    const base = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
    return base.length >= 3 ? base : `modelo-${Date.now().toString(36)}`;
}

export function WhatsAppTemplatesPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const canManageTemplates = can(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE);

    const templatesQuery = useWhatsAppTemplates(!loadingPermissions && canManageTemplates);
    const validateMutation = useValidateWhatsAppTemplate();
    const createMutation = useCreateWhatsAppTemplate();
    const updateMutation = useUpdateWhatsAppTemplate();
    const deleteMutation = useDeleteWhatsAppTemplate();
    const previewMutation = usePreviewWhatsAppTemplate();

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState<WhatsappTemplate | null>(null);
    const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
    const [guardianOpen, setGuardianOpen] = useState(false);
    const [validation, setValidation] = useState<WhatsappTemplateValidation | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [preview, setPreview] = useState<WhatsappTemplatePreview | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<WhatsappTemplate | null>(null);

    if (!loadingPermissions && !canManageTemplates) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para gerenciar os modelos de mensagem."
                action={
                    <Link
                        to={APP_ROUTES.home}
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                        Voltar ao início
                    </Link>
                }
            />
        );
    }

    const templates = templatesQuery.data ?? [];
    const saving = createMutation.isPending || updateMutation.isPending;

    const openCreate = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setGuardianOpen(false);
        setValidation(null);
        setEditorOpen(true);
    };

    const openEdit = (template: WhatsappTemplate) => {
        setEditing(template);
        setForm({
            slug: template.slug,
            name: template.name,
            category: template.category,
            variants: template.variants.length > 0 ? template.variants : ['', ''],
            guardianVariants: template.guardianVariants,
            emailSubject: template.emailSubject ?? '',
            emailHtmlBody: template.emailHtmlBody ?? '',
            isActive: template.isActive,
        });
        setGuardianOpen(template.guardianVariants.length > 0);
        setValidation(null);
        setEditorOpen(true);
    };

    const closeEditor = () => {
        if (saving) return;
        setEditorOpen(false);
        setEditing(null);
    };

    const updateVariantList = (
        key: 'variants' | 'guardianVariants',
        index: number,
        value: string,
    ) => {
        setForm((prev) => ({
            ...prev,
            [key]: prev[key].map((item, itemIndex) => (itemIndex === index ? value : item)),
        }));
    };

    const addVariant = (key: 'variants' | 'guardianVariants') => {
        setForm((prev) => ({ ...prev, [key]: [...prev[key], ''] }));
    };

    const removeVariant = (key: 'variants' | 'guardianVariants', index: number) => {
        setForm((prev) => ({
            ...prev,
            [key]: prev[key].filter((_item, itemIndex) => itemIndex !== index),
        }));
    };

    const handleValidate = async (): Promise<WhatsappTemplateValidation | null> => {
        try {
            const result = await validateMutation.mutateAsync(toValidationPayload(form));
            setValidation(result);
            return result;
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível validar o modelo',
                description: getApiErrorMessage(error),
            });
            return null;
        }
    };

    const handleSave = async () => {
        const payload = toValidationPayload(form);
        const name = form.name.trim();
        const slug = editing ? form.slug.trim() : form.slug.trim() || slugifyModelName(name);
        if (name.length < 3) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 3 caracteres.',
            });
            return;
        }
        if (!editing && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
            addToast({
                variant: 'error',
                title: 'Código interno inválido',
                description: 'Use apenas letras minúsculas, números e hífens.',
            });
            return;
        }
        const result = await handleValidate();
        if (!result || result.errors.length > 0) {
            if (result && result.errors.length > 0) {
                addToast({
                    variant: 'error',
                    title: 'Modelo inválido',
                    description: result.errors[0],
                });
            }
            return;
        }

        try {
            if (editing) {
                await updateMutation.mutateAsync({
                    id: editing.id,
                    payload: {
                        name,
                        category: form.category,
                        variants: payload.variants,
                        guardianVariants: payload.guardianVariants,
                        emailSubject: payload.emailSubject,
                        emailHtmlBody: payload.emailHtmlBody,
                        isActive: form.isActive,
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Modelo atualizado',
                    description: 'Os novos textos já valem para os próximos envios.',
                });
            } else {
                await createMutation.mutateAsync({
                    slug,
                    name,
                    category: form.category,
                    variants: payload.variants,
                    guardianVariants: payload.guardianVariants,
                    emailSubject: payload.emailSubject,
                    emailHtmlBody: payload.emailHtmlBody,
                    isActive: form.isActive,
                });
                addToast({
                    variant: 'success',
                    title: 'Modelo criado',
                    description: 'Ative-o para usá-lo em automações e campanhas.',
                });
            }
            setEditorOpen(false);
            setEditing(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar o modelo',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handlePreview = async (template: WhatsappTemplate) => {
        try {
            const result = await previewMutation.mutateAsync(template.id);
            setPreview(result);
            setPreviewOpen(true);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível gerar a pré-visualização',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        try {
            await deleteMutation.mutateAsync(deleteTarget.id);
            addToast({
                variant: 'success',
                title: 'Modelo excluído',
                description: `"${deleteTarget.name}" foi removido.`,
            });
            setDeleteTarget(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o modelo',
                description: getApiErrorMessage(error),
            });
        }
    };

    if (loadingPermissions || templatesQuery.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando modelos...</span>
            </div>
        );
    }

    if (templatesQuery.isError) {
        return (
            <EmptyState
                icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                title="Não foi possível carregar os modelos"
                description={getApiErrorMessage(
                    templatesQuery.error,
                    'Verifique sua conexão e tente novamente.',
                )}
                action={
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void templatesQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <WhatsAppPageHeader
                active="templates"
                title="Modelos de mensagem"
                description="Textos usados nas mensagens automáticas e campanhas. Cada envio escolhe uma das variações para que as mensagens não fiquem repetitivas."
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void templatesQuery.refetch()}
                            loading={templatesQuery.isFetching}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Atualizar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={openCreate}
                            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Novo modelo
                        </Button>
                    </>
                }
            />

            {templates.length === 0 ? (
                <EmptyState
                    icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum modelo cadastrado"
                    description="Crie um modelo de mensagem para usar nas automações e campanhas."
                    action={
                        <Button
                            type="button"
                            size="sm"
                            onClick={openCreate}
                            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Novo modelo
                        </Button>
                    }
                />
            ) : (
                <div className="space-y-6">
                    {CATEGORY_ORDER.map((category) => {
                        const items = templates.filter(
                            (template) => template.category === category,
                        );
                        if (items.length === 0) return null;
                        const meta = CATEGORY_META[category];
                        return (
                            <section key={category} className="space-y-3">
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    {meta.label}
                                </h2>
                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                    {items.map((template) => (
                                        <article
                                            key={template.id}
                                            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 space-y-1">
                                                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                                        {template.name}
                                                    </h3>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
                                                                template.isActive
                                                                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30'
                                                                    : 'bg-slate-100 text-slate-600 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
                                                            )}
                                                        >
                                                            {template.isActive
                                                                ? 'Ativo'
                                                                : 'Inativo'}
                                                        </span>
                                                        {template.isSystem && (
                                                            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-500/30">
                                                                Padrão do sistema
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                                                <span className="rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800">
                                                    {template.variants.length}{' '}
                                                    {template.variants.length === 1
                                                        ? 'forma de escrever'
                                                        : 'formas de escrever'}
                                                </span>
                                                {template.guardianVariants.length > 0 && (
                                                    <span className="rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800">
                                                        Versão para responsável legal
                                                    </span>
                                                )}
                                                {template.emailHtmlBody && (
                                                    <span className="rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800">
                                                        Enviado por e-mail se o WhatsApp falhar
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => void handlePreview(template)}
                                                    loading={previewMutation.isPending}
                                                    leftIcon={
                                                        <Eye
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                >
                                                    Ver como fica
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => openEdit(template)}
                                                    leftIcon={
                                                        <Pencil
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                >
                                                    Editar
                                                </Button>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}

            <Modal
                open={editorOpen}
                onClose={closeEditor}
                title={editing ? 'Editar modelo de mensagem' : 'Novo modelo de mensagem'}
                description="Cada envio escolhe uma das formas de escrever. Use pelo menos um dado do paciente e evite linguagem de spam, links encurtados e informações clínicas."
                size="lg"
                dismissible={!saving}
            >
                <div className="space-y-4">
                    <WhatsAppFormSection
                        title="Identificação"
                        description="Dê um nome fácil de reconhecer e escolha onde este modelo será usado."
                    >
                        <Input
                            label="Nome do modelo"
                            value={form.name}
                            maxLength={120}
                            placeholder="Ex.: Lembrete de consulta 3 horas antes"
                            onChange={(event) => setForm({ ...form, name: event.target.value })}
                        />

                        <Select
                            label="Usar em"
                            value={form.category}
                            helperText="Avisos e lembretes são usados nas automações de consulta; recomendações em aniversários e avaliações; chamadas de retorno nas campanhas de retorno."
                            onChange={(event) =>
                                setForm({
                                    ...form,
                                    category: event.target.value as TemplateCategory,
                                })
                            }
                        >
                            {CATEGORY_ORDER.map((category) => (
                                <option key={category} value={category}>
                                    {CATEGORY_META[category].label}
                                </option>
                            ))}
                        </Select>

                        {!editing ? (
                            <details className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                                <summary className="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">
                                    Opções avançadas (código interno)
                                </summary>
                                <div className="mt-3">
                                    <Input
                                        label="Código interno (opcional)"
                                        value={form.slug}
                                        maxLength={80}
                                        placeholder="Deixe em branco para gerar automaticamente"
                                        helperText="Se ficar em branco, criamos a partir do nome. Use apenas letras minúsculas, números e hífens."
                                        onChange={(event) =>
                                            setForm({
                                                ...form,
                                                slug: event.target.value.toLowerCase(),
                                            })
                                        }
                                    />
                                </div>
                            </details>
                        ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Código interno: <span className="font-mono">{form.slug}</span>
                            </p>
                        )}
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Mensagem"
                        description="Escreva de 2 a 5 formas diferentes de enviar a mesma mensagem. O sistema escolhe uma delas a cada envio."
                    >
                        <details className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                            <summary className="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">
                                Ver dados que podem ser usados nas mensagens
                            </summary>
                            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {VARIABLE_OPTIONS.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-950/40"
                                    >
                                        <span className="text-slate-600 dark:text-slate-300">
                                            {item.label}
                                        </span>
                                        <code className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                                            {`{{${item.key}}}`}
                                        </code>
                                    </div>
                                ))}
                            </div>
                        </details>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Formas de escrever
                                </p>
                                {form.variants.length < 5 && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => addVariant('variants')}
                                        leftIcon={
                                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                    >
                                        Adicionar
                                    </Button>
                                )}
                            </div>
                            {form.variants.map((variant, index) => (
                                <div key={index} className="flex items-start gap-2">
                                    <div className="min-w-0 flex-1">
                                        <Textarea
                                            label={`Mensagem ${index + 1}`}
                                            value={variant}
                                            rows={2}
                                            maxLength={700}
                                            placeholder="Olá, {{primeiro_nome}}! Sua consulta com {{profissional}} é em {{data}} às {{hora}}."
                                            onChange={(event) =>
                                                updateVariantList(
                                                    'variants',
                                                    index,
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        aria-label={`Remover mensagem ${index + 1}`}
                                        disabled={form.variants.length <= 2}
                                        onClick={() => removeVariant('variants', index)}
                                        className="mt-7 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                    >
                                        <X className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </WhatsAppFormSection>

                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Para responsável legal (opcional)
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Usado quando o paciente é menor de idade ou incapaz. Se ficar
                                    vazio, usamos as mensagens principais.
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setGuardianOpen((current) => !current)}
                                aria-expanded={guardianOpen}
                                leftIcon={
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 transition-transform',
                                            guardianOpen && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                }
                            >
                                {guardianOpen ? 'Ocultar' : 'Configurar'}
                            </Button>
                        </div>
                        {guardianOpen && (
                            <div className="mt-3 space-y-2">
                                {form.guardianVariants.length < 5 && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => addVariant('guardianVariants')}
                                        leftIcon={
                                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                    >
                                        Adicionar mensagem
                                    </Button>
                                )}
                                {form.guardianVariants.map((variant, index) => (
                                    <div key={index} className="flex items-start gap-2">
                                        <div className="min-w-0 flex-1">
                                            <Textarea
                                                label={`Mensagem para responsável ${index + 1}`}
                                                value={variant}
                                                rows={2}
                                                maxLength={700}
                                                placeholder="Olá! Lembramos que a consulta de {{primeiro_nome}} está marcada para {{data}} às {{hora}}."
                                                onChange={(event) =>
                                                    updateVariantList(
                                                        'guardianVariants',
                                                        index,
                                                        event.target.value,
                                                    )
                                                }
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            aria-label={`Remover mensagem para responsável ${index + 1}`}
                                            onClick={() => removeVariant('guardianVariants', index)}
                                            className="mt-7 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                        >
                                            <X className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <WhatsAppFormSection
                        title="E-mail alternativo (opcional)"
                        description="Se não for possível entregar pelo WhatsApp, podemos enviar este e-mail. Preencha assunto e conteúdo juntos ou deixe os dois em branco."
                    >
                        <Input
                            label="Assunto do e-mail"
                            value={form.emailSubject}
                            maxLength={200}
                            placeholder="Ex.: Lembrete de consulta — {{data}} às {{hora}}"
                            onChange={(event) =>
                                setForm({ ...form, emailSubject: event.target.value })
                            }
                        />
                        <EmailBodyEditor
                            value={form.emailHtmlBody}
                            onChange={(html) =>
                                setForm((prev) => ({ ...prev, emailHtmlBody: html }))
                            }
                            variables={VARIABLE_OPTIONS}
                        />
                    </WhatsAppFormSection>

                    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                        <div>
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Modelo ativo
                            </p>
                            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                Modelos inativos não podem ser usados em novas automações nem
                                campanhas.
                            </p>
                        </div>
                        <Switch
                            checked={form.isActive}
                            onChange={(checked) => setForm({ ...form, isActive: checked })}
                            ariaLabel="Modelo ativo"
                        />
                    </div>

                    {validation && (
                        <div className="space-y-2">
                            {validation.errors.length > 0 && (
                                <ul className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
                                    {validation.errors.map((message) => (
                                        <li key={message}>• {message}</li>
                                    ))}
                                </ul>
                            )}
                            {validation.warnings.length > 0 && (
                                <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                                    {validation.warnings.map((message) => (
                                        <li key={message}>• {message}</li>
                                    ))}
                                </ul>
                            )}
                            {validation.errors.length === 0 && validation.warnings.length === 0 && (
                                <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                                    Modelo válido: nenhum problema encontrado.
                                </p>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                        <div>
                            {editing && !editing.isSystem && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                                    onClick={() => {
                                        setDeleteTarget(editing);
                                        setEditorOpen(false);
                                        setEditing(null);
                                    }}
                                    leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Excluir modelo
                                </Button>
                            )}
                        </div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeEditor}
                                disabled={saving}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => void handleValidate()}
                                loading={validateMutation.isPending}
                            >
                                Validar
                            </Button>
                            <Button
                                type="button"
                                onClick={() => void handleSave()}
                                loading={saving}
                            >
                                {editing ? 'Salvar alterações' : 'Criar modelo'}
                            </Button>
                        </div>
                    </div>
                </div>
            </Modal>

            <Modal
                open={previewOpen}
                onClose={() => setPreviewOpen(false)}
                title="Pré-visualização do modelo"
                description={
                    preview
                        ? `${preview.template.name} · como a mensagem chega no WhatsApp`
                        : undefined
                }
                size="lg"
            >
                {preview && (
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Mensagens (já com o rodapé configurado)
                            </p>
                            {preview.preview.whatsappVariants.map((text, index) => (
                                <div key={index} className="flex justify-end">
                                    <p className="max-w-[92%] whitespace-pre-line rounded-2xl rounded-br-sm bg-emerald-100 px-3.5 py-2.5 text-sm text-slate-900">
                                        {text}
                                    </p>
                                </div>
                            ))}
                        </div>
                        {preview.preview.guardianVariants.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Para responsável legal
                                </p>
                                {preview.preview.guardianVariants.map((text, index) => (
                                    <div key={index} className="flex justify-end">
                                        <p className="max-w-[92%] whitespace-pre-line rounded-2xl rounded-br-sm bg-emerald-100 px-3.5 py-2.5 text-sm text-slate-900">
                                            {text}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                E-mail alternativo
                            </p>
                            {preview.preview.emailSubject &&
                            preview.preview.emailHtmlBody &&
                            preview.preview.emailHtml ? (
                                <>
                                    <p className="text-sm text-slate-800 dark:text-slate-200">
                                        <span className="text-slate-500 dark:text-slate-400">
                                            Assunto:
                                        </span>{' '}
                                        {preview.preview.emailSubject}
                                    </p>
                                    <iframe
                                        title="Pré-visualização do e-mail"
                                        sandbox=""
                                        srcDoc={preview.preview.emailHtml}
                                        referrerPolicy="no-referrer"
                                        className="h-[420px] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-700"
                                    />
                                </>
                            ) : (
                                <p className="text-sm text-slate-500 dark:text-slate-400">
                                    Este modelo não possui versão por e-mail.
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => void handleDelete()}
                title="Excluir modelo?"
                description={
                    deleteTarget
                        ? `O modelo "${deleteTarget.name}" será removido. Modelos em uso por automações, campanhas ou mensagens não podem ser excluídos — nesse caso, desative-o.`
                        : ''
                }
                confirmLabel="Excluir modelo"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}
