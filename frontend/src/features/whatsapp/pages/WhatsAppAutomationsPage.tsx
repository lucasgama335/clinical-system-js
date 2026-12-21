import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    BadgeCheck,
    BellRing,
    Bot,
    Cake,
    CalendarPlus,
    ChevronDown,
    Info,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    ShieldAlert,
    Star,
    Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
    useCreateAutomationRule,
    useDeleteAutomationRule,
    useUpdateAutomationRule,
    useWhatsAppAutomationRules,
    useWhatsAppFilterOptions,
    useWhatsAppTemplates,
    type SaveAutomationRulePayload,
} from '../api/whatsappApi';
import { WhatsAppFilterSelector } from '../components/WhatsAppFilterSelector';
import {
    WhatsAppFormSection,
    WhatsAppInfoNote,
    WhatsAppPageHeader,
} from '../components/WhatsAppPage';
import type {
    WhatsappAppointmentType,
    WhatsappAutomationRule,
    WhatsappAutomationTrigger,
    WhatsappTemplate,
} from '../schemas/whatsappResponseSchemas';

const TRIGGER_LABELS: Record<WhatsappAutomationTrigger, string> = {
    appointment_created: 'Aviso de agendamento (ao criar a consulta)',
    appointment_confirmation_before: 'Confirmação de consulta (antes da consulta)',
    appointment_reminder_before: 'Lembrete de consulta confirmada (antes da consulta)',
    patient_birthday: 'Aniversário do paciente',
    appointment_completed_after: 'Avaliação pós-consulta (após o atendimento)',
};

const TRIGGER_ORDER: WhatsappAutomationTrigger[] = [
    'appointment_created',
    'appointment_confirmation_before',
    'appointment_reminder_before',
    'patient_birthday',
    'appointment_completed_after',
];

const TRIGGER_ICONS: Record<WhatsappAutomationTrigger, typeof BellRing> = {
    appointment_created: CalendarPlus,
    appointment_confirmation_before: BadgeCheck,
    appointment_reminder_before: BellRing,
    patient_birthday: Cake,
    appointment_completed_after: Star,
};

const PREFERRED_TEMPLATE_SLUG: Record<WhatsappAutomationTrigger, string> = {
    appointment_created: 'appointment-created-notice',
    appointment_confirmation_before: 'appointment-confirm-request',
    appointment_reminder_before: 'appointment-reminder',
    patient_birthday: 'patient-birthday',
    appointment_completed_after: 'post-visit-review',
};

const APPOINTMENT_TYPE_LABELS: Record<WhatsappAppointmentType, string> = {
    consultation: 'Consulta',
    follow_up: 'Retorno',
    evaluation: 'Avaliação',
    procedure: 'Procedimento',
    exam: 'Exame',
    overbooking: 'Encaixe',
    authorized_follow_up: 'Retorno autorizado',
};

const APPOINTMENT_TYPES = Object.keys(APPOINTMENT_TYPE_LABELS) as WhatsappAppointmentType[];

interface RuleFormState {
    name: string;
    trigger: WhatsappAutomationTrigger;
    offsetValue: string;
    offsetUnit: 'hours' | 'minutes' | 'days';
    templateId: string;
    departmentIds: string[];
    professionalIds: string[];
    appointmentTypes: WhatsappAppointmentType[];
    isActive: boolean;
}

const EMPTY_FORM: RuleFormState = {
    name: '',
    trigger: 'appointment_confirmation_before',
    offsetValue: '24',
    offsetUnit: 'hours',
    templateId: '',
    departmentIds: [],
    professionalIds: [],
    appointmentTypes: [],
    isActive: false,
};

function categoryForTrigger(trigger: WhatsappAutomationTrigger): 'alert' | 'recommendation' {
    return trigger === 'appointment_completed_after' || trigger === 'patient_birthday'
        ? 'recommendation'
        : 'alert';
}

function defaultOffsetForTrigger(
    trigger: WhatsappAutomationTrigger,
): Pick<RuleFormState, 'offsetValue' | 'offsetUnit'> {
    switch (trigger) {
        case 'appointment_created':
            return { offsetValue: '0', offsetUnit: 'minutes' };
        case 'patient_birthday':
            return { offsetValue: '0', offsetUnit: 'days' };
        case 'appointment_confirmation_before':
            return { offsetValue: '24', offsetUnit: 'hours' };
        case 'appointment_reminder_before':
            return { offsetValue: '3', offsetUnit: 'hours' };
        case 'appointment_completed_after':
            return { offsetValue: '2', offsetUnit: 'hours' };
    }
}

function formatDuration(offsetMinutes: number): string {
    if (offsetMinutes % 1440 === 0) {
        const days = offsetMinutes / 1440;
        return `${days} ${days === 1 ? 'dia' : 'dias'}`;
    }
    if (offsetMinutes % 60 === 0) {
        const hours = offsetMinutes / 60;
        return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
    }
    return `${offsetMinutes} ${offsetMinutes === 1 ? 'minuto' : 'minutos'}`;
}

function describeRuleTiming(trigger: WhatsappAutomationTrigger, offsetMinutes: number): string {
    switch (trigger) {
        case 'appointment_created':
            return 'Enviada assim que a consulta é marcada.';
        case 'appointment_confirmation_before':
            return `Enviada ${formatDuration(offsetMinutes)} antes da consulta para o paciente confirmar presença.`;
        case 'appointment_reminder_before':
            return `Enviada ${formatDuration(offsetMinutes)} antes da consulta confirmada, como lembrete.`;
        case 'patient_birthday':
            return offsetMinutes === 0
                ? 'Enviada no dia do aniversário do paciente.'
                : `Enviada ${formatDuration(offsetMinutes)} antes do aniversário do paciente.`;
        case 'appointment_completed_after':
            return `Enviada ${formatDuration(offsetMinutes)} após a consulta, pedindo uma avaliação.`;
    }
}

function describeRuleAudience(
    rule: WhatsappAutomationRule,
    departmentNameById: Map<string, string>,
    professionalNameById: Map<string, string>,
): string | null {
    const parts: string[] = [];
    if (rule.departmentIds && rule.departmentIds.length > 0) {
        parts.push(
            `Departamentos: ${rule.departmentIds
                .map((id) => departmentNameById.get(id) ?? 'removido')
                .join(', ')}`,
        );
    }
    if (rule.professionalIds && rule.professionalIds.length > 0) {
        parts.push(
            `Profissionais: ${rule.professionalIds
                .map((id) => professionalNameById.get(id) ?? 'removido')
                .join(', ')}`,
        );
    }
    if (rule.appointmentTypes && rule.appointmentTypes.length > 0) {
        parts.push(
            `Tipos de consulta: ${rule.appointmentTypes
                .map((type) => APPOINTMENT_TYPE_LABELS[type])
                .join(', ')}`,
        );
    }
    return parts.length > 0 ? parts.join(' · ') : null;
}

function eligibleTemplatesFor(
    templates: WhatsappTemplate[],
    trigger: WhatsappAutomationTrigger,
): WhatsappTemplate[] {
    const category = categoryForTrigger(trigger);
    return templates.filter((template) => template.isActive && template.category === category);
}

function defaultTemplateIdFor(
    templates: WhatsappTemplate[],
    trigger: WhatsappAutomationTrigger,
): string {
    const eligible = eligibleTemplatesFor(templates, trigger);
    const preferred = eligible.find(
        (template) => template.slug === PREFERRED_TEMPLATE_SLUG[trigger],
    );
    return (preferred ?? eligible[0])?.id ?? '';
}

export function WhatsAppAutomationsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const canManageRules = can(PERMISSIONS.WHATSAPP_RULES_MANAGE);

    const rulesQuery = useWhatsAppAutomationRules(!loadingPermissions && canManageRules);
    const templatesQuery = useWhatsAppTemplates(!loadingPermissions && canManageRules);
    const optionsQuery = useWhatsAppFilterOptions(!loadingPermissions && canManageRules);
    const createMutation = useCreateAutomationRule();
    const updateMutation = useUpdateAutomationRule();
    const deleteMutation = useDeleteAutomationRule();

    const [formOpen, setFormOpen] = useState(false);
    const [editingRule, setEditingRule] = useState<WhatsappAutomationRule | null>(null);
    const [form, setForm] = useState<RuleFormState>(EMPTY_FORM);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<WhatsappAutomationRule | null>(null);

    if (!loadingPermissions && !canManageRules) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para configurar as automações de WhatsApp."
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

    const isLoading = loadingPermissions || rulesQuery.isLoading || templatesQuery.isLoading;
    const rules = rulesQuery.data ?? [];
    const templates = templatesQuery.data ?? [];
    const templateById = new Map(templates.map((template) => [template.id, template]));
    const departmentsOptions = optionsQuery.data?.departments ?? [];
    const professionalsOptions = optionsQuery.data?.professionals ?? [];
    const departmentNameById = new Map(departmentsOptions.map((item) => [item.id, item.name]));
    const professionalNameById = new Map(professionalsOptions.map((item) => [item.id, item.name]));
    const eligibleTemplates = eligibleTemplatesFor(templates, form.trigger);
    const saving = createMutation.isPending || updateMutation.isPending;

    const openCreate = () => {
        setEditingRule(null);
        setForm({
            ...EMPTY_FORM,
            templateId: defaultTemplateIdFor(templates, EMPTY_FORM.trigger),
        });
        setFiltersOpen(false);
        setFormOpen(true);
    };

    const openEdit = (rule: WhatsappAutomationRule) => {
        let offsetValue: string;
        let offsetUnit: RuleFormState['offsetUnit'];
        if (rule.trigger === 'appointment_created') {
            offsetValue = '0';
            offsetUnit = 'minutes';
        } else if (rule.trigger === 'patient_birthday') {
            offsetValue = String(Math.round(rule.offsetMinutes / 1440));
            offsetUnit = 'days';
        } else {
            const isWholeHours = rule.offsetMinutes % 60 === 0;
            offsetValue = String(isWholeHours ? rule.offsetMinutes / 60 : rule.offsetMinutes);
            offsetUnit = isWholeHours ? 'hours' : 'minutes';
        }
        setEditingRule(rule);
        setForm({
            name: rule.name,
            trigger: rule.trigger,
            offsetValue,
            offsetUnit,
            templateId: rule.templateId,
            departmentIds: rule.departmentIds ?? [],
            professionalIds: rule.professionalIds ?? [],
            appointmentTypes: rule.appointmentTypes ?? [],
            isActive: rule.isActive,
        });
        setFiltersOpen(
            Boolean(
                rule.departmentIds?.length ||
                rule.professionalIds?.length ||
                rule.appointmentTypes?.length,
            ),
        );
        setFormOpen(true);
    };

    const closeForm = () => {
        if (saving) return;
        setFormOpen(false);
        setEditingRule(null);
    };

    const handleTriggerChange = (trigger: WhatsappAutomationTrigger) => {
        const nextTemplates = eligibleTemplatesFor(templates, trigger);
        const stillEligible = nextTemplates.some((template) => template.id === form.templateId);
        setForm({
            ...form,
            trigger,
            ...defaultOffsetForTrigger(trigger),
            templateId: stillEligible ? form.templateId : defaultTemplateIdFor(templates, trigger),
        });
    };

    const handleToggleAppointmentType = (type: WhatsappAppointmentType) => {
        setForm({
            ...form,
            appointmentTypes: form.appointmentTypes.includes(type)
                ? form.appointmentTypes.filter((item) => item !== type)
                : [...form.appointmentTypes, type],
        });
    };

    const handleSubmit = async () => {
        const trimmedName = form.name.trim();
        if (trimmedName.length < 3) {
            addToast({
                variant: 'error',
                title: 'Nome inválido',
                description: 'Informe um nome com pelo menos 3 caracteres para a automação.',
            });
            return;
        }
        let offsetMinutes = 0;
        if (form.trigger === 'patient_birthday') {
            const days = Number(form.offsetValue);
            if (!Number.isInteger(days) || days < 0 || days > 30) {
                addToast({
                    variant: 'error',
                    title: 'Antecedência inválida',
                    description: 'Informe um número inteiro de 0 a 30 dias antes do aniversário.',
                });
                return;
            }
            offsetMinutes = days * 1440;
        } else if (form.trigger !== 'appointment_created') {
            const offset = Number(form.offsetValue);
            if (!Number.isInteger(offset) || offset < 1) {
                addToast({
                    variant: 'error',
                    title: 'Antecedência inválida',
                    description: 'Informe um número inteiro positivo de horas ou minutos.',
                });
                return;
            }
            offsetMinutes = form.offsetUnit === 'hours' ? offset * 60 : offset;
            if (offsetMinutes > 43_200) {
                addToast({
                    variant: 'error',
                    title: 'Antecedência muito longa',
                    description: 'O máximo permitido é de 30 dias (720 horas).',
                });
                return;
            }
        }
        if (!form.templateId) {
            addToast({
                variant: 'error',
                title: 'Selecione um modelo',
                description: 'Escolha um modelo de mensagem ativo para esta automação.',
            });
            return;
        }

        const payload: SaveAutomationRulePayload = {
            name: trimmedName,
            trigger: form.trigger,
            category: categoryForTrigger(form.trigger),
            offsetMinutes,
            templateId: form.templateId,
            departmentIds: form.departmentIds.length > 0 ? form.departmentIds : null,
            professionalIds: form.professionalIds.length > 0 ? form.professionalIds : null,
            appointmentTypes: form.appointmentTypes.length > 0 ? form.appointmentTypes : null,
            isActive: form.isActive,
        };

        try {
            if (editingRule) {
                await updateMutation.mutateAsync({ id: editingRule.id, payload });
                addToast({
                    variant: 'success',
                    title: 'Automação atualizada',
                    description: 'As alterações já valem para os próximos envios.',
                });
            } else {
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Automação criada',
                    description: 'Ative a chave na lista para começar a enviar.',
                });
            }
            setFormOpen(false);
            setEditingRule(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar a automação',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleToggleActive = async (rule: WhatsappAutomationRule) => {
        try {
            await updateMutation.mutateAsync({
                id: rule.id,
                payload: { isActive: !rule.isActive },
            });
            addToast({
                variant: 'success',
                title: rule.isActive ? 'Automação desativada' : 'Automação ativada',
                description: rule.isActive
                    ? 'Nenhuma nova mensagem desta automação será enviada.'
                    : 'As mensagens desta automação começam a ser enviadas no próximo ciclo.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível alterar a automação',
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
                title: 'Automação excluída',
                description: `"${deleteTarget.name}" foi removida.`,
            });
            setDeleteTarget(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a automação',
                description: getApiErrorMessage(error),
            });
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando automações...</span>
            </div>
        );
    }

    if (rulesQuery.isError || templatesQuery.isError) {
        return (
            <EmptyState
                icon={<Bot className="h-6 w-6" aria-hidden="true" />}
                title="Não foi possível carregar as automações"
                description={getApiErrorMessage(
                    rulesQuery.error ?? templatesQuery.error,
                    'Verifique sua conexão e tente novamente.',
                )}
                action={
                    <Button variant="secondary" size="sm" onClick={() => void rulesQuery.refetch()}>
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <WhatsAppPageHeader
                active="automations"
                title="Automações de mensagens"
                description="Mensagens automáticas enviadas aos pacientes em momentos importantes. Ative, desative ou ajuste cada uma."
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void rulesQuery.refetch()}
                            loading={rulesQuery.isFetching}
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
                            Nova automação
                        </Button>
                    </>
                }
            />

            <WhatsAppInfoNote tone="info" icon={<Info className="h-4 w-4" aria-hidden="true" />}>
                As mensagens abaixo são enviadas automaticamente quando o WhatsApp está conectado e
                dentro do horário de envio. Desative o que não quiser usar.
            </WhatsAppInfoNote>

            {rules.length === 0 ? (
                <EmptyState
                    icon={<BellRing className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhuma automação configurada"
                    description="Crie uma automação para enviar mensagens automáticas aos pacientes."
                    action={
                        <Button
                            type="button"
                            size="sm"
                            onClick={openCreate}
                            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Nova automação
                        </Button>
                    }
                />
            ) : (
                <div className="space-y-3">
                    {rules.map((rule) => {
                        const template = templateById.get(rule.templateId);
                        const TriggerIcon = TRIGGER_ICONS[rule.trigger];
                        const audience = describeRuleAudience(
                            rule,
                            departmentNameById,
                            professionalNameById,
                        );
                        return (
                            <article
                                key={rule.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <span
                                            className={cn(
                                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                                                rule.isActive
                                                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
                                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                                            )}
                                        >
                                            <TriggerIcon className="h-5 w-5" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0 space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                                    {rule.name}
                                                </h2>
                                                {rule.isSystem && (
                                                    <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-500/30">
                                                        Padrão do sistema
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                                {describeRuleTiming(
                                                    rule.trigger,
                                                    rule.offsetMinutes,
                                                )}
                                            </p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                                Modelo:{' '}
                                                {template ? template.name : 'não encontrado'}
                                            </p>
                                            {audience && (
                                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                                    {audience}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                                        <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
                                            <Switch
                                                checked={rule.isActive}
                                                onChange={() => void handleToggleActive(rule)}
                                                ariaLabel={`${rule.isActive ? 'Desativar' : 'Ativar'} automação ${rule.name}`}
                                                disabled={updateMutation.isPending}
                                            />
                                            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                                {rule.isActive ? 'Ativa' : 'Inativa'}
                                            </span>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => openEdit(rule)}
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
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            <ModalShell
                open={formOpen}
                title={editingRule ? 'Editar automação' : 'Nova automação'}
                description="Escolha quando a mensagem é enviada, qual modelo será usado e quem deve receber."
                onClose={closeForm}
                dismissible={!saving}
                footerLeading={
                    editingRule && !editingRule.isSystem ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                            onClick={() => {
                                setDeleteTarget(editingRule);
                                setFormOpen(false);
                                setEditingRule(null);
                            }}
                            leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Excluir automação
                        </Button>
                    ) : undefined
                }
                footer={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={closeForm}
                            disabled={saving}
                        >
                            Cancelar
                        </Button>
                        <Button type="button" onClick={() => void handleSubmit()} loading={saving}>
                            {editingRule ? 'Salvar alterações' : 'Criar automação'}
                        </Button>
                    </>
                }
            >
                <div className="space-y-4">
                    <WhatsAppFormSection
                        title="Quando enviar"
                        description="Defina o momento em que a mensagem será enviada ao paciente."
                    >
                        <Input
                            label="Nome da automação"
                            value={form.name}
                            maxLength={120}
                            placeholder="Ex.: Lembrete de consulta 3 horas antes"
                            onChange={(event) => setForm({ ...form, name: event.target.value })}
                        />

                        <Select
                            label="Momento do envio"
                            value={form.trigger}
                            disabled={Boolean(editingRule?.isSystem)}
                            helperText={
                                editingRule?.isSystem
                                    ? 'O momento das automações padrão não pode ser alterado, mas a antecedência, o modelo, os filtros e a ativação são configuráveis.'
                                    : undefined
                            }
                            onChange={(event) =>
                                handleTriggerChange(event.target.value as WhatsappAutomationTrigger)
                            }
                        >
                            {TRIGGER_ORDER.map((trigger) => (
                                <option key={trigger} value={trigger}>
                                    {TRIGGER_LABELS[trigger]}
                                </option>
                            ))}
                        </Select>

                        {form.trigger === 'appointment_created' ? (
                            <p className="rounded-lg bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-500 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-800">
                                O aviso é enviado assim que a consulta é marcada, respeitando o
                                horário de envio e o limite diário.
                            </p>
                        ) : form.trigger === 'patient_birthday' ? (
                            <Input
                                label="Dias antes do aniversário"
                                type="number"
                                min={0}
                                max={30}
                                value={form.offsetValue}
                                helperText="0 = no dia do aniversário. Se cair em dia sem envio, a mensagem sai no último dia útil anterior. Máximo: 30 dias antes."
                                onChange={(event) =>
                                    setForm({ ...form, offsetValue: event.target.value })
                                }
                            />
                        ) : (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Input
                                    label={
                                        form.trigger === 'appointment_completed_after'
                                            ? 'Tempo após o atendimento'
                                            : 'Antecedência'
                                    }
                                    type="number"
                                    min={1}
                                    value={form.offsetValue}
                                    helperText={
                                        form.trigger === 'appointment_completed_after'
                                            ? 'Tempo depois da consulta terminar. Máximo de 1 pedido de avaliação por paciente a cada 90 dias.'
                                            : form.trigger === 'appointment_confirmation_before'
                                              ? 'Tempo antes da consulta. Padrão: 1 dia.'
                                              : 'Tempo antes da consulta confirmada. Padrão: 3 horas.'
                                    }
                                    onChange={(event) =>
                                        setForm({ ...form, offsetValue: event.target.value })
                                    }
                                />
                                <Select
                                    label="Unidade"
                                    value={form.offsetUnit}
                                    onChange={(event) =>
                                        setForm({
                                            ...form,
                                            offsetUnit: event.target
                                                .value as RuleFormState['offsetUnit'],
                                        })
                                    }
                                >
                                    <option value="hours">Horas</option>
                                    <option value="minutes">Minutos</option>
                                </Select>
                            </div>
                        )}
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Mensagem"
                        description="Escolha o modelo de texto que será enviado. Você pode editar os textos na aba Modelos."
                    >
                        <Select
                            label="Modelo de mensagem"
                            value={form.templateId}
                            helperText={
                                eligibleTemplates.length === 0
                                    ? 'Nenhum modelo ativo disponível para este tipo de automação. Crie ou ative um em Modelos.'
                                    : undefined
                            }
                            error={
                                eligibleTemplates.length === 0
                                    ? 'Não há modelo ativo disponível para este momento do envio.'
                                    : undefined
                            }
                            onChange={(event) =>
                                setForm({ ...form, templateId: event.target.value })
                            }
                        >
                            {eligibleTemplates.length === 0 && (
                                <option value="">Nenhum modelo disponível</option>
                            )}
                            {eligibleTemplates.map((template) => (
                                <option key={template.id} value={template.id}>
                                    {template.name}
                                </option>
                            ))}
                        </Select>
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Quem recebe"
                        description="Por padrão, vale para todos os pacientes. Se quiser, restrinja por tipo de consulta, departamento ou profissional."
                    >
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setFiltersOpen((current) => !current)}
                            aria-expanded={filtersOpen}
                            leftIcon={
                                <ChevronDown
                                    className={cn(
                                        'h-3.5 w-3.5 transition-transform',
                                        filtersOpen && 'rotate-180',
                                    )}
                                    aria-hidden="true"
                                />
                            }
                        >
                            {filtersOpen ? 'Ocultar filtros' : 'Escolher filtros (opcional)'}
                        </Button>

                        {filtersOpen && (
                            <div className="space-y-4">
                                <fieldset className="space-y-2">
                                    <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                        Tipos de consulta
                                    </legend>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Deixe todos desmarcados para valer para qualquer tipo de
                                        agendamento.
                                    </p>
                                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                        {APPOINTMENT_TYPES.map((type) => (
                                            <label
                                                key={type}
                                                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={form.appointmentTypes.includes(type)}
                                                    onChange={() =>
                                                        handleToggleAppointmentType(type)
                                                    }
                                                    className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600 dark:border-slate-600"
                                                />
                                                <span>{APPOINTMENT_TYPE_LABELS[type]}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>

                                <WhatsAppFilterSelector
                                    departments={departmentsOptions}
                                    professionals={professionalsOptions}
                                    selectedDepartmentIds={form.departmentIds}
                                    selectedProfessionalIds={form.professionalIds}
                                    onChangeDepartments={(ids) =>
                                        setForm({ ...form, departmentIds: ids })
                                    }
                                    onChangeProfessionals={(ids) =>
                                        setForm({ ...form, professionalIds: ids })
                                    }
                                    isLoading={optionsQuery.isLoading}
                                    isError={optionsQuery.isError}
                                />
                            </div>
                        )}
                    </WhatsAppFormSection>

                    <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                        <div>
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Automação ativa
                            </p>
                            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                Quando ativa, as mensagens desta automação são enviadas
                                automaticamente quando o WhatsApp estiver conectado.
                            </p>
                        </div>
                        <Switch
                            checked={form.isActive}
                            onChange={(checked) => setForm({ ...form, isActive: checked })}
                            ariaLabel="Automação ativa"
                        />
                    </div>
                </div>
            </ModalShell>

            <ConfirmDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => void handleDelete()}
                title="Excluir automação?"
                description={
                    deleteTarget
                        ? `A automação "${deleteTarget.name}" será excluída. Mensagens já programadas continuam sendo enviadas.`
                        : ''
                }
                confirmLabel="Excluir automação"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}

function ModalShell({
    open,
    title,
    description,
    onClose,
    dismissible,
    footer,
    footerLeading,
    children,
}: {
    open: boolean;
    title: string;
    description: string;
    onClose: () => void;
    dismissible: boolean;
    footer: ReactNode;
    footerLeading?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title}
            description={description}
            size="lg"
            dismissible={dismissible}
        >
            <div className="space-y-5">
                {children}
                <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                    <div>{footerLeading}</div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        {footer}
                    </div>
                </div>
            </div>
        </Modal>
    );
}
