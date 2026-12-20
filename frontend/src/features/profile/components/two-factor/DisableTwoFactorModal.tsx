import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, KeyRound, Smartphone } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { useDisableTwoFactor } from '../../api/profileQueries';
import {
    disableTwoFactorSchema,
    type DisableTwoFactorValues,
} from '../../schemas/profileSecuritySchemas';
interface DisableTwoFactorModalProps {
    open: boolean;
    onClose: () => void;
}
export function DisableTwoFactorModal({ open, onClose }: DisableTwoFactorModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const disableMutation = useDisableTwoFactor();
    const {
        register,
        handleSubmit,
        reset,
        setValue,
        clearErrors,
        setError,
        control,
        formState: { errors },
    } = useForm<DisableTwoFactorValues>({
        resolver: zodResolver(disableTwoFactorSchema),
        defaultValues: {
            password: '',
            method: 'authenticator',
            code: '',
            recoveryCode: '',
        },
    });
    const method = useWatch({ control, name: 'method' });
    const handleClose = () => {
        reset();
        onClose();
    };
    const handleSwitchMethod = (nextMethod: 'authenticator' | 'backup') => {
        setValue('method', nextMethod);
        clearErrors(['code', 'recoveryCode']);
    };
    const onSubmit = async (values: DisableTwoFactorValues) => {
        try {
            const payload =
                values.method === 'authenticator'
                    ? { password: values.password, code: values.code }
                    : {
                          password: values.password,
                          recoveryCode: values.recoveryCode.toUpperCase(),
                      };
            await disableMutation.mutateAsync(payload);
            reset();
            onClose();
            addToast({
                variant: 'info',
                title: '2FA desativado',
                description:
                    'Os códigos de recuperação e dispositivos confiáveis foram removidos. Todas as sessões foram encerradas — entre novamente.',
            });
        } catch (error) {
            const message = getApiErrorMessage(error, 'Não foi possível validar suas credenciais.');
            if (message.toLowerCase().includes('senha')) {
                setError('password', { message });
            } else if (values.method === 'authenticator') {
                setError('code', { message });
            } else {
                setError('recoveryCode', { message });
            }
        }
    };
    return (
        <Modal
            open={open}
            onClose={handleClose}
            dismissible={!disableMutation.isPending}
            title="Desativar autenticação em dois fatores"
            description="Sua conta ficará protegida apenas por senha, os dispositivos confiáveis serão revogados e todas as sessões ativas serão encerradas."
            size="sm"
        >
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                        Por segurança, ao confirmar você será desconectado imediatamente desta e de
                        outras sessões e precisará entrar novamente.
                    </span>
                </div>
                <Input
                    label="Confirme sua senha atual"
                    type="password"
                    autoComplete="current-password"
                    requiredMark
                    error={errors.password?.message}
                    {...register('password')}
                />
                <div
                    role="tablist"
                    aria-label="Método de confirmação para desativar 2FA"
                    className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={method === 'authenticator'}
                        onClick={() => handleSwitchMethod('authenticator')}
                        className={cn(
                            'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            method === 'authenticator'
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
                        aria-selected={method === 'backup'}
                        onClick={() => handleSwitchMethod('backup')}
                        className={cn(
                            'flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            method === 'backup'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                        )}
                    >
                        <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Recuperação</span>
                    </button>
                </div>
                {method === 'authenticator' ? (
                    <Input
                        label="Código de verificação (6 dígitos)"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="000000"
                        className="font-mono tracking-widest"
                        requiredMark
                        error={errors.code?.message}
                        {...register('code')}
                    />
                ) : (
                    <Input
                        label="Código de recuperação de uso único"
                        placeholder="XXXX-XXXX-XX"
                        className="font-mono uppercase tracking-wider"
                        requiredMark
                        error={errors.recoveryCode?.message}
                        {...register('recoveryCode')}
                    />
                )}
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={disableMutation.isPending}
                        onClick={handleClose}
                    >
                        Cancelar
                    </Button>
                    <Button type="submit" variant="danger" loading={disableMutation.isPending}>
                        Desativar 2FA
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
