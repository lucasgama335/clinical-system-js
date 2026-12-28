import { useConfirmTwoFactor } from '../../api/profileQueries';
import {
    confirmTwoFactorSchema,
    type ConfirmTwoFactorValues,
} from '../../schemas/profileSecuritySchemas';
import type { TwoFactorSetupResponse } from '../../types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { OtpCodeInput } from '@/shared/components/ui/OtpCodeInput';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Controller, useForm } from 'react-hook-form';

interface TwoFactorSetupModalProps {
    open: boolean;
    setupData: TwoFactorSetupResponse | null;
    onClose: () => void;
    onActivated: (backupCodes: string[]) => void;
}

export function TwoFactorSetupModal({
    open,
    setupData,
    onClose,
    onActivated,
}: TwoFactorSetupModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const confirmMutation = useConfirmTwoFactor();
    const { isCopied, copy } = useCopyToClipboard(2000);

    const {
        control,
        register,
        handleSubmit,
        reset,
        setError,
        formState: { errors },
    } = useForm<ConfirmTwoFactorValues>({
        resolver: zodResolver(confirmTwoFactorSchema),
        defaultValues: { password: '', code: '' },
    });

    const handleClose = () => {
        reset();
        onClose();
    };

    const handleCopyKey = async () => {
        if (!setupData) return;
        const ok = await copy(setupData.manualEntryKey, 'manual-key');
        if (!ok) {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar a chave',
                description: 'Copie o texto manualmente selecionando a chave exibida.',
            });
        }
    };

    const onSubmit = async (values: ConfirmTwoFactorValues) => {
        try {
            const { backupCodes } = await confirmMutation.mutateAsync({
                code: values.code,
                password: values.password,
            });
            reset();
            addToast({
                variant: 'success',
                title: 'Autenticação em dois fatores ativada',
                description: 'Guarde seus códigos de recuperação em um local seguro.',
            });
            onActivated(backupCodes);
        } catch (error) {
            const message = getApiErrorMessage(
                error,
                'Não foi possível validar os dados. Tente novamente.',
            );
            if (message.toLowerCase().includes('senha')) {
                setError('password', { message });
            } else {
                setError('code', { message });
            }
        }
    };

    return (
        <Modal
            open={open && Boolean(setupData)}
            onClose={handleClose}
            dismissible={!confirmMutation.isPending}
            title="Ativar autenticação em dois fatores"
            description="Escaneie o QR Code abaixo no seu aplicativo autenticador e confirme com sua senha atual e o código gerado."
        >
            {setupData && (
                <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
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
                                    onClick={() => void handleCopyKey()}
                                    leftIcon={
                                        isCopied('manual-key') ? (
                                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                        ) : (
                                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                        )
                                    }
                                >
                                    {isCopied('manual-key') ? 'Copiado' : 'Copiar'}
                                </Button>
                            </div>
                        </div>
                    </div>

                    <Input
                        label="Confirme sua senha atual"
                        type="password"
                        autoComplete="current-password"
                        requiredMark
                        error={errors.password?.message}
                        {...register('password')}
                    />

                    <Controller
                        name="code"
                        control={control}
                        render={({ field }) => (
                            <OtpCodeInput
                                label="Código de verificação (6 dígitos)"
                                value={field.value ?? ''}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                disabled={confirmMutation.isPending}
                                requiredMark
                                error={errors.code?.message}
                            />
                        )}
                    />

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={confirmMutation.isPending}
                            onClick={handleClose}
                        >
                            Cancelar
                        </Button>
                        <Button type="submit" loading={confirmMutation.isPending}>
                            Confirmar e ativar
                        </Button>
                    </div>
                </form>
            )}
        </Modal>
    );
}
