import {
    useActiveSessions,
    useLogoutOtherDevices,
    useRevokeSession,
} from '@/features/auth/api/authQueries';
import type { ApiSession } from '@/features/auth/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { Laptop, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';

function formatSessionDevice(session: ApiSession): string {
    const parts = [session.os, session.browser, session.deviceType].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : 'Dispositivo autenticado';
}

function formatSessionLocation(session: ApiSession): string {
    const parts = [session.city, session.region, session.country].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'Localização não identificada';
}

export function ActiveSessionsCard({ enabled }: { enabled: boolean }) {
    const addToast = useAppStore((s) => s.addToast);
    const {
        data: sessions = [],
        isLoading,
        isError,
        error,
        refetch,
    } = useActiveSessions(enabled);

    const revokeSessionMutation = useRevokeSession();
    const logoutOtherDevicesMutation = useLogoutOtherDevices();
    const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

    const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;
    const isMutatingAny = revokingSessionId !== null || logoutOtherDevicesMutation.isPending;

    const handleRevokeSession = async (session: ApiSession) => {
        setRevokingSessionId(session.id);
        try {
            await revokeSessionMutation.mutateAsync(session.id);
            addToast({
                variant: 'info',
                title: 'Sessão encerrada',
                description: `Acesso revogado em ${formatSessionDevice(session)}.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível encerrar a sessão',
                description: getApiErrorMessage(err),
            });
        } finally {
            setRevokingSessionId(null);
        }
    };

    const handleLogoutOtherDevices = async () => {
        try {
            const result = await logoutOtherDevicesMutation.mutateAsync();
            addToast({
                variant: 'success',
                title: 'Outros dispositivos desconectados',
                description: result.message,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível desconectar outros dispositivos',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Sessões ativas ({sessions.length})
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Dispositivos autenticados atualmente na sua conta.
                    </p>
                </div>

                {otherSessionsCount > 0 && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isMutatingAny && !logoutOtherDevicesMutation.isPending}
                        loading={logoutOtherDevicesMutation.isPending}
                        leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => void handleLogoutOtherDevices()}
                    >
                        Encerrar outras sessões ({otherSessionsCount})
                    </Button>
                )}
            </div>

            {isLoading ? (
                <div className="mt-4 flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando sessões ativas...</span>
                </div>
            ) : isError ? (
                <div className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Não foi possível carregar as sessões ativas</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        {getApiErrorMessage(error)}
                    </p>
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                </div>
            ) : sessions.length === 0 ? (
                <p className="mt-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                    Nenhuma sessão ativa encontrada no momento.
                </p>
            ) : (
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                    {sessions.map((session) => (
                        <li
                            key={session.id}
                            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="flex items-start gap-3">
                                <Laptop
                                    className="h-5 w-5 text-slate-400 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                                            {formatSessionDevice(session)}
                                        </p>
                                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                            {session.isPersistent
                                                ? 'Persistente'
                                                : 'Sessão temporária'}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                        {formatSessionLocation(session)} · IP {session.ipAddress} ·
                                        Iniciada em {formatDateTime(session.createdAt)}
                                    </p>
                                </div>
                            </div>

                            {session.isCurrent ? (
                                <span className="text-xs font-medium text-brand-700 dark:text-brand-400 whitespace-nowrap">
                                    Este dispositivo
                                </span>
                            ) : (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isMutatingAny && revokingSessionId !== session.id}
                                    loading={revokingSessionId === session.id}
                                    onClick={() => void handleRevokeSession(session)}
                                >
                                    Encerrar sessão
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}