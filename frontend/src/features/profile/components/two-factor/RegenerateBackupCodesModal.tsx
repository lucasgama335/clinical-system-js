import { useRegenerateBackupCodes } from '@/features/auth/api/authQueries';
import {
    regenerateBackupCodesSchema,
    type RegenerateBackupCodesValues,
} from '@/features/auth/schemas/authSchemas';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

interface RegenerateBackupCodesModalProps {
    open: boolean;
    onClose: () => void;
    onGenerated: (backupCodes: string[]) => void;
}

export function RegenerateBackupCodesModal({
    open,
    onClose,
    onGenerated,
}: RegenerateBackupCodesModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const regenerateMutation = useRegenerateBackupCodes();

    const {
        register,
        handleSubmit,
        reset,
        setError,
        formState: { errors },
    } = useForm<RegenerateBackupCodesValues>({
        resolver: zodResolver(regenerateBackupCodesSchema),
        defaultValues: { password: '', code: '' },
    });

    const handleClose = () => {
        reset();
        onClose();
    };

    const onSubmit = async (values: RegenerateBackupCodesValues) => {
        try {
            const { backupCodes } = await regenerateMutation.mutateAsync({
                password: values.password,
                code: values.code,
            });
            reset();
            addToast({
                variant: 'success',
                title: 'Novos códigos gerados',
                description: 'Os códigos antigos foram invalidados imediatamente.',
            });
            onGenerated(backupCodes);
        } catch (error) {
            const message = getApiErrorMessage(error, 'Não foi possível validar suas credenciais.');
            if (message.toLowerCase().includes('senha')) {
                setError('password', { message });
            } else {
                setError('code', { message });
            }
        }
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            dismissible={!regenerateMutation.isPending}
            title="Gerar novos códigos de recuperação"
            description="Todos os códigos anteriores serão invalidados imediatamente após a confirmação."
            size="sm"
        >
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                <Input
                    label="Confirme sua senha atual"
                    type="password"
                    autoComplete="current-password"
                    requiredMark
                    error={errors.password?.message}
                    {...register('password')}
                />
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
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={regenerateMutation.isPending}
                        onClick={handleClose}
                    >
                        Cancelar
                    </Button>
                    <Button type="submit" loading={regenerateMutation.isPending}>
                        Gerar novos códigos
                    </Button>
                </div>
            </form>
        </Modal>
    );
}