import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Megaphone, Printer, RefreshCw, Send, Volume2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    useCallQueueTicket,
    useIssueQueueTicket,
    useQueueTickets,
    useServiceLocations,
    useUpdateQueueTicketStatus,
} from '../api/queuePanelApi';
import { useServiceLocationPreference } from '../hooks/useServiceLocationPreference';
import type { ApiQueueTicket, QueueTicketPriority, QueueTicketStatus } from '../types';
import {
    formatClinicDate,
    formatClinicTime,
    printQueueTicket,
    QUEUE_PRIORITY_BADGE_CLASSES,
    QUEUE_PRIORITY_LABELS,
    QUEUE_STATUS_BADGE_CLASSES,
    QUEUE_STATUS_LABELS,
} from '../utils/queuePanelUtils';

const ACTIVE_STATUSES = new Set<QueueTicketStatus>(['waiting', 'called', 'in_service']);

export function QueueTicketsTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { canAny } = useMyPermissions();
    const canManage = canAny([PERMISSIONS.ALL, PERMISSIONS.QUEUE_MANAGE]);

    const { data, isLoading, isError, error, refetch, isFetching } = useQueueTickets(
        undefined,
        true,
    );
    const { data: locations = [] } = useServiceLocations(true);
    const { selectedLocationId, selectLocation } = useServiceLocationPreference(
        currentUser?.id,
        locations,
    );
    const effectiveLocationId = selectedLocationId;

    const issueMutation = useIssueQueueTicket();
    const callMutation = useCallQueueTicket();
    const updateStatusMutation = useUpdateQueueTicketStatus();

    const [patientName, setPatientName] = useState('');
    const [priority, setPriority] = useState<QueueTicketPriority>('normal');
    const [lastIssued, setLastIssued] = useState<ApiQueueTicket | null>(null);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [cancelTarget, setCancelTarget] = useState<ApiQueueTicket | null>(null);

    const tickets = useMemo(() => data?.tickets ?? [], [data?.tickets]);
    const activeTickets = useMemo(
        () => tickets.filter((ticket) => ACTIVE_STATUSES.has(ticket.status)),
        [tickets],
    );
    const historyTickets = useMemo(
        () => tickets.filter((ticket) => !ACTIVE_STATUSES.has(ticket.status)),
        [tickets],
    );

    const handleIssue = async () => {
        if (!canManage || issueMutation.isPending) return;
        try {
            const ticket = await issueMutation.mutateAsync({
                patientName: patientName.trim() || null,
                priority,
            });
            setPatientName('');
            setLastIssued(ticket);
            addToast({
                variant: 'success',
                title: `Senha ${ticket.ticketCode} emitida`,
                description:
                    ticket.priority === 'urgent'
                        ? 'Prioridade urgente registrada na fila.'
                        : ticket.priority === 'priority'
                          ? 'Prioridade preferencial registrada na fila.'
                          : 'Senha adicionada à fila de espera.',
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível emitir a senha',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleCall = async (ticket: ApiQueueTicket) => {
        if (!canManage || callMutation.isPending) return;
        if (!effectiveLocationId) {
            addToast({
                variant: 'error',
                title: 'Selecione uma sala ou guichê',
                description: 'Escolha o local de atendimento antes de chamar a senha na TV.',
            });
            return;
        }
        setBusyAction(`call:${ticket.id}`);
        try {
            const updated = await callMutation.mutateAsync({
                id: ticket.id,
                locationId: effectiveLocationId,
            });
            const isRecall = updated.callCount > 1;
            addToast({
                variant: 'success',
                title: isRecall
                    ? `Senha ${updated.ticketCode} rechamada`
                    : `Senha ${updated.ticketCode} chamada`,
                description: `${updated.locationNameSnapshot ?? 'Local'} · exibida no painel de TV.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível chamar a senha',
                description: getApiErrorMessage(err),
            });
        } finally {
            setBusyAction(null);
        }
    };

    const handleStatusChange = async (
        ticket: ApiQueueTicket,
        status: Exclude<QueueTicketStatus, 'waiting' | 'called'>,
    ) => {
        if (!canManage || updateStatusMutation.isPending) return;
        setBusyAction(`status:${ticket.id}:${status}`);
        try {
            await updateStatusMutation.mutateAsync({ id: ticket.id, status });
            addToast({
                variant: 'info',
                title: 'Senha atualizada',
                description: `${ticket.ticketCode} agora está como ${QUEUE_STATUS_LABELS[status].toLowerCase()}.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar a senha',
                description: getApiErrorMessage(err),
            });
        } finally {
            setBusyAction(null);
        }
    };

    const handleCancelConfirm = async () => {
        if (!cancelTarget) return;
        const target = cancelTarget;
        await handleStatusChange(target, 'cancelled');
        setCancelTarget(null);
    };

    const handlePrint = async (ticket: ApiQueueTicket) => {
        try {
            await printQueueTicket(ticket);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir a senha',
                description: err instanceof Error ? err.message : 'Falha ao abrir a impressão.',
            });
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando senhas do dia...</span>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-200 bg-red-50/60 py-12 text-center text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <p>{getApiErrorMessage(error)}</p>
                <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Toolbar + emissão */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_0.85fr]">
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                                Fila do dia · {formatClinicDate(data?.clinicDate ?? new Date())}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {activeTickets.length} ativa(s) · {historyTickets.length} no
                                histórico · atualização automática a cada 10s
                            </p>
                        </div>
                        <Button
                            variant="secondary"
                            size="sm"
                            loading={isFetching}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void refetch()}
                        >
                            Atualizar
                        </Button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                        <label
                            htmlFor="queue-current-location"
                            className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                            Sala/guichê atual:
                        </label>
                        <select
                            id="queue-current-location"
                            value={selectedLocationId}
                            onChange={(event) => selectLocation(event.target.value || null)}
                            disabled={locations.length === 0}
                            className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                            {locations.length === 0 && (
                                <option value="">Nenhum local ativo cadastrado</option>
                            )}
                            {locations.length > 1 && <option value="">Selecione...</option>}
                            {locations.map((location) => (
                                <option key={location.id} value={location.id}>
                                    {location.name}
                                </option>
                            ))}
                        </select>
                        {locations.length === 0 && (
                            <span className="text-[11px] text-amber-700 dark:text-amber-300">
                                Cadastre salas/guichês na aba “Salas e Guichês”.
                            </span>
                        )}
                        {locations.length > 0 && !selectedLocationId && (
                            <span className="text-[11px] text-amber-700 dark:text-amber-300">
                                Selecione o local para habilitar as chamadas.
                            </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Preferência salva neste navegador.
                        </span>
                    </div>

                    {lastIssued && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                            <div className="flex items-center gap-2">
                                <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                                    Última senha emitida:
                                </span>
                                <span className="rounded-md border border-emerald-300 bg-white px-2 py-0.5 font-mono text-sm font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
                                    {lastIssued.ticketCode}
                                </span>
                            </div>
                            <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => void handlePrint(lastIssued)}
                            >
                                Imprimir senha
                            </Button>
                        </div>
                    )}
                </section>

                {canManage && (
                    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                            Emitir senha avulsa
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Para recepção/triagem sem agendamento vinculado.
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                            <Input
                                id="queue-issue-patient-name"
                                label="Nome do paciente (opcional)"
                                placeholder="Ex.: Maria Silva"
                                maxLength={180}
                                value={patientName}
                                onChange={(event) => setPatientName(event.target.value)}
                            />
                            <Select
                                id="queue-issue-priority"
                                label="Prioridade"
                                value={priority}
                                onChange={(event) =>
                                    setPriority(event.target.value as QueueTicketPriority)
                                }
                                className="min-w-36"
                            >
                                {Object.entries(QUEUE_PRIORITY_LABELS).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <Button
                            className="mt-3 w-full sm:w-auto"
                            size="sm"
                            loading={issueMutation.isPending}
                            leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handleIssue()}
                        >
                            Emitir senha
                        </Button>
                    </section>
                )}
            </div>

            {/* Fila ativa */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                        Fila ativa ({activeTickets.length})
                    </h2>
                    <span className="text-[11px] text-slate-400">
                        Ordem: prioridade e sequência de emissão
                    </span>
                </div>
                {activeTickets.length === 0 ? (
                    <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        Nenhuma senha aguardando ou em atendimento no momento.
                    </p>
                ) : (
                    <ul className="mt-3 space-y-2.5">
                        {activeTickets.map((ticket) => (
                            <TicketRow
                                key={ticket.id}
                                ticket={ticket}
                                canManage={canManage}
                                currentUserId={currentUser?.id ?? null}
                                busyAction={busyAction}
                                onCall={() => void handleCall(ticket)}
                                onStatusChange={(status) => void handleStatusChange(ticket, status)}
                                onRequestCancel={() => setCancelTarget(ticket)}
                                onPrint={() => void handlePrint(ticket)}
                            />
                        ))}
                    </ul>
                )}
            </section>

            {/* Histórico */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                    Histórico do dia ({historyTickets.length})
                </h2>
                {historyTickets.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                        Nenhuma senha finalizada até agora.
                    </p>
                ) : (
                    <ul className="mt-3 max-h-96 divide-y divide-slate-100 overflow-y-auto sidebar-scroll dark:divide-slate-800">
                        {historyTickets.map((ticket) => (
                            <li
                                key={ticket.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-1 py-2.5 text-xs"
                            >
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                                        {ticket.ticketCode}
                                    </span>
                                    <span
                                        className={cn(
                                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                            QUEUE_STATUS_BADGE_CLASSES[ticket.status],
                                        )}
                                    >
                                        {QUEUE_STATUS_LABELS[ticket.status]}
                                    </span>
                                    {ticket.patientNameSnapshot && (
                                        <span className="text-slate-700 dark:text-slate-300">
                                            {ticket.patientNameSnapshot}
                                        </span>
                                    )}
                                    {ticket.locationNameSnapshot && (
                                        <span className="text-slate-500 dark:text-slate-400">
                                            · {ticket.locationNameSnapshot}
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 text-slate-400">
                                    {ticket.finishedAt && (
                                        <span className="font-mono tabular-nums">
                                            {formatClinicTime(ticket.finishedAt)}
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        aria-label={`Imprimir senha ${ticket.ticketCode}`}
                                        title="Imprimir senha"
                                        onClick={() => void handlePrint(ticket)}
                                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                    >
                                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <ConfirmDialog
                open={cancelTarget !== null}
                onClose={() => setCancelTarget(null)}
                onConfirm={handleCancelConfirm}
                title="Cancelar senha?"
                description={
                    cancelTarget
                        ? `A senha ${cancelTarget.ticketCode} será removida da fila ativa e marcada como cancelada.`
                        : undefined
                }
                confirmLabel="Cancelar senha"
                cancelLabel="Voltar"
                variant="danger"
                loading={busyAction?.startsWith('status:') ?? false}
            />
        </div>
    );
}

interface TicketRowProps {
    ticket: ApiQueueTicket;
    canManage: boolean;
    currentUserId: string | null;
    busyAction: string | null;
    onCall: () => void;
    onStatusChange: (status: Exclude<QueueTicketStatus, 'waiting' | 'called'>) => void;
    onRequestCancel: () => void;
    onPrint: () => void;
}

function TicketRow({
    ticket,
    canManage,
    currentUserId,
    busyAction,
    onCall,
    onStatusChange,
    onRequestCancel,
    onPrint,
}: TicketRowProps) {
    const isBusy = busyAction !== null && busyAction.endsWith(ticket.id);
    const canCall = ticket.status === 'waiting' || ticket.status === 'called';
    const isLinkedProfessional =
        ticket.professionalId !== null && ticket.professionalId === currentUserId;
    const canStartTicket = ticket.professionalId === null ? canManage : isLinkedProfessional;
    return (
        <li className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                            {ticket.ticketCode}
                        </span>
                        <span
                            className={cn(
                                'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                QUEUE_PRIORITY_BADGE_CLASSES[ticket.priority],
                            )}
                        >
                            {QUEUE_PRIORITY_LABELS[ticket.priority]}
                        </span>
                        <span
                            className={cn(
                                'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                                QUEUE_STATUS_BADGE_CLASSES[ticket.status],
                            )}
                        >
                            {QUEUE_STATUS_LABELS[ticket.status]}
                        </span>
                        {ticket.callCount > 1 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                                <Volume2 className="h-3 w-3" aria-hidden="true" />
                                Rechamada ({ticket.callCount}x)
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {ticket.patientNameSnapshot && (
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                                {ticket.patientNameSnapshot}
                            </span>
                        )}
                        {ticket.professionalNameSnapshot && (
                            <span>· {ticket.professionalNameSnapshot}</span>
                        )}
                        {ticket.departmentNameSnapshot && (
                            <span>· {ticket.departmentNameSnapshot}</span>
                        )}
                        {ticket.locationNameSnapshot && (
                            <span className="font-semibold text-violet-700 dark:text-violet-300">
                                · {ticket.locationNameSnapshot}
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                        Emitida às {formatClinicTime(ticket.createdAt)}
                        {ticket.lastCalledAt
                            ? ` · Última chamada às ${formatClinicTime(ticket.lastCalledAt)}`
                            : ''}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {canManage && canCall && (
                        <Button
                            size="sm"
                            variant="primary"
                            loading={busyAction === `call:${ticket.id}`}
                            disabled={busyAction !== null && !isBusy}
                            leftIcon={<Megaphone className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={onCall}
                        >
                            {ticket.callCount > 0 ? 'Rechamar' : 'Chamar na TV'}
                        </Button>
                    )}
                    {canManage && ticket.status === 'called' && canStartTicket && (
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={busyAction === `status:${ticket.id}:in_service`}
                            disabled={busyAction !== null && !isBusy}
                            onClick={() => onStatusChange('in_service')}
                        >
                            Iniciar
                        </Button>
                    )}
                    {canManage && ticket.status === 'called' && !canStartTicket && (
                        <span
                            title={
                                ticket.professionalNameSnapshot
                                    ? `Apenas ${ticket.professionalNameSnapshot} pode iniciar este atendimento.`
                                    : 'Apenas o profissional vinculado ao paciente pode iniciar este atendimento.'
                            }
                            className="inline-flex min-h-8 items-center rounded-lg border border-dashed border-slate-200 px-2.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400"
                        >
                            Início restrito ao profissional
                        </span>
                    )}
                    {canManage && ticket.status === 'in_service' && (
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={busyAction === `status:${ticket.id}:completed`}
                            disabled={busyAction !== null && !isBusy}
                            onClick={() => onStatusChange('completed')}
                        >
                            Concluir
                        </Button>
                    )}
                    {canManage && ticket.status !== 'in_service' && (
                        <Button
                            size="sm"
                            variant="ghost"
                            loading={busyAction === `status:${ticket.id}:no_show`}
                            disabled={busyAction !== null && !isBusy}
                            onClick={() => onStatusChange('no_show')}
                        >
                            Não compareceu
                        </Button>
                    )}
                    {canManage && (
                        <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                            disabled={busyAction !== null && !isBusy}
                            onClick={onRequestCancel}
                        >
                            Cancelar
                        </Button>
                    )}
                    <button
                        type="button"
                        aria-label={`Imprimir senha ${ticket.ticketCode}`}
                        title="Imprimir senha"
                        onClick={onPrint}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                </div>
            </div>
        </li>
    );
}
