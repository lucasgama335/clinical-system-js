import { buildRoute } from '@/app/router/routeMeta';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import type { ApiAuditLog } from '../types';
import { getAuditActionLabel, getAuditEntityLabel } from '../utils/auditLabels';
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
]);

export function AuditLogDetailModal({ log, canViewUsers, onClose }: AuditLogDetailModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { isCopied, copy } = useCopyToClipboard(2000);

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
                  key: 'actorId',
                  label: 'ID do ator',
                  value: log.actorId,
                  userLink: log.actorId,
              },
              {
                  key: 'subjectId',
                  label: 'ID do titular (LGPD)',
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
                  label: 'ID da entidade',
                  value: log.entityId,
                  userLink: log.entityType === 'user' ? log.entityId : null,
              },
              {
                  key: 'requestId',
                  label: 'Request ID (correlação de logs)',
                  value: log.requestId,
                  userLink: null,
              },
          ] as const)
        : [];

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
            size="lg"
        >
            {log && (
                <div className="space-y-5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">
                                Código da ação
                            </span>
                            <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {log.action}
                            </p>
                        </div>
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">Status</span>
                            <div className="mt-0.5">
                                <AuditStatusText status={log.status} />
                            </div>
                        </div>
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">
                                Tipo de entidade
                            </span>
                            <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                {getAuditEntityLabel(log.entityType)} (
                                <code className="font-mono">{log.entityType}</code>)
                            </p>
                        </div>
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">Endereço IP</span>
                            <p className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                {log.ipAddress || '—'}
                            </p>
                        </div>
                    </div>
                    <dl className="space-y-2.5 text-xs">
                        {identifierRows.map((row) => {
                            const { value } = row;
                            return (
                                <div
                                    key={row.key}
                                    className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
                                >
                                    <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                                        {row.label}
                                    </dt>
                                    <dd className="flex items-center gap-2 min-w-0">
                                        <code className="font-mono text-slate-900 dark:text-slate-100 break-all">
                                            {value || '—'}
                                        </code>
                                        {value && (
                                            <button
                                                type="button"
                                                onClick={() => void handleCopy(row.key, value)}
                                                aria-label={`Copiar ${row.label}`}
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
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
                                                to={buildRoute('userEdit', { userId: row.userLink })}
                                                onClick={onClose}
                                                title="Abrir cadastro do usuário"
                                                aria-label="Abrir cadastro do usuário"
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/20"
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
                    {log.userAgent && (
                        <div className="space-y-1 text-xs">
                            <p className="font-medium text-slate-600 dark:text-slate-400">
                                User-Agent
                            </p>
                            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 break-all dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                                {log.userAgent}
                            </p>
                        </div>
                    )}
                    <div className="space-y-1.5 text-xs">
                        <p className="font-medium text-slate-600 dark:text-slate-400">
                            Metadados sanitizados
                        </p>
                        {log.metadata ? (
                            <pre className="max-h-60 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800">
                                {JSON.stringify(log.metadata, null, 2)}
                            </pre>
                        ) : (
                            <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                                Nenhum metadado adicional registrado neste evento.
                            </p>
                        )}
                    </div>
                    <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={onClose}>
                            Fechar
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
