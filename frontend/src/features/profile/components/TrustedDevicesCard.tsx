import {
    useRevokeAllTrustedDevices,
    useRevokeTrustedDevice,
    useTrustedDevices,
} from '@/features/auth/api/authQueries';
import type { ApiTrustedDevice } from '@/features/auth/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { Loader2, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';

function formatDeviceLabel(device: ApiTrustedDevice): string {
    const parts = [device.os, device.browser, device.deviceType].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : 'Navegador confiável';
}

export function TrustedDevicesCard({ enabled }: { enabled: boolean }) {
    const addToast = useAppStore((s) => s.addToast);
    const {
        data: devices = [],
        isLoading,
        isError,
        error,
        refetch,
    } = useTrustedDevices(enabled);

    const revokeDeviceMutation = useRevokeTrustedDevice();
    const revokeAllMutation = useRevokeAllTrustedDevices();
    const [revokingId, setRevokingId] = useState<string | null>(null);

    const isMutatingAny = revokingId !== null || revokeAllMutation.isPending;

    const handleRevokeOne = async (device: ApiTrustedDevice) => {
        setRevokingId(device.id);
        try {
            await revokeDeviceMutation.mutateAsync(device.id);
            addToast({
                variant: 'info',
                title: 'Dispositivo removido',
                description: `O próximo login em ${formatDeviceLabel(device)} exigirá o código 2FA.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível remover o dispositivo',
                description: getApiErrorMessage(err),
            });
        } finally {
            setRevokingId(null);
        }
    };

    const handleRevokeAll = async () => {
        try {
            await revokeAllMutation.mutateAsync();
            addToast({
                variant: 'info',
                title: 'Dispositivos confiáveis removidos',
                description: 'Todos os próximos logins exigirão verificação em dois fatores.',
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao remover dispositivos',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Dispositivos confiáveis ({devices.length})
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Navegadores dispensados de informar o código 2FA por até 30 dias.
                    </p>
                </div>

                {devices.length > 0 && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isMutatingAny && !revokeAllMutation.isPending}
                        loading={revokeAllMutation.isPending}
                        leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => void handleRevokeAll()}
                    >
                        Remover todos
                    </Button>
                )}
            </div>

            {isLoading ? (
                <div className="mt-4 flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando dispositivos confiáveis...</span>
                </div>
            ) : isError ? (
                <div className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Não foi possível carregar os dispositivos confiáveis</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        {getApiErrorMessage(error)}
                    </p>
                    <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                        Tentar novamente
                    </Button>
                </div>
            ) : devices.length === 0 ? (
                <p className="mt-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                    Nenhum dispositivo confiável salvo. Marque &ldquo;Confiar neste
                    dispositivo&rdquo; ao validar o 2FA no login para adicioná-lo aqui.
                </p>
            ) : (
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                    {devices.map((device) => (
                        <li
                            key={device.id}
                            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="flex items-start gap-3">
                                <ShieldCheck
                                    className="h-5 w-5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                                            {formatDeviceLabel(device)}
                                        </p>
                                        {device.isCurrent && (
                                            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                                Este dispositivo
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                        IP {device.ipAddress} · Válido até{' '}
                                        {formatDateTime(device.expiresAt)}
                                    </p>
                                </div>
                            </div>

                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isMutatingAny && revokingId !== device.id}
                                loading={revokingId === device.id}
                                onClick={() => void handleRevokeOne(device)}
                            >
                                Remover confiança
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}