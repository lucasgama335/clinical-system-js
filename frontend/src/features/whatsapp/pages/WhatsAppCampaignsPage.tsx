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
import { formatDateTime } from '@/shared/utils/date';
import {
    Calculator,
    ChevronDown,
    Loader2,
    Megaphone,
    Pause,
    Play,
    Plus,
    RefreshCw,
    ShieldAlert,
    XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import {
    useCreateWhatsAppCampaign,
    useEstimateWhatsAppCampaign,
    useWhatsAppCampaignAction,
    useWhatsAppCampaigns,
    useWhatsAppFilterOptions,
    useWhatsAppTemplates,
    type EstimateWhatsAppCampaignPayload,
} from '../api/whatsappApi';
import { WhatsAppFilterSelector } from '../components/WhatsAppFilterSelector';
import { WhatsAppFormSection, WhatsAppPageHeader } from '../components/WhatsAppPage';
import type {
    WhatsappCampaign,
    WhatsappCampaignEstimate,
    WhatsappCampaignFilters,
    WhatsappCampaignStatus,
    WhatsappTemplate,
} from '../schemas/whatsappResponseSchemas';

type CampaignCategory = 'recommendation' | 'recall';

const CATEGORY_META: Record<CampaignCategory, { label: string; badgeClass: string }> = {
    recall: {
        label: 'Chamada de retorno',
        badgeClass:
            'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    },
    recommendation: {
        label: 'Recomendação',
        badgeClass:
            'bg-teal-50 text-teal-700 ring-teal-200/70 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-500/30',
    },
};

const STATUS_META: Record<WhatsappCampaignStatus, { label: string; badgeClass: string }> = {
    draft: {
        label: 'Rascunho',
        badgeClass:
            'bg-slate-100 text-slate-600 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    },
    running: {
        label: 'Em andamento',
        badgeClass:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    },
    paused: {
        label: 'Pausada',
        badgeClass:
            'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    },
    completed: {
        label: 'Concluída',
        badgeClass:
            'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30',
    },
    cancelled: {
        label: 'Cancelada',
        badgeClass:
            'bg-slate-100 text-slate-600 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    },
};

interface CampaignFormState {
    name: string;
    category: CampaignCategory;
    templateId: string;
    inactiveDaysMin: string;
    inactiveDaysMax: string;
    coverageType: '' | 'particular' | 'convenio';
    excludeWithFutureAppointment: boolean;
    maxRecipients: string;
    departmentIds: string[];
    professionalIds: string[];
}

const EMPTY_FORM: CampaignFormState = {
    name: '',
    category: 'recall',
    templateId: '',
    inactiveDaysMin: '180',
    inactiveDaysMax: '365',
    coverageType: '',
    excludeWithFutureAppointment: true,
    maxRecipients: '100',
    departmentIds: [],
    professionalIds: [],
};

function eligibleTemplatesFor(
    templates: WhatsappTemplate[],
    category: CampaignCategory,
): WhatsappTemplate[] {
    return templates.filter((template) => template.isActive && template.category === category);
}

function parseOptionalDays(raw: string): number | undefined {
    const trimmed = raw.trim();
    if (trimmed === '') return undefined;
    const value = Number(trimmed);
    return Number.isInteger(value) && value >= 0 ? value : undefined;
}

function buildFilters(form: CampaignFormState): WhatsappCampaignFilters {
    return {
        inactiveDaysMin: parseOptionalDays(form.inactiveDaysMin) ?? null,
        inactiveDaysMax: parseOptionalDays(form.inactiveDaysMax) ?? null,
        coverageTypes: form.coverageType ? [form.coverageType] : null,
        excludeWithFutureAppointment: form.excludeWithFutureAppointment,
        departmentIds: form.departmentIds.length > 0 ? form.departmentIds : null,
        professionalIds: form.professionalIds.length > 0 ? form.professionalIds : null,
    };
}

function describeFilters(
    filters: WhatsappCampaignFilters,
    departmentNameById?: Map<string, string>,
    professionalNameById?: Map<string, string>,
): string {
    const parts: string[] = [];
    if (filters.departmentIds && filters.departmentIds.length > 0) {
        parts.push(
            `Departamentos: ${filters.departmentIds
                .map((id) => departmentNameById?.get(id) ?? 'removido')
                .join(', ')}`,
        );
    }
    if (filters.professionalIds && filters.professionalIds.length > 0) {
        parts.push(
            `Profissionais: ${filters.professionalIds
                .map((id) => professionalNameById?.get(id) ?? 'removido')
                .join(', ')}`,
        );
    }
    if (filters.inactiveDaysMin !== null && filters.inactiveDaysMin !== undefined) {
        parts.push(`mín. ${filters.inactiveDaysMin} dias sem consulta`);
    }
    if (filters.inactiveDaysMax !== null && filters.inactiveDaysMax !== undefined) {
        parts.push(`máx. ${filters.inactiveDaysMax} dias`);
    }
    if (filters.coverageTypes && filters.coverageTypes.length > 0) {
        parts.push(
            filters.coverageTypes
                .map((type) => (type === 'particular' ? 'Particular' : 'Convênio'))
                .join('/'),
        );
    }
    if (filters.excludeWithFutureAppointment !== false) {
        parts.push('sem consulta futura');
    }
    return parts.length > 0 ? parts.join(' · ') : 'Todos os pacientes com consentimento ativo';
}

export function WhatsAppCampaignsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const canManageCampaigns = can(PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE);

    const campaignsQuery = useWhatsAppCampaigns(!loadingPermissions && canManageCampaigns);
    const templatesQuery = useWhatsAppTemplates(!loadingPermissions && canManageCampaigns);
    const optionsQuery = useWhatsAppFilterOptions(!loadingPermissions && canManageCampaigns);
    const estimateMutation = useEstimateWhatsAppCampaign();
    const createMutation = useCreateWhatsAppCampaign();
    const actionMutation = useWhatsAppCampaignAction();

    const [formOpen, setFormOpen] = useState(false);
    const [form, setForm] = useState<CampaignFormState>(EMPTY_FORM);
    const [estimate, setEstimate] = useState<WhatsappCampaignEstimate | null>(null);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [cancelTarget, setCancelTarget] = useState<WhatsappCampaign | null>(null);

    if (!loadingPermissions && !canManageCampaigns) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para criar e acompanhar campanhas de WhatsApp."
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

    const isLoading = loadingPermissions || campaignsQuery.isLoading || templatesQuery.isLoading;
    const campaigns = campaignsQuery.data ?? [];
    const templates = templatesQuery.data ?? [];
    const templateById = new Map(templates.map((template) => [template.id, template]));
    const departmentsOptions = optionsQuery.data?.departments ?? [];
    const professionalsOptions = optionsQuery.data?.professionals ?? [];
    const departmentNameById = new Map(departmentsOptions.map((item) => [item.id, item.name]));
    const professionalNameById = new Map(professionalsOptions.map((item) => [item.id, item.name]));
    const eligibleTemplates = eligibleTemplatesFor(templates, form.category);

    const openCreate = () => {
        // Se ainda não houver modelo ativo de chamada de retorno, abre em recomendação para
        // não exibir um erro já na abertura do formulário.
        const hasRecallTemplates = eligibleTemplatesFor(templates, 'recall').length > 0;
        const initialCategory: CampaignCategory = hasRecallTemplates ? 'recall' : 'recommendation';
        const defaultTemplates = eligibleTemplatesFor(templates, initialCategory);
        setForm({
            ...EMPTY_FORM,
            category: initialCategory,
            templateId: defaultTemplates[0]?.id ?? '',
            inactiveDaysMin: initialCategory === 'recall' ? '180' : '',
            inactiveDaysMax: initialCategory === 'recall' ? '365' : '',
        });
        setEstimate(null);
        setFiltersOpen(false);
        setFormOpen(true);
    };

    const closeCreate = () => {
        if (createMutation.isPending) return;
        setFormOpen(false);
        setEstimate(null);
    };

    const handleCategoryChange = (category: CampaignCategory) => {
        const nextTemplates = eligibleTemplatesFor(templates, category);
        const stillEligible = nextTemplates.some((template) => template.id === form.templateId);
        setEstimate(null);
        setForm({
            ...form,
            category,
            templateId: stillEligible ? form.templateId : (nextTemplates[0]?.id ?? ''),
            inactiveDaysMin: category === 'recall' ? '180' : '',
            inactiveDaysMax: category === 'recall' ? '365' : '',
        });
    };

    const validateForm = (): string | null => {
        if (form.name.trim().length < 3)
            return 'Informe um nome com pelo menos 3 caracteres para a campanha.';
        if (!form.templateId) return 'Selecione um template ativo da categoria correspondente.';
        const maxRecipients = Number(form.maxRecipients);
        if (!Number.isInteger(maxRecipients) || maxRecipients < 1 || maxRecipients > 300) {
            return 'O limite de destinatários deve ser um número inteiro entre 1 e 300.';
        }
        for (const [label, raw] of [
            ['dias mínimo', form.inactiveDaysMin],
            ['dias máximo', form.inactiveDaysMax],
        ] as const) {
            const trimmed = raw.trim();
            if (trimmed !== '') {
                const value = Number(trimmed);
                if (!Number.isInteger(value) || value < 0 || value > 3650) {
                    return `O campo de ${label} deve ser um número inteiro entre 0 e 3650, ou ficar vazio.`;
                }
            }
        }
        const min = parseOptionalDays(form.inactiveDaysMin);
        const max = parseOptionalDays(form.inactiveDaysMax);
        if (min !== undefined && max !== undefined && min > max) {
            return 'A quantidade mínima de dias sem consulta não pode ser maior que a máxima.';
        }
        return null;
    };

    const buildEstimatePayload = (): EstimateWhatsAppCampaignPayload => ({
        category: form.category,
        filters: buildFilters(form),
    });

    const handleEstimate = async () => {
        try {
            const result = await estimateMutation.mutateAsync(buildEstimatePayload());
            setEstimate(result);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível calcular a estimativa',
                description: getApiErrorMessage(error),
            });
        }
    };

    const inFlightRef = useRef(false);

    const handleCreate = async () => {
        if (inFlightRef.current) return;
        const validationError = validateForm();
        if (validationError) {
            addToast({
                variant: 'error',
                title: 'Revise os dados da campanha',
                description: validationError,
            });
            return;
        }
        inFlightRef.current = true;
        try {
            await createMutation.mutateAsync({
                name: form.name.trim(),
                category: form.category,
                templateId: form.templateId,
                filters: buildFilters(form),
                maxRecipients: Number(form.maxRecipients),
            });
            addToast({
                variant: 'success',
                title: 'Campanha salva como rascunho',
                description:
                    'Revise os dados e clique em Iniciar quando quiser começar os envios. As mensagens saem aos poucos, respeitando o limite diário.',
            });
            setFormOpen(false);
            setEstimate(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível criar a campanha',
                description: getApiErrorMessage(error),
            });
        } finally {
            inFlightRef.current = false;
        }
    };

    const handleAction = async (
        campaign: WhatsappCampaign,
        action: 'start' | 'pause' | 'cancel',
    ) => {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        setCancelTarget(null);
        try {
            await actionMutation.mutateAsync({ id: campaign.id, action });
            const messages: Record<typeof action, string> = {
                start: 'Campanha iniciada: as mensagens serão enviadas aos poucos, respeitando o limite diário.',
                pause: 'Campanha pausada: nenhuma nova mensagem será enviada até você retomar.',
                cancel: 'Campanha cancelada: as mensagens pendentes não serão enviadas.',
            };
            addToast({
                variant: 'success',
                title: 'Campanha atualizada',
                description: messages[action],
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível concluir a ação',
                description: getApiErrorMessage(error),
            });
        } finally {
            inFlightRef.current = false;
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando campanhas...</span>
            </div>
        );
    }

    if (campaignsQuery.isError || templatesQuery.isError) {
        return (
            <EmptyState
                icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
                title="Não foi possível carregar as campanhas"
                description={getApiErrorMessage(
                    campaignsQuery.error ?? templatesQuery.error,
                    'Verifique se a API está no ar e tente novamente.',
                )}
                action={
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void campaignsQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    const excludedItems = estimate
        ? (
              [
                  ['Sem autorização para receber', estimate.excluded.noOptIn],
                  ['Pediu para não receber', estimate.excluded.optedOut],
                  ['Sem conta no WhatsApp', estimate.excluded.noWhatsappAccount],
                  ['Telefone inválido', estimate.excluded.invalidPhone],
                  ['Em pausa entre mensagens', estimate.excluded.fatigueCooldown],
                  ['Limite de chamadas ignoradas', estimate.excluded.ignoredRecallsLimit],
                  ['Já tem consulta marcada', estimate.excluded.hasFutureAppointment],
              ] as const
          ).filter(([, value]) => value > 0)
        : [];

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <WhatsAppPageHeader
                active="campaigns"
                title="Campanhas de mensagens"
                description="Envie uma mensagem para um grupo de pacientes, como um convite de retorno ou uma recomendação. Os envios acontecem aos poucos e respeitam o limite diário."
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void campaignsQuery.refetch()}
                            loading={campaignsQuery.isFetching}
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
                            Nova campanha
                        </Button>
                    </>
                }
            />

            {campaigns.length === 0 ? (
                <EmptyState
                    icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhuma campanha criada"
                    description="Crie uma campanha para convidar pacientes para retornar ou enviar uma recomendação. Os envios saem aos poucos ao longo dos dias."
                    action={
                        <Button
                            type="button"
                            size="sm"
                            onClick={openCreate}
                            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Nova campanha
                        </Button>
                    }
                />
            ) : (
                <div className="space-y-3">
                    {campaigns.map((campaign) => {
                        const categoryMeta = CATEGORY_META[campaign.category];
                        const statusMeta = STATUS_META[campaign.status];
                        const template = templateById.get(campaign.templateId);
                        const sentOk =
                            campaign.stats.sent + campaign.stats.delivered + campaign.stats.read;
                        const delivered = campaign.stats.delivered + campaign.stats.read;
                        const failed =
                            campaign.stats.failed + campaign.stats.dead + campaign.stats.skipped;
                        const progressTotal = Math.max(1, campaign.maxRecipients);
                        const progressPercent = Math.min(
                            100,
                            Math.round((campaign.stats.total / progressTotal) * 100),
                        );
                        const busy = actionMutation.isPending;
                        return (
                            <article
                                key={campaign.id}
                                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                                {campaign.name}
                                            </h2>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
                                                    categoryMeta.badgeClass,
                                                )}
                                            >
                                                {categoryMeta.label}
                                            </span>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
                                                    statusMeta.badgeClass,
                                                )}
                                            >
                                                {statusMeta.label}
                                            </span>
                                        </div>
                                        <p className="text-sm text-slate-600 dark:text-slate-300">
                                            Modelo:{' '}
                                            {template ? template.name : 'Modelo não encontrado'} ·
                                            Até {campaign.maxRecipients} pacientes
                                        </p>
                                        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                            Quem recebe:{' '}
                                            {describeFilters(
                                                campaign.filters,
                                                departmentNameById,
                                                professionalNameById,
                                            )}
                                        </p>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap gap-2">
                                        {(campaign.status === 'draft' ||
                                            campaign.status === 'paused') && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() => void handleAction(campaign, 'start')}
                                                disabled={busy}
                                                leftIcon={
                                                    <Play
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                {campaign.status === 'draft'
                                                    ? 'Iniciar'
                                                    : 'Retomar'}
                                            </Button>
                                        )}
                                        {campaign.status === 'running' && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => void handleAction(campaign, 'pause')}
                                                disabled={busy}
                                                leftIcon={
                                                    <Pause
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                Pausar
                                            </Button>
                                        )}
                                        {(campaign.status === 'draft' ||
                                            campaign.status === 'running' ||
                                            campaign.status === 'paused') && (
                                            <Button
                                                type="button"
                                                variant="danger"
                                                size="sm"
                                                onClick={() => setCancelTarget(campaign)}
                                                disabled={busy}
                                                leftIcon={
                                                    <XCircle
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                Cancelar
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                                        <span>
                                            {campaign.stats.total} de {campaign.maxRecipients}{' '}
                                            destinatários enfileirados
                                        </span>
                                        <span className="font-mono tabular-nums">
                                            {progressPercent}%
                                        </span>
                                    </div>
                                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                        <div
                                            className="h-full rounded-full bg-brand-600 dark:bg-brand-500"
                                            style={{ width: `${progressPercent}%` }}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                                    {(
                                        [
                                            [
                                                'Na fila',
                                                campaign.stats.pending + campaign.stats.processing,
                                            ],
                                            ['Enviadas', sentOk],
                                            ['Entregues', delivered],
                                            ['Falhas e puladas', failed],
                                        ] as const
                                    ).map(([label, value]) => (
                                        <div
                                            key={label}
                                            className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-800 dark:bg-slate-950/40"
                                        >
                                            <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                                                {value}
                                            </p>
                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {label}
                                            </p>
                                        </div>
                                    ))}
                                </div>

                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {campaign.startedAt
                                        ? `Iniciada em ${formatDateTime(campaign.startedAt)}`
                                        : 'Ainda não iniciada'}
                                    {campaign.completedAt
                                        ? ` · Encerrada em ${formatDateTime(campaign.completedAt)}`
                                        : ''}
                                    {' · '}Criada em {formatDateTime(campaign.createdAt)}
                                </p>
                            </article>
                        );
                    })}
                </div>
            )}

            <Modal
                open={formOpen}
                onClose={closeCreate}
                title="Nova campanha de mensagens"
                description="Escolha quem deve receber e qual mensagem será enviada. A campanha é salva como rascunho para você revisar antes de iniciar."
                size="lg"
                dismissible={!createMutation.isPending}
            >
                <div className="space-y-4">
                    <WhatsAppFormSection
                        title="Identificação"
                        description="Dê um nome para encontrar a campanha depois e escolha o tipo de mensagem."
                    >
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Nome da campanha"
                                value={form.name}
                                maxLength={120}
                                placeholder="Ex.: Retorno de pacientes inativos"
                                onChange={(event) => setForm({ ...form, name: event.target.value })}
                            />
                            <Select
                                label="Tipo de campanha"
                                value={form.category}
                                helperText="Retorno convida o paciente a marcar uma nova consulta; recomendação envia uma orientação."
                                onChange={(event) =>
                                    handleCategoryChange(event.target.value as CampaignCategory)
                                }
                            >
                                <option value="recall">Chamada de retorno</option>
                                <option value="recommendation">Recomendação</option>
                            </Select>
                        </div>
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Mensagem"
                        description="Escolha o modelo de texto que será enviado. Os textos podem ser editados na aba Modelos."
                    >
                        <Select
                            label="Modelo de mensagem"
                            value={form.templateId}
                            helperText={
                                eligibleTemplates.length === 0
                                    ? 'Crie um modelo ativo com este tipo na aba Modelos ou escolha outro tipo de campanha.'
                                    : undefined
                            }
                            error={
                                eligibleTemplates.length === 0
                                    ? 'Ainda não há modelo ativo para este tipo de campanha.'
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
                        title="Quem deve receber"
                        description="Escolha o perfil dos pacientes. O sistema só envia para quem autorizou o recebimento de mensagens."
                    >
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Dias sem consulta (mínimo)"
                                type="number"
                                min={0}
                                max={3650}
                                value={form.inactiveDaysMin}
                                placeholder="Vazio = sem mínimo"
                                helperText="Conta a partir da última consulta concluída."
                                onChange={(event) => {
                                    setEstimate(null);
                                    setForm({ ...form, inactiveDaysMin: event.target.value });
                                }}
                            />
                            <Input
                                label="Dias sem consulta (máximo)"
                                type="number"
                                min={0}
                                max={3650}
                                value={form.inactiveDaysMax}
                                placeholder="Vazio = sem máximo"
                                onChange={(event) => {
                                    setEstimate(null);
                                    setForm({ ...form, inactiveDaysMax: event.target.value });
                                }}
                            />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Select
                                label="Tipo de atendimento"
                                value={form.coverageType}
                                onChange={(event) => {
                                    setEstimate(null);
                                    setForm({
                                        ...form,
                                        coverageType: event.target
                                            .value as CampaignFormState['coverageType'],
                                    });
                                }}
                            >
                                <option value="">Todos</option>
                                <option value="particular">Particular</option>
                                <option value="convenio">Convênio</option>
                            </Select>
                            <Input
                                label="Limite de pacientes"
                                type="number"
                                min={1}
                                max={300}
                                value={form.maxRecipients}
                                helperText="Máximo de 300 pacientes por campanha."
                                onChange={(event) =>
                                    setForm({ ...form, maxRecipients: event.target.value })
                                }
                            />
                        </div>
                        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Não enviar para quem já tem consulta marcada
                                </p>
                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Recomendado para chamadas de retorno: evita convidar quem já
                                    está com consulta futura agendada.
                                </p>
                            </div>
                            <Switch
                                checked={form.excludeWithFutureAppointment}
                                onChange={(checked) => {
                                    setEstimate(null);
                                    setForm({ ...form, excludeWithFutureAppointment: checked });
                                }}
                                ariaLabel="Não enviar para quem já tem consulta marcada"
                            />
                        </div>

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
                            {filtersOpen
                                ? 'Ocultar filtros de departamento e profissional'
                                : 'Filtrar por departamento ou profissional (opcional)'}
                        </Button>

                        {filtersOpen && (
                            <div className="space-y-3">
                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Considera pacientes cuja última consulta concluída foi nos
                                    departamentos ou com os profissionais selecionados. Sem seleção,
                                    vale para todos.
                                </p>
                                <WhatsAppFilterSelector
                                    departments={departmentsOptions}
                                    professionals={professionalsOptions}
                                    selectedDepartmentIds={form.departmentIds}
                                    selectedProfessionalIds={form.professionalIds}
                                    onChangeDepartments={(ids) => {
                                        setEstimate(null);
                                        setForm({ ...form, departmentIds: ids });
                                    }}
                                    onChangeProfessionals={(ids) => {
                                        setEstimate(null);
                                        setForm({ ...form, professionalIds: ids });
                                    }}
                                    isLoading={optionsQuery.isLoading}
                                    isError={optionsQuery.isError}
                                />
                            </div>
                        )}
                    </WhatsAppFormSection>

                    {estimate && (
                        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                <p className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                                    {estimate.eligible} paciente(s)
                                </p>
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    {estimate.eligible === 0
                                        ? '— nenhum paciente atende aos filtros escolhidos.'
                                        : estimate.dailyLimit === null
                                          ? `devem receber a mensagem. O envio leva cerca de ${estimate.estimatedDays} dia(s); esta categoria está sem limite diário próprio.`
                                          : `devem receber a mensagem. O envio deve levar cerca de ${estimate.estimatedDays} dia(s), respeitando o limite diário de ${estimate.dailyLimit} mensagens.`}
                                </p>
                            </div>
                            {excludedItems.length > 0 && (
                                <ul className="grid grid-cols-1 gap-1 text-xs text-slate-600 sm:grid-cols-2 dark:text-slate-300">
                                    {excludedItems.map(([label, value]) => (
                                        <li key={label}>
                                            • {value}: {label}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={closeCreate}
                            disabled={createMutation.isPending}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void handleEstimate()}
                            loading={estimateMutation.isPending}
                            leftIcon={<Calculator className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Ver quantos recebem
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleCreate()}
                            loading={createMutation.isPending}
                        >
                            Salvar rascunho
                        </Button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                open={cancelTarget !== null}
                onClose={() => setCancelTarget(null)}
                onConfirm={() => {
                    if (cancelTarget) void handleAction(cancelTarget, 'cancel');
                }}
                title="Cancelar campanha?"
                description={
                    cancelTarget
                        ? `A campanha "${cancelTarget.name}" será encerrada e os itens ainda pendentes na fila serão cancelados. Mensagens já enviadas não são afetadas.`
                        : ''
                }
                confirmLabel="Cancelar campanha"
                cancelLabel="Manter campanha"
                variant="danger"
                loading={actionMutation.isPending}
            />
        </div>
    );
}
