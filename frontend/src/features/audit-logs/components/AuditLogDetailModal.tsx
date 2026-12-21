import { buildRoute } from '@/app/router/routeMeta';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Building2,
    Check,
    CheckCircle2,
    ChevronDown,
    Clock,
    Copy,
    ExternalLink,
    FileText,
    MonitorSmartphone,
    User,
    Wifi,
    XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { ApiAuditLog } from '../types';
import {
    getAuditActionAreaLabel,
    getAuditActionLabel,
    getAuditActorLabel,
    getAuditEntityLabel,
    shortenUuid,
} from '../utils/auditLabels';
import { AuditStatusText } from './AuditStatusText';

interface AuditLogDetailModalProps {
    log: ApiAuditLog | null;
    canViewUsers: boolean;
    onClose: () => void;
}

const PATIENT_SUBJECT_ENTITY_TYPES = new Set([
    'patient',
    'patient_clinical_profile',
    'patient_clinical_evolution',
    'patient_document',
    'patient_odontogram',
    'patient_anthropometry',
]);

const COPY_TEXT_BUTTON_CLASS =
    'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

export function AuditLogDetailModal({ log, canViewUsers, onClose }: AuditLogDetailModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { isCopied, copy } = useCopyToClipboard(2000);
    const [showTechnical, setShowTechnical] = useState(false);

    const handleCopy = async (key: string, value: string) => {
        const ok = await copy(value, key);
        if (!ok) {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar',
                description: 'Selecione o valor manualmente para copiar.',
            });
        }
    };

    const identifierRows = log
        ? ([
              {
                  key: 'logId',
                  label: 'Código do registro',
                  value: log.id,
                  userLink: null,
              },
              {
                  key: 'actorId',
                  label: 'Código do usuário responsável',
                  value: log.actorId,
                  userLink: log.actorId,
              },
              {
                  key: 'subjectId',
                  label: 'Código do titular (LGPD)',
                  value: log.subjectId,
                  userLink:
                      PATIENT_SUBJECT_ENTITY_TYPES.has(log.entityType) ||
                      (log.entityType === 'clinical_evolution_grant' &&
                          Boolean(log.metadata?.patientId)) ||
                      (log.entityType === 'upload' && log.metadata?.purpose === 'patient_avatar')
                          ? null
                          : log.subjectId,
              },
              {
                  key: 'entityId',
                  label: 'Código do item afetado',
                  value: log.entityId,
                  userLink: log.entityType === 'user' ? log.entityId : null,
              },
              {
                  key: 'requestId',
                  label: 'Código da requisição',
                  value: log.requestId,
                  userLink: null,
              },
          ] as const)
        : [];

    const isSuccess = log?.status === 'success';
    const metadataKeyCount =
        log?.metadata && typeof log.metadata === 'object'
            ? Object.keys(log.metadata).length
            : 0;

    const actorLabel = log ? getAuditActorLabel(log) : '';
    const actorEmail =
        log?.actorName && log.actorEmail && log.actorEmail !== log.actorName
            ? log.actorEmail
            : null;

    return (
        <Modal
            open={Boolean(log)}
            onClose={onClose}
            title={log ? getAuditActionLabel(log.action) : 'Detalhes do evento'}
            description={
                log
                    ? `Registrado em ${formatDateTime(log.createdAt, { withSeconds: true })}`
                    : undefined
            }
            size="xl"
        >
            {log && (
                <div className="space-y-4">
                    <section
                        className={cn(
                            'rounded-2xl border p-4',
                            isSuccess
                                ? 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                                : 'border-red-200/80 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30',
                        )}
                    >
                        <div className="flex items-start gap-3">
                            <span
                                className={cn(
                                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                                    isSuccess
                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                        : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
                                )}
                                aria-hidden="true"
                            >
                                {isSuccess ? (
                                    <CheckCircle2 className="h-5 w-5" />
                                ) : (
                                    <XCircle className="h-5 w-5" />
                                )}
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p
                                            className={cn(
                                                'text-sm font-semibold',
                                                isSuccess
                                                    ? 'text-emerald-900 dark:text-emerald-100'
                                                    : 'text-red-900 dark:text-red-100',
                                            )}
                                        >
                                            {isSuccess
                                                ? 'Evento concluído com sucesso'
                                                : 'Evento não concluído'}
                                        </p>
                                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                            {isSuccess
                                                ? 'A ação foi registrada e concluída normalmente.'
                                                : 'A ação falhou ou o acesso foi negado.'}
                                        </p>
                                    </div>
                                    <AuditStatusText status={log.status} variant="badge" />
                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="space-y-2.5">
                        <div className="flex items-center gap-2">
                            <span
                                className="h-4 w-1 rounded-full bg-brand-500"
                                aria-hidden="true"
                            />
                            <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                                Resumo do evento
                            </h3>
                        </div>

                        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                    O que aconteceu
                                </dt>
                                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {getAuditActionLabel(log.action)}
                                </dd>
                                <dd className="mt-1.5">
                                    <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                        {getAuditActionAreaLabel(log.action)}
                                    </span>
                                </dd>
                            </div>

                            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                <dt className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                    <Building2
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    Tipo de registro
                                </dt>
                                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {getAuditEntityLabel(log.entityType)}
                                </dd>
                            </div>

                            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                <dt className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                                    Responsável
                                </dt>
                                <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {actorLabel}
                                </dd>
                                {actorEmail && (
                                    <dd className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                        {actorEmail}
                                    </dd>
                                )}
                                {log.actorId && !log.actorName && !log.actorEmail && (
                                    <dd className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                        Código completo disponível nas informações técnicas.
                                    </dd>
                                )}
                                {!log.actorId && (
                                    <dd className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                        Ação executada automaticamente pelo sistema.
                                    </dd>
                                )}
                            </div>

                            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                <dt className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                    Data e hora
                                </dt>
                                <dd className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                    {formatDateTime(log.createdAt, { withSeconds: true })}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <button
                        type="button"
                        onClick={() => setShowTechnical((prev) => !prev)}
                        aria-expanded={showTechnical}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/30 dark:hover:bg-slate-900"
                    >
                        <span>
                            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                                Informações técnicas (para suporte)
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                                Código da ação, identificadores, endereço IP, dispositivo e
                                metadados.
                            </span>
                        </span>
                        <ChevronDown
                            className={cn(
                                'h-4 w-4 shrink-0 text-slate-400 transition-transform',
                                showTechnical && 'rotate-180',
                            )}
                            aria-hidden="true"
                        />
                    </button>

                    {showTechnical && (
                        <div className="space-y-5">
                            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
                                    <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                        Código da ação
                                    </p>
                                    <code className="mt-1 block font-mono text-[11px] font-semibold text-slate-800 break-all dark:text-slate-100">
                                        {log.action}
                                    </code>
                                </div>
                                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-xs shadow-[0_1px_2px_rgba(15,23,51,0.03)] dark:border-slate-800 dark:bg-slate-900">
                                    <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                        Tipo técnico do registro
                                    </p>
                                    <code className="mt-1 block font-mono text-[11px] font-semibold text-slate-800 break-all dark:text-slate-100">
                                        {log.entityType}
                                    </code>
                                </div>
                                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                        <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                                        Endereço IP
                                    </span>
                                    <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                        {log.ipAddress || '—'}
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/30">
                                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                                        Identificador do responsável
                                    </span>
                                    <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                        {log.actorId ? shortenUuid(log.actorId) : 'Sistema'}
                                    </p>
                                </div>
                            </section>

                            <section className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className="h-4 w-1 rounded-full bg-brand-500"
                                            aria-hidden="true"
                                        />
                                        <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                                            Identificadores e correlação
                                        </h3>
                                    </div>
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                        Copie ou abra o cadastro relacionado
                                    </span>
                                </div>
                                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                    {identifierRows.map((row) => {
                                        const { value } = row;
                                        return (
                                            <div
                                                key={row.key}
                                                className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-3 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900"
                                            >
                                                <dt className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                                                    {row.label}
                                                </dt>
                                                <dd className="mt-1 flex items-start gap-1.5">
                                                    <code className="min-w-0 flex-1 break-all font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-100">
                                                        {value || '—'}
                                                    </code>
                                                    {value && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                void handleCopy(row.key, value)
                                                            }
                                                            aria-label={`Copiar ${row.label}`}
                                                            title="Copiar valor"
                                                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                                                        >
                                                            {isCopied(row.key) ? (
                                                                <Check
                                                                    className="h-3.5 w-3.5 text-emerald-600"
                                                                    aria-hidden="true"
                                                                />
                                                            ) : (
                                                                <Copy
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                        </button>
                                                    )}
                                                    {canViewUsers && row.userLink && (
                                                        <Link
                                                            to={buildRoute('userEdit', {
                                                                userId: row.userLink,
                                                            })}
                                                            onClick={onClose}
                                                            title="Abrir cadastro do usuário"
                                                            aria-label="Abrir cadastro do usuário"
                                                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/20"
                                                        >
                                                            <ExternalLink
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        </Link>
                                                    )}
                                                </dd>
                                            </div>
                                        );
                                    })}
                                </dl>
                            </section>

                            {log.userAgent && (
                                <section className="space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="h-4 w-1 rounded-full bg-brand-500"
                                                aria-hidden="true"
                                            />
                                            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                                                <MonitorSmartphone
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Navegador / dispositivo
                                            </h3>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void handleCopy('userAgent', log.userAgent ?? '')
                                            }
                                            disabled={!log.userAgent}
                                            className={COPY_TEXT_BUTTON_CLASS}
                                        >
                                            {isCopied('userAgent') ? (
                                                <Check
                                                    className="h-3 w-3 text-emerald-600"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <Copy className="h-3 w-3" aria-hidden="true" />
                                            )}
                                            <span>
                                                {isCopied('userAgent') ? 'Copiado' : 'Copiar'}
                                            </span>
                                        </button>
                                    </div>
                                    <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-3 font-mono text-[11px] leading-relaxed text-slate-600 break-all dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-300">
                                        {log.userAgent}
                                    </p>
                                </section>
                            )}

                            <section className="space-y-2.5">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="h-4 w-1 rounded-full bg-brand-500"
                                                aria-hidden="true"
                                            />
                                            <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
                                                Metadados sanitizados
                                            </h3>
                                        </div>
                                        <p className="mt-1 pl-3 text-[11px] text-slate-500 dark:text-slate-400">
                                            Conteúdo técnico complementar do evento, sem dados
                                            sensíveis em texto claro.
                                        </p>
                                    </div>
                                    {log.metadata && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void handleCopy(
                                                    'metadata',
                                                    JSON.stringify(log.metadata, null, 2),
                                                )
                                            }
                                            className={COPY_TEXT_BUTTON_CLASS}
                                        >
                                            {isCopied('metadata') ? (
                                                <Check
                                                    className="h-3 w-3 text-emerald-600"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <Copy className="h-3 w-3" aria-hidden="true" />
                                            )}
                                            <span>
                                                {isCopied('metadata') ? 'Copiado' : 'Copiar JSON'}
                                            </span>
                                        </button>
                                    )}
                                </div>
                                {log.metadata ? (
                                    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
                                        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-900/70 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                                            <span>JSON do evento</span>
                                            <span>
                                                {metadataKeyCount}{' '}
                                                {metadataKeyCount === 1 ? 'chave' : 'chaves'}
                                            </span>
                                        </div>
                                        <pre className="max-h-64 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                                            {JSON.stringify(log.metadata, null, 2)}
                                        </pre>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                        <FileText
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Nenhum metadado adicional registrado neste evento.
                                        </span>
                                    </div>
                                )}
                            </section>
                        </div>
                    )}

                    <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                            className="rounded-xl"
                        >
                            Fechar
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
