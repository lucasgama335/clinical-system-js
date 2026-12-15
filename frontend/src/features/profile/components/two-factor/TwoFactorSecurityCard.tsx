import { useSetupTwoFactor, useTwoFactorStatus } from '@/features/auth/api/authQueries';
import type { TwoFactorSetupResponse } from '@/features/auth/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { KeyRound, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { BackupCodesModal } from './BackupCodesModal';
import { DisableTwoFactorModal } from './DisableTwoFactorModal';
import { RegenerateBackupCodesModal } from './RegenerateBackupCodesModal';
import { TwoFactorSetupModal } from './TwoFactorSetupModal';

type ActiveModal = 'none' | 'setup' | 'backup-codes' | 'disable' | 'regenerate';

interface TwoFactorSecurityCardProps {
    isTabActive: boolean;
    initialEnabled: boolean;
}

export function TwoFactorSecurityCard({
    isTabActive,
    initialEnabled,
}: TwoFactorSecurityCardProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: statusData, isLoading: isLoadingStatus } = useTwoFactorStatus(isTabActive);
    const setupMutation = useSetupTwoFactor();

    const [activeModal, setActiveModal] = useState<ActiveModal>('none');
    const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null);
    const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);

    const isTwoFactorEnabled = statusData?.isTwoFactorEnabled ?? initialEnabled;
    const remainingBackupCodes = statusData?.remainingBackupCodes ?? 0;

    const closeModal = () => {
        setActiveModal('none');
        setSetupData(null);
        setGeneratedBackupCodes([]);
    };

    const handleStartSetup = async () => {
        try {
            const data = await setupMutation.mutateAsync();
            setSetupData(data);
            setActiveModal('setup');
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível iniciar a ativação',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleToggleSwitch = (nextChecked: boolean) => {
        if (nextChecked) {
            void handleStartSetup();
            return;
        }
        setActiveModal('disable');
    };

    const handleShowBackupCodes = (codes: string[]) => {
        setSetupData(null);
        setGeneratedBackupCodes(codes);
        setActiveModal('backup-codes');
    };

    return (
        <>
            <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-6">
                <div>
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Autenticação em dois fatores (2FA)
                            </h3>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Adiciona uma camada de verificação por aplicativo autenticador
                                (TOTP) em cada novo dispositivo.
                            </p>
                        </div>
                        <Switch
                            checked={isTwoFactorEnabled}
                            disabled={setupMutation.isPending || isLoadingStatus}
                            onChange={handleToggleSwitch}
                            ariaLabel={
                                isTwoFactorEnabled
                                    ? 'Desativar autenticação em dois fatores'
                                    : 'Ativar autenticação em dois fatores'
                            }
                        />
                    </div>

                    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-200">
                            {isTwoFactorEnabled ? (
                                <>
                                    <ShieldCheck
                                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Ativo via aplicativo autenticador (TOTP)</span>
                                </>
                            ) : (
                                <>
                                    <ShieldOff
                                        className="h-4 w-4 text-slate-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Desativado</span>
                                </>
                            )}
                        </div>

                        {isTwoFactorEnabled ? (
                            <p className="tabular-nums">
                                Códigos de recuperação disponíveis:{' '}
                                <strong className="font-semibold text-slate-900 dark:text-white">
                                    {statusData ? remainingBackupCodes : '—'}
                                </strong>
                                {statusData && remainingBackupCodes <= 2 && (
                                    <span className="ml-1.5 text-amber-700 dark:text-amber-400">
                                        (recomendamos gerar novos códigos)
                                    </span>
                                )}
                            </p>
                        ) : (
                            <p>
                                Compatível com Google Authenticator, Authy, 1Password, Microsoft
                                Authenticator e qualquer app TOTP padrão.
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {isTwoFactorEnabled ? (
                        <>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => setActiveModal('regenerate')}
                            >
                                Gerar novos códigos
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                onClick={() => setActiveModal('disable')}
                            >
                                Desativar 2FA
                            </Button>
                        </>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            loading={setupMutation.isPending}
                            leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => void handleStartSetup()}
                        >
                            Configurar 2FA
                        </Button>
                    )}
                </div>
            </section>

            <TwoFactorSetupModal
                open={activeModal === 'setup'}
                setupData={setupData}
                onClose={closeModal}
                onActivated={handleShowBackupCodes}
            />

            <BackupCodesModal
                open={activeModal === 'backup-codes'}
                codes={generatedBackupCodes}
                onClose={closeModal}
            />

            <DisableTwoFactorModal
                open={activeModal === 'disable'}
                onClose={closeModal}
            />

            <RegenerateBackupCodesModal
                open={activeModal === 'regenerate'}
                onClose={closeModal}
                onGenerated={handleShowBackupCodes}
            />
        </>
    );
}