import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { useCreatePermission, useUpdatePermission } from '../api/permissionsQueries';
import { permissionSchema, type PermissionFormValues } from '../schemas/permissionSchemas';
import type { ApiPermission } from '../types';

interface PermissionFormModalProps {
    open: boolean;
    permission: ApiPermission | null;
    onClose: () => void;
    onCreated?: () => void;
}

export function PermissionFormModal({
    open,
    permission,
    onClose,
    onCreated,
}: PermissionFormModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreatePermission();
    const updateMutation = useUpdatePermission();

    const isEditing = Boolean(permission);
    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    const formValues = useMemo<PermissionFormValues>(
        () => ({
            code: permission?.code ?? '',
            description: permission?.description ?? '',
        }),
        [permission?.code, permission?.description],
    );

    const {
        register,
        handleSubmit,
        reset,
        setError,
        formState: { errors },
    } = useForm<PermissionFormValues>({
        resolver: zodResolver(permissionSchema),
        values: formValues,
    });

    const handleClose = () => {
        reset(formValues);
        onClose();
    };

    const onSubmit = async (values: PermissionFormValues) => {
        try {
            if (permission) {
                await updateMutation.mutateAsync({
                    id: permission.id,
                    payload: {
                        code: values.code,
                        description: values.description,
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Permissão atualizada',
                    description: `O código ${values.code} foi salvo com sucesso.`,
                });
            } else {
                await createMutation.mutateAsync({
                    code: values.code,
                    description: values.description,
                });
                onCreated?.();
                addToast({
                    variant: 'success',
                    title: 'Permissão criada',
                    description: `${values.code} já está disponível para vinculação em departamentos e usuários.`,
                });
            }
            reset({ code: '', description: '' });
            onClose();
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (axios.isAxiosError(err) && err.response?.status === 409) {
                setError('code', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar a permissão'
                    : 'Não foi possível criar a permissão',
                description: message,
            });
        }
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            dismissible={!isSubmitting}
            title={isEditing ? 'Editar permissão' : 'Nova permissão'}
            description={
                isEditing
                    ? 'Atualize o código ou a descrição da permissão. Alterar o código invalida o cache dos usuários afetados.'
                    : 'Cadastre um código no formato recurso:ação para controlar acessos no sistema.'
            }
        >
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                <Input
                    label="Código"
                    placeholder="ex.: departments:create"
                    requiredMark
                    className="font-mono lowercase"
                    helperText="Apenas letras minúsculas, números e hífen no formato recurso:ação."
                    error={errors.code?.message}
                    {...register('code')}
                />
                <Textarea
                    label="Descrição"
                    placeholder="Descreva claramente qual ação esta permissão autoriza..."
                    rows={3}
                    requiredMark
                    error={errors.description?.message}
                    {...register('description')}
                />

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={isSubmitting}
                        onClick={handleClose}
                    >
                        Cancelar
                    </Button>
                    <Button type="submit" loading={isSubmitting}>
                        {isEditing ? 'Salvar alterações' : 'Criar permissão'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}