import {
    useConfirmTwoFactor,
    useDisableTwoFactor,
    useRegenerateBackupCodes,
    useSetupTwoFactor,
    useTwoFactorStatus,
    type TwoFactorSetupResponse,
} from '@/hooks/useAuthQueries';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
    confirmTwoFactorSchema,
    disableTwoFactorSchema,
    regenerateBackupCodesSchema,
    type ConfirmTwoFactorValues,
    type DisableTwoFactorValues,
    type RegenerateBackupCodesValues,
} from '@/lib/validation';
import { useAppStore } from '@/store/useAppStore';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    AlertTriangle,
    Check,
    Copy,
    Download,
    KeyRound,
    RefreshCw,
    ShieldCheck,
    ShieldOff,
    Smartphone,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '../ui/Button';
import { Input } from '../ui/FormFields';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';

type ActiveModal = 'none' | 'setup' | 'backup-codes' | 'disable' | 'regenerate';

interface TwoFactorSecurityCardProps {
    isTabActive: boolean;
    initialEnabled: boolean;
}

export function TwoFactorSecurityCard({ isTabActive, initialEnabled }: TwoFactorSecurityCardProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { data: statusData, isLoading: isLoadingStatus } = useTwoFactorStatus(isTabActive);

    const setupMutation = useSetupTwoFactor();
    const confirmMutation = useConfirmTwoFactor();
    const disableMutation = useDisableTwoFactor();
    const regenerateMutation = useRegenerateBackupCodes();

    const [activeModal, setActiveModal] = useState<ActiveModal>('none');
    const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null);
    const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
    const [copiedKey, setCopiedKey] = useState(false);
    const [copiedCodes, setCopiedCodes] = useState(false);

    const isTwoFactorEnabled = statusData?.isTwoFactorEnabled ?? initialEnabled;
    const remainingBackupCodes = statusData?.remainingBackupCodes ?? 0;

    const confirmForm = useForm<ConfirmTwoFactorValues>({
        resolver: zodResolver(confirmTwoFactorSchema),
        defaultValues: { password: '', code: '' },
    });

    const disableForm = useForm<DisableTwoFactorValues>({
        resolver: zodResolver(disableTwoFactorSchema),
        defaultValues: {
            password: '',
            method: 'authenticator',
            code: '',
            recoveryCode: '',
        },
    });

    const regenerateForm = useForm<RegenerateBackupCodesValues>({
        resolver: zodResolver(regenerateBackupCodesSchema),
        defaultValues: { password: '', code: '' },
    });

    const disableMethod = useWatch({ control: disableForm.control, name: 'method' });

    const closeModal = () => {
        setActiveModal('none');
        setSetupData(null);
        setGeneratedBackupCodes([]);
        setCopiedKey(false);
        setCopiedCodes(false);
        confirmForm.reset();
        disableForm.reset();
        regenerateForm.reset();
    };

    const handleStartSetup = async () => {
        try {
            const data = await setupMutation.mutateAsync();
            setSetupData(data);
            confirmForm.reset();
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
        disableForm.reset();
        setActiveModal('disable');
    };

    const handleSwitchDisableMethod = (nextMethod: 'authenticator' | 'backup') => {
        disableForm.setValue('method', nextMethod);
        disableForm.clearErrors(['code', 'recoveryCode']);
    };

    const handleConfirmSetup = async (values: ConfirmTwoFactorValues) => {
        try {
            const { backupCodes } = await confirmMutation.mutateAsync({
                code: values.code,
                password: values.password,
            });
            setGeneratedBackupCodes(backupCodes);
            setSetupData(null);
            confirmForm.reset();
            setActiveModal('backup-codes');
            addToast({
                variant: 'success',
                title: 'Autenticação em dois fatores ativada',
                description: 'Guarde seus códigos de recuperação em um local seguro.',
            });
        } catch (error) {
            const message = getApiErrorMessage(
                error,
                'Não foi possível validar os dados. Tente novamente.',
            );
            if (message.toLowerCase().includes('senha')) {
                confirmForm.setError('password', { message });
            } else {
                confirmForm.setError('code', { message });
            }
        }
    };

    const handleDisable = async (values: DisableTwoFactorValues) => {
        try {
            const payload =
                values.method === 'authenticator'
                    ? { password: values.password, code: values.code }
                    : {
                          password: values.password,
                          recoveryCode: values.recoveryCode.toUpperCase(),
                      };

            await disableMutation.mutateAsync(payload);
            closeModal();
            addToast({
                variant: 'info',
                title: '2FA desativado',
                description: 'Os códigos de recuperação e dispositivos confiáveis foram removidos.',
            });
        } catch (error) {
            const message = getApiErrorMessage(error, 'Não foi possível validar suas credenciais.');
            if (message.toLowerCase().includes('senha')) {
                disableForm.setError('password', { message });
            } else if (values.method === 'authenticator') {
                disableForm.setError('code', { message });
            } else {
                disableForm.setError('recoveryCode', { message });
            }
        }
    };

    const handleRegenerateCodes = async (values: RegenerateBackupCodesValues) => {
        try {
            const { backupCodes } = await regenerateMutation.mutateAsync({
                password: values.password,
                code: values.code,
            });
            setGeneratedBackupCodes(backupCodes);
            regenerateForm.reset();
            setActiveModal('backup-codes');
            addToast({
                variant: 'success',
                title: 'Novos códigos gerados',
                description: 'Os códigos antigos foram invalidados imediatamente.',
            });
        } catch (error) {
            const message = getApiErrorMessage(error, 'Não foi possível validar suas credenciais.');
            if (message.toLowerCase().includes('senha')) {
                regenerateForm.setError('password', { message });
            } else {
                regenerateForm.setError('code', { message });
            }
        }
    };

    const handleCopyManualKey = async () => {
        if (!setupData) return;
        try {
            await navigator.clipboard.writeText(setupData.manualEntryKey);
            setCopiedKey(true);
            window.setTimeout(() => setCopiedKey(false), 2000);
        } catch {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar a chave',
                description: 'Copie o texto manualmente selecionando a chave exibida.',
            });
        }
    };

    const handleCopyAllBackupCodes = async () => {
        try {
            await navigator.clipboard.writeText(generatedBackupCodes.join('\n'));
            setCopiedCodes(true);
            window.setTimeout(() => setCopiedCodes(false), 2000);
        } catch {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar os códigos',
                description: 'Use o botão "Baixar .txt" para salvar os códigos com segurança.',
            });
        }
    };

    const handleDownloadBackupCodes = () => {
        const content = [
            'Vértice — Códigos de Recuperação 2FA (Uso Único)',
            `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
            '',
            ...generatedBackupCodes,
            '',
            'Guarde este arquivo em local seguro. Cada código só pode ser usado uma vez.',
        ].join('\n');

        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'vertice-codigos-recuperacao-2fa.txt';
        link.click();
        URL.revokeObjectURL(url);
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
                                onClick={() => {
                                    regenerateForm.reset();
                                    setActiveModal('regenerate');
                                }}
                            >
                                Gerar novos códigos
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                onClick={() => {
                                    disableForm.reset();
                                    setActiveModal('disable');
                                }}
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
                            onClick={handleStartSetup}
                        >
                            Configurar 2FA
                        </Button>
                    )}
                </div>
            </section>

            {/* Modal 1: QR Code + Confirmação de senha atual e 1º código TOTP */}
            <Modal
                open={activeModal === 'setup' && Boolean(setupData)}
                onClose={closeModal}
                title="Ativar autenticação em dois fatores"
                description="Escaneie o QR Code abaixo no seu aplicativo autenticador e confirme com sua senha atual e o código gerado."
            >
                {setupData && (
                    <form
                        onSubmit={confirmForm.handleSubmit(handleConfirmSetup)}
                        noValidate
                        className="space-y-4"
                    >
                        <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                            <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                                <QRCodeSVG value={setupData.otpauthUrl} size={184} level="M" />
                            </div>

                            <div className="w-full space-y-1.5 text-center">
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Não consegue escanear? Insira esta chave manualmente no app:
                                </p>
                                <div className="flex items-center justify-center gap-2">
                                    <code className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold tracking-wider text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 break-all">
                                        {setupData.manualEntryKey}
                                    </code>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={handleCopyManualKey}
                                        leftIcon={
                                            copiedKey ? (
                                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                            ) : (
                                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                            )
                                        }
                                    >
                                        {copiedKey ? 'Copiado' : 'Copiar'}
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <Input
                            label="Confirme sua senha atual"
                            type="password"
                            autoComplete="current-password"
                            requiredMark
                            error={confirmForm.formState.errors.password?.message}
                            {...confirmForm.register('password')}
                        />

                        <Input
                            label="Código de verificação (6 dígitos)"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="000000"
                            className="font-mono tracking-widest"
                            requiredMark
                            error={confirmForm.formState.errors.code?.message}
                            {...confirmForm.register('code')}
                        />

                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <Button type="button" variant="secondary" onClick={closeModal}>
                                Cancelar
                            </Button>
                            <Button type="submit" loading={confirmMutation.isPending}>
                                Confirmar e ativar
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>

            {/* Modal 2: Exibição única dos Códigos de Recuperação */}
            <Modal
                open={activeModal === 'backup-codes'}
                onClose={closeModal}
                title="Salve seus códigos de recuperação"
                description="Estes códigos são exibidos apenas uma vez. Use-os caso perca acesso ao seu aplicativo autenticador."
            >
                <div className="space-y-5">
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            Cada código só pode ser usado uma única vez. Salve-os em um gerenciador
                            de senhas ou local seguro antes de fechar esta janela.
                        </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                        {generatedBackupCodes.map((code) => (
                            <div
                                key={code}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-center font-mono text-sm font-semibold tracking-wider text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                                {code}
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={handleCopyAllBackupCodes}
                                leftIcon={
                                    copiedCodes ? (
                                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                            >
                                {copiedCodes ? 'Copiados' : 'Copiar todos'}
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={handleDownloadBackupCodes}
                                leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Baixar .txt
                            </Button>
                        </div>

                        <Button type="button" onClick={closeModal}>
                            Já salvei os códigos
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Modal 3: Desativar 2FA (exige senha atual + código TOTP ou código de recuperação) */}
            <Modal
                open={activeModal === 'disable'}
                onClose={closeModal}
                title="Desativar autenticação em dois fatores"
                description="Sua conta ficará protegida apenas por senha e todos os dispositivos confiáveis serão revogados."
                size="sm"
            >
                <form
                    onSubmit={disableForm.handleSubmit(handleDisable)}
                    noValidate
                    className="space-y-4"
                >
                    <Input
                        label="Confirme sua senha atual"
                        type="password"
                        autoComplete="current-password"
                        requiredMark
                        error={disableForm.formState.errors.password?.message}
                        {...disableForm.register('password')}
                    />

                    <div
                        role="tablist"
                        aria-label="Método de confirmação para desativar 2FA"
                        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={disableMethod === 'authenticator'}
                            onClick={() => handleSwitchDisableMethod('authenticator')}
                            className={cn(
                                'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                disableMethod === 'authenticator'
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Aplicativo</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={disableMethod === 'backup'}
                            onClick={() => handleSwitchDisableMethod('backup')}
                            className={cn(
                                'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                disableMethod === 'backup'
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Recuperação</span>
                        </button>
                    </div>

                    {disableMethod === 'authenticator' ? (
                        <Input
                            label="Código de verificação (6 dígitos)"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="000000"
                            className="font-mono tracking-widest"
                            requiredMark
                            error={disableForm.formState.errors.code?.message}
                            {...disableForm.register('code')}
                        />
                    ) : (
                        <Input
                            label="Código de recuperação de uso único"
                            placeholder="XXXX-XXXX-XX"
                            className="font-mono uppercase tracking-wider"
                            requiredMark
                            error={disableForm.formState.errors.recoveryCode?.message}
                            {...disableForm.register('recoveryCode')}
                        />
                    )}

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={closeModal}>
                            Cancelar
                        </Button>
                        <Button type="submit" variant="danger" loading={disableMutation.isPending}>
                            Desativar 2FA
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Modal 4: Regenerar Códigos de Recuperação (exige senha atual + código TOTP) */}
            <Modal
                open={activeModal === 'regenerate'}
                onClose={closeModal}
                title="Gerar novos códigos de recuperação"
                description="Todos os códigos anteriores serão invalidados imediatamente após a confirmação."
                size="sm"
            >
                <form
                    onSubmit={regenerateForm.handleSubmit(handleRegenerateCodes)}
                    noValidate
                    className="space-y-4"
                >
                    <Input
                        label="Confirme sua senha atual"
                        type="password"
                        autoComplete="current-password"
                        requiredMark
                        error={regenerateForm.formState.errors.password?.message}
                        {...regenerateForm.register('password')}
                    />
                    <Input
                        label="Código de verificação (6 dígitos)"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="000000"
                        className="font-mono tracking-widest"
                        requiredMark
                        error={regenerateForm.formState.errors.code?.message}
                        {...regenerateForm.register('code')}
                    />
                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button type="button" variant="secondary" onClick={closeModal}>
                            Cancelar
                        </Button>
                        <Button type="submit" loading={regenerateMutation.isPending}>
                            Gerar novos códigos
                        </Button>
                    </div>
                </form>
            </Modal>
        </>
    );
}
