import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Select } from '@/shared/components/ui/FormFields';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { History, Loader2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
    useCancelWhatsAppMessage,
    useWhatsAppMessages,
    useWhatsAppMetricsSummary,
} from '../api/whatsappApi';
import { WhatsAppPageHeader } from '../components/WhatsAppPage';
import type { WhatsappMessageItem, WhatsappOutboxStatus } from '../schemas/whatsappResponseSchemas';

const STATUS_META: Record<WhatsappOutboxStatus, { label: string; className: string }> = {
    pending: {
        label: 'Na fila',
        className:
            'bg-slate-100 text-slate-700 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    },
    processing: {
        label: 'Enviando',
        className:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    },
    sent: {
        label: 'Enviada',
        className:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    },
    delivered: {
        label: 'Entregue',
        className:
            'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30',
    },
    read: {
        label: 'Lida',
        className:
            'bg-emerald-50 text-emerald-800 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-100 dark:ring-emerald-500/30',
    },
    failed: {
        label: 'Falhou',
        className:
            'bg-red-50 text-red-700 ring-red-200/70 dark:bg-red-500/15 dark:text-red-200 dark:ring-red-500/30',
    },
    dead: {
        label: 'Falhou definitivamente',
        className:
            'bg-red-50 text-red-800 ring-red-200/70 dark:bg-red-500/15 dark:text-red-200 dark:ring-red-500/30',
    },
    cancelled: {
        label: 'Cancelada',
        className:
            'bg-slate-100 text-slate-600 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    },
    skipped: {
        label: 'Não enviada',
        className:
            'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    },
};

const CATEGORY_LABELS: Record<string, string> = {
    alert: 'Aviso',
    recommendation: 'Recomendação',
    recall: 'Retorno',
};

const SKIP_REASON_LABELS: Record<string, string> = {
    no_opt_in: 'Sem autorização para receber',
    opted_out: 'Pediu para não receber',
    no_whatsapp_account: 'Sem conta no WhatsApp',
    invalid_phone_format: 'Telefone inválido',
    missing_guardian_phone: 'Responsável sem telefone',
    fatigue_cooldown: 'Pausa entre mensagens',
    ignored_recalls_limit: 'Limite de chamadas ignoradas',
    appointment_changed: 'Consulta alterada ou cancelada',
    appointment_already_confirmed: 'Consulta já confirmada',
    appointment_not_confirmed: 'Consulta não está confirmada',
    expired: 'Expirou antes do envio',
    patient_deleted: 'Paciente excluído',
    dev_recipient_not_allowed: 'Número bloqueado em testes',
    template_unavailable: 'Modelo indisponível',
    session_unavailable: 'WhatsApp indisponível',
    review_link_missing: 'Link de avaliação não configurado',
};

const PERIOD_OPTIONS = [
    { value: '7', label: 'Últimos 7 dias' },
    { value: '30', label: 'Últimos 30 dias' },
    { value: '90', label: 'Últimos 90 dias' },
    { value: 'all', label: 'Todo o histórico retido' },
] as const;

const PAGE_SIZE = 20;
const DEFAULT_PERIOD = '30';
const INITIAL_FROM_ISO = new Date(Date.now() - 30 * 86_400_000).toISOString();

function computeFromIso(periodValue: string): string | undefined {
    if (periodValue === 'all') {
        return undefined;
    }
    return new Date(Date.now() - Number(periodValue) * 86_400_000).toISOString();
}

function MetricCard({
    label,
    value,
    hint,
}: {
    label: string;
    value: string | number;
    hint?: string;
}) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {label}
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {value}
            </p>
            {hint && <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
    );
}

export function WhatsAppMessagesPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const canShowMessages = can(PERMISSIONS.WHATSAPP_MESSAGES_SHOW);
    const canCancelMessages = canShowMessages && can(PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE);

    const [period, setPeriod] = useState<string>(DEFAULT_PERIOD);
    const [fromIso, setFromIso] = useState<string | undefined>(INITIAL_FROM_ISO);
    const [statusFilter, setStatusFilter] = useState<string>('');
    const [categoryFilter, setCategoryFilter] = useState<string>('');
    const [page, setPage] = useState(1);
    const [cancelTarget, setCancelTarget] = useState<WhatsappMessageItem | null>(null);

    const handlePeriodChange = (nextPeriod: string) => {
        setPeriod(nextPeriod);
        setFromIso(computeFromIso(nextPeriod));
        setPage(1);
    };

    const messagesQuery = useWhatsAppMessages(
        {
            page,
            limit: PAGE_SIZE,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(categoryFilter ? { category: categoryFilter } : {}),
            ...(fromIso ? { from: fromIso } : {}),
        },
        !loadingPermissions && canShowMessages,
    );
    const metricsQuery = useWhatsAppMetricsSummary(
        fromIso ? { from: fromIso } : {},
        !loadingPermissions && canShowMessages,
    );
    const cancelMutation = useCancelWhatsAppMessage();

    if (!loadingPermissions && !canShowMessages) {
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para visualizar o histórico e as métricas de mensagens."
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

    const handleCancel = async () => {
        if (!cancelTarget) return;
        try {
            await cancelMutation.mutateAsync(cancelTarget.id);
            addToast({
                variant: 'success',
                title: 'Mensagem cancelada',
                description: 'O item pendente foi retirado da fila e não será enviado.',
            });
            setCancelTarget(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível cancelar a mensagem',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleRefresh = () => {
        void messagesQuery.refetch();
        void metricsQuery.refetch();
    };

    if (loadingPermissions || (messagesQuery.isLoading && metricsQuery.isLoading)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando histórico de mensagens...</span>
            </div>
        );
    }

    const metrics = metricsQuery.data;
    const messages = messagesQuery.data?.messages ?? [];
    const meta = messagesQuery.data?.meta;
    const refreshing = messagesQuery.isFetching || metricsQuery.isFetching;

    const failedAndSkipped = metrics ? metrics.failedTotal + metrics.skippedTotal : 0;

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <WhatsAppPageHeader
                active="messages"
                title="Histórico de mensagens"
                description="Veja o que já foi enviado, entregue, lido ou cancelado. O histórico é limpo automaticamente após o prazo de retenção (padrão: 90 dias)."
                actions={
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleRefresh}
                        loading={refreshing}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Atualizar
                    </Button>
                }
            />

            {metricsQuery.isError && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    Não foi possível carregar as métricas: {getApiErrorMessage(metricsQuery.error)}
                </div>
            )}

            {metrics && (
                <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <MetricCard
                            label="Mensagens"
                            value={metrics.total}
                            hint="No período selecionado"
                        />
                        <MetricCard
                            label="Entregues"
                            value={`${metrics.deliveryRate}%`}
                            hint={`${metrics.deliveredTotal} de ${metrics.sentTotal} enviadas`}
                        />
                        <MetricCard
                            label="Lidas"
                            value={`${metrics.readRate}%`}
                            hint={`${metrics.readTotal} de ${metrics.sentTotal} enviadas`}
                        />
                        <MetricCard
                            label="Falhas ou não enviadas"
                            value={failedAndSkipped}
                            hint={`${metrics.failedTotal} falhas · ${metrics.skippedTotal} não enviadas`}
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        <span>
                            <strong className="font-semibold text-slate-900 dark:text-white">
                                {metrics.sentTotal}
                            </strong>{' '}
                            enviadas com sucesso
                        </span>
                        <span>
                            <strong className="font-semibold text-slate-900 dark:text-white">
                                {metrics.pendingTotal}
                            </strong>{' '}
                            na fila
                        </span>
                        <span>
                            <strong className="font-semibold text-slate-900 dark:text-white">
                                {metrics.fallbackEmails}
                            </strong>{' '}
                            enviadas por e-mail alternativo
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                            Motivos de não envio:
                        </span>
                        {metrics.skipReasons.length === 0 ? (
                            <span className="text-slate-500 dark:text-slate-400">
                                nenhum no período
                            </span>
                        ) : (
                            metrics.skipReasons.map((item) => (
                                <span
                                    key={item.reason}
                                    className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30"
                                >
                                    {SKIP_REASON_LABELS[item.reason] ?? item.reason}: {item.total}
                                </span>
                            ))
                        )}
                    </div>
                </>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-4 sm:grid-cols-3 dark:border-slate-800">
                    <Select
                        label="Período"
                        value={period}
                        onChange={(event) => handlePeriodChange(event.target.value)}
                    >
                        {PERIOD_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </Select>
                    <Select
                        label="Situação"
                        value={statusFilter}
                        onChange={(event) => {
                            setStatusFilter(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">Todos</option>
                        {(Object.keys(STATUS_META) as WhatsappOutboxStatus[]).map((status) => (
                            <option key={status} value={status}>
                                {STATUS_META[status].label}
                            </option>
                        ))}
                    </Select>
                    <Select
                        label="Tipo"
                        value={categoryFilter}
                        onChange={(event) => {
                            setCategoryFilter(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">Todos</option>
                        <option value="alert">Aviso</option>
                        <option value="recommendation">Recomendação</option>
                        <option value="recall">Retorno</option>
                    </Select>
                </div>

                {messagesQuery.isError ? (
                    <div className="p-5">
                        <EmptyState
                            icon={<History className="h-6 w-6" aria-hidden="true" />}
                            title="Não foi possível carregar o histórico"
                            description={getApiErrorMessage(
                                messagesQuery.error,
                                'Verifique se a API está no ar e tente novamente.',
                            )}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void messagesQuery.refetch()}
                                >
                                    Tentar novamente
                                </Button>
                            }
                        />
                    </div>
                ) : messages.length === 0 ? (
                    <div className="p-5">
                        <EmptyState
                            icon={<History className="h-6 w-6" aria-hidden="true" />}
                            title="Nenhuma mensagem encontrada"
                            description="Ajuste o período ou os filtros. Mensagens aparecem aqui assim que são enfileiradas por regras, campanhas ou envios de teste."
                        />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[900px] text-left text-sm">
                            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                <tr>
                                    <th className="px-4 py-3 font-medium">Data</th>
                                    <th className="px-4 py-3 font-medium">Paciente</th>
                                    <th className="px-4 py-3 font-medium">Tipo</th>
                                    <th className="px-4 py-3 font-medium">Situação</th>
                                    <th className="px-4 py-3 font-medium">Telefone</th>
                                    <th className="px-4 py-3 font-medium">
                                        Envio, entrega e leitura
                                    </th>
                                    <th className="px-4 py-3 font-medium">Observações</th>
                                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {messages.map((message) => {
                                    const statusMeta = STATUS_META[message.status];
                                    return (
                                        <tr key={message.id} className="align-top">
                                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                {formatDateTime(message.createdAt)}
                                            </td>
                                            <td className="px-4 py-3">
                                                <p className="font-medium text-slate-900 dark:text-white">
                                                    {message.patientName ??
                                                        (message.recipientType === 'adhoc'
                                                            ? 'Mensagem avulsa/teste'
                                                            : 'Paciente removido')}
                                                </p>
                                                {message.templateName && (
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                                        {message.templateName}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                                {CATEGORY_LABELS[message.category] ??
                                                    message.category}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 whitespace-nowrap',
                                                        statusMeta.className,
                                                    )}
                                                >
                                                    {statusMeta.label}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                {message.recipientPhoneLast4
                                                    ? `•••• ${message.recipientPhoneLast4}`
                                                    : '—'}
                                            </td>
                                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                <p>
                                                    Envio:{' '}
                                                    {message.sentAt
                                                        ? formatDateTime(message.sentAt)
                                                        : '—'}
                                                </p>
                                                <p>
                                                    Entrega:{' '}
                                                    {message.deliveredAt
                                                        ? formatDateTime(message.deliveredAt)
                                                        : '—'}
                                                </p>
                                                <p>
                                                    Leitura:{' '}
                                                    {message.readAt
                                                        ? formatDateTime(message.readAt)
                                                        : '—'}
                                                </p>
                                            </td>
                                            <td className="max-w-64 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                                                {message.skipReason && (
                                                    <p>
                                                        Motivo:{' '}
                                                        {SKIP_REASON_LABELS[message.skipReason] ??
                                                            message.skipReason}
                                                    </p>
                                                )}
                                                {message.lastError && (
                                                    <p className="break-words text-red-700 dark:text-red-300">
                                                        Problema: {message.lastError.slice(0, 140)}
                                                    </p>
                                                )}
                                                {message.fallbackEmailEnqueuedAt && (
                                                    <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200/70 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-500/30">
                                                        Enviada por e-mail alternativo
                                                    </span>
                                                )}
                                                {!message.skipReason &&
                                                    !message.lastError &&
                                                    !message.fallbackEmailEnqueuedAt && (
                                                        <span className="text-slate-400 dark:text-slate-500">
                                                            —
                                                        </span>
                                                    )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                {message.status === 'pending' &&
                                                    canCancelMessages && (
                                                        <Button
                                                            type="button"
                                                            variant="danger"
                                                            size="sm"
                                                            onClick={() => setCancelTarget(message)}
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
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {meta && meta.total > 0 && (
                    <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-300">
                        <span>
                            Página {meta.page} de {Math.max(1, meta.totalPages)} · {meta.total}{' '}
                            item(ns)
                        </span>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={page <= 1 || messagesQuery.isFetching}
                                onClick={() => setPage((current) => Math.max(1, current - 1))}
                            >
                                Anterior
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={
                                    page >= Math.max(1, meta.totalPages) || messagesQuery.isFetching
                                }
                                onClick={() => setPage((current) => current + 1)}
                            >
                                Próxima
                            </Button>
                        </div>
                    </div>
                )}
            </section>

            <ConfirmDialog
                open={cancelTarget !== null}
                onClose={() => setCancelTarget(null)}
                onConfirm={() => void handleCancel()}
                title="Cancelar mensagem pendente?"
                description={
                    cancelTarget
                        ? `A mensagem para ${cancelTarget.patientName ?? 'destinatário avulso'} será retirada da fila e não será enviada. Se ela fizer parte de uma campanha, o paciente não será reenfileirado nessa campanha.`
                        : ''
                }
                confirmLabel="Cancelar mensagem"
                cancelLabel="Manter na fila"
                variant="danger"
                loading={cancelMutation.isPending}
            />
        </div>
    );
}
