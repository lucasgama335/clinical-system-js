import { useMyPermissions } from '@/hooks/useAuthQueries';
import { useUserConsents, type ApiUserConsent, type ConsentType } from '@/hooks/useConsentsQueries';
import { getApiErrorMessage } from '@/lib/api';
import {
    CheckCircle2,
    Clock,
    Eye,
    Loader2,
    MinusCircle,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../ui/Button';

interface UserConsentsCardProps {
    userId: string;
}

function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export function UserConsentsCard({ userId }: UserConsentsCardProps) {
    const { can } = useMyPermissions();
    const canView = can('users:show');

    const [revealed, setRevealed] = useState(false);

    const {
        data: overview,
        isLoading,
        isError,
        error,
        refetch,
    } = useUserConsents(userId, canView && revealed);

    const activeByType = useMemo(() => {
        const map = new Map<ConsentType, ApiUserConsent>();
        for (const item of overview?.active ?? []) {
            if (item.revokedAt === null && !map.has(item.type)) {
                map.set(item.type, item);
            }
        }
        return map;
    }, [overview?.active]);

    const policyTitleByType = useMemo(() => {
        const map = new Map<ConsentType, string>();
        for (const policy of overview?.policies ?? []) {
            map.set(policy.type, policy.title);
        }
        return map;
    }, [overview?.policies]);

    if (!canView) return null;

    return (
        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            04. Consentimentos e conformidade (LGPD)
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Visualização somente leitura dos aceites e revogações desta conta. A
                            consulta é registrada na trilha de auditoria.
                        </p>
                    </div>

                    {!revealed && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setRevealed(true)}
                            leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="self-start sm:self-auto"
                        >
                            Consultar consentimentos
                        </Button>
                    )}
                </div>

                {revealed &&
                    (isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando registros de consentimento...</span>
                        </div>
                    ) : isError || !overview ? (
                        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                            <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Não foi possível consultar os consentimentos</span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                {getApiErrorMessage(error)}
                            </p>
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-5">
                            {/* Banner de conformidade */}
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                                <span className="text-slate-600 dark:text-slate-400">
                                    Situação cadastral LGPD
                                </span>
                                {overview.isCompliant ? (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                        <ShieldCheck
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden="true"
                                        />
                                        Em conformidade
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                                        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        {overview.pendingRequired.length} termo
                                        {overview.pendingRequired.length === 1 ? '' : 's'}{' '}
                                        obrigatório
                                        {overview.pendingRequired.length === 1 ? '' : 's'} pendente
                                        {overview.pendingRequired.length === 1 ? '' : 's'}
                                    </span>
                                )}
                            </div>

                            {/* Status por política */}
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                                {overview.policies.map((policy) => {
                                    const active = activeByType.get(policy.type);
                                    const currentAccepted = Boolean(
                                        active && active.version === policy.version,
                                    );

                                    return (
                                        <li
                                            key={policy.type}
                                            className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                                        >
                                            <div>
                                                <p className="font-medium text-slate-900 dark:text-white">
                                                    {policy.title}{' '}
                                                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                                        (v{policy.version})
                                                    </span>
                                                </p>
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    {policy.required ? 'Obrigatório' : 'Opcional'}
                                                </p>
                                            </div>

                                            {currentAccepted && active ? (
                                                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                                    <CheckCircle2
                                                        className="h-3.5 w-3.5 shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    Aceito em {formatDateTime(active.acceptedAt)}
                                                </span>
                                            ) : active ? (
                                                <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                                                    <Clock
                                                        className="h-3.5 w-3.5 shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    Versão anterior (v{active.version})
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                                    <MinusCircle
                                                        className="h-3.5 w-3.5 shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    Não aceito
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>

                            {/* Histórico compacto */}
                            {overview.history.length > 0 && (
                                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                        Histórico completo ({overview.history.length})
                                    </p>
                                    <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                                        <table className="w-full border-collapse text-left text-[11px]">
                                            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                                                <tr>
                                                    <th className="px-3 py-2 font-semibold">
                                                        Política
                                                    </th>
                                                    <th className="px-3 py-2 font-semibold">
                                                        Versão
                                                    </th>
                                                    <th className="px-3 py-2 font-semibold">
                                                        Aceito
                                                    </th>
                                                    <th className="px-3 py-2 font-semibold">
                                                        Revogado
                                                    </th>
                                                    <th className="px-3 py-2 font-semibold text-right">
                                                        IP
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                                {overview.history.map((entry) => (
                                                    <tr key={entry.id}>
                                                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                                                            {policyTitleByType.get(entry.type) ??
                                                                entry.type}
                                                        </td>
                                                        <td className="px-3 py-2 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                                            v{entry.version}
                                                        </td>
                                                        <td className="px-3 py-2 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                            {formatDateTime(entry.acceptedAt)}
                                                        </td>
                                                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                                            {entry.revokedAt
                                                                ? formatDateTime(entry.revokedAt)
                                                                : 'Vigente'}
                                                        </td>
                                                        <td className="px-3 py-2 font-mono tabular-nums text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                                            {entry.ipAddress}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
            </div>
        </section>
    );
}
